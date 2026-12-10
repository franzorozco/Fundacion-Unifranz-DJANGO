import os
import re
import math
import json
import logging
import unicodedata
import urllib.request
from collections import Counter
from django.db import connection
from ..models import DocumentKnowledge

from .llm_client import _load_env_fallback
_load_env_fallback()

logger = logging.getLogger(__name__)

SPANISH_STOPWORDS = {
    "el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "al",
    "a", "en", "con", "por", "para", "sin", "sobre", "entre", "hacia", "hasta",
    "y", "o", "u", "e", "ni", "que", "cual", "cuales", "como", "cuando", "donde",
    "es", "son", "fue", "era", "ser", "estar", "esta", "estan", "este", "esta",
    "estos", "estas", "ese", "esa", "esos", "esas", "se", "su", "sus", "mi",
    "tu", "lo", "le", "les", "me", "te", "nos", "si", "no", "mas", "muy", "ya",
    "todo", "todos", "toda", "todas", "hay", "puede", "pueden", "debe", "deben",
}


def normalize_text(text: str) -> str:
    """Normaliza a minúsculas eliminando tildes/diacríticos para búsqueda robusta."""
    if not text:
        return ""
    nfkd = unicodedata.normalize("NFKD", text)
    ascii_str = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return ascii_str.lower()


def tokenize_spanish(text: str) -> list:
    """Tokeniza texto normalizado removiendo signos y stopwords comunes."""
    cleaned = re.sub(r"[^a-z0-9\s]", " ", normalize_text(text))
    return [tok for tok in cleaned.split() if len(tok) > 2 and tok not in SPANISH_STOPWORDS]


def _parse_embedding_str(emb_str: str) -> list:
    """Convierte un string de embedding ('[0.1,0.2]' o '0.1,0.2') a lista de floats."""
    if not emb_str:
        return []
    cleaned = emb_str.strip().lstrip("[").rstrip("]")
    if not cleaned:
        return []
    try:
        return [float(x) for x in cleaned.split(",") if x.strip()]
    except ValueError:
        return []


def format_embedding_for_storage(vector: list) -> str:
    """Formatea un vector como '[0.1,0.2,...]', compatible directamente con pgvector."""
    if not vector:
        return ""
    return "[" + ",".join(map(str, vector)) + "]"


def _cosine_similarity(v1: list, v2: list) -> float:
    if not v1 or not v2 or len(v1) != len(v2):
        return 0.0
    dot = sum(a * b for a, b in zip(v1, v2))
    norm1 = math.sqrt(sum(a * a for a in v1))
    norm2 = math.sqrt(sum(b * b for b in v2))
    if norm1 == 0.0 or norm2 == 0.0:
        return 0.0
    return dot / (norm1 * norm2)


class EmbeddingsService:
    """
    Servicio RAG Híbrido con Citas Verificables:
    - Búsqueda vectorial (pgvector o similitud coseno en memoria) cuando hay embeddings disponibles.
    - Búsqueda léxica BM25 con normalización sin tildes y boost de títulos.
    - Fusión híbrida normalizada y retorno estructurado con `doc_id`, `title`, `source`, `snippet` y `score`.
    """
    def __init__(self):
        self.google_api_key = os.getenv("GOOGLE_API_KEY", "")
        self.ai_provider = os.getenv("AI_PROVIDER", "groq").lower()
        self.ollama_url = os.getenv("OLLAMA_EMBEDDINGS_URL", "http://127.0.0.1:11434/api/embeddings")
        self.ollama_model = os.getenv("OLLAMA_EMBEDDINGS_MODEL", "all-minilm")

    def get_embedding(self, text: str) -> list:
        """
        Genera el vector de embedding para un texto dado.
        """
        if self.google_api_key:
            vec = self._get_gemini_embedding(text)
            if vec:
                return vec

        if self.ai_provider == "ollama" or not self.google_api_key:
            vec = self._get_ollama_embedding(text)
            if vec:
                return vec

        return []

    def _get_gemini_embedding(self, text: str) -> list:
        for model_name in ("text-embedding-004", "gemini-embedding-001"):
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:embedContent?key={self.google_api_key}"
            payload = {"content": {"parts": [{"text": text[:6000]}]}}
            try:
                req = urllib.request.Request(
                    url,
                    data=json.dumps(payload).encode('utf-8'),
                    headers={'Content-Type': 'application/json'}
                )
                with urllib.request.urlopen(req, timeout=10) as response:
                    res = json.loads(response.read().decode('utf-8'))
                    values = res.get("embedding", {}).get("values", [])
                    if values:
                        return values
            except Exception as e:
                logger.debug("[RAG] Gemini embedding (%s) falló: %s", model_name, e)
        return []

    def _get_ollama_embedding(self, text: str) -> list:
        payload = {"model": self.ollama_model, "prompt": text[:4000]}
        try:
            req = urllib.request.Request(
                self.ollama_url,
                data=json.dumps(payload).encode('utf-8'),
                headers={'Content-Type': 'application/json'}
            )
            with urllib.request.urlopen(req, timeout=5) as response:
                res = json.loads(response.read().decode('utf-8'))
                return res.get("embedding", [])
        except Exception as e:
            logger.debug("[RAG] Ollama embeddings no disponible: %s", e)
            return []

    def _bm25_search(self, query: str, all_docs: list = None, limit: int = 3) -> list:
        """
        Búsqueda BM25 en español (sin tildes, con stopwords filtradas y boost x2 en título).
        Retorna lista ordenada `[(score, doc), ...]`.
        """
        query_tokens = tokenize_spanish(query)
        if not query_tokens:
            return []

        docs = all_docs if all_docs is not None else list(DocumentKnowledge.objects.all())
        if not docs:
            return []

        N = len(docs)
        doc_tokens_list = []
        title_tokens_list = []
        df = Counter()

        for doc in docs:
            t_tokens = tokenize_spanish(doc.title or "")
            c_tokens = tokenize_spanish(doc.content or "")
            # Boost de título agregando tokens del título una vez extra para DF/TF
            combined = t_tokens + c_tokens
            doc_tokens_list.append(combined)
            title_tokens_list.append(set(t_tokens))
            for tok in set(combined):
                df[tok] += 1

        avgdl = sum(len(t) for t in doc_tokens_list) / N if N else 1.0
        if avgdl == 0:
            avgdl = 1.0

        k1 = 1.5
        b = 0.75
        scored = []

        for idx, doc in enumerate(docs):
            tokens = doc_tokens_list[idx]
            if not tokens:
                continue
            tf_counts = Counter(tokens)
            dl = len(tokens)
            score = 0.0

            for q_tok in query_tokens:
                # Coincidencia exacta o por prefijo raíz (ej. voluntar / donacion)
                matched_terms = [
                    term for term in tf_counts
                    if term == q_tok or (len(q_tok) >= 4 and (term.startswith(q_tok) or q_tok.startswith(term)))
                ]
                for term in matched_terms:
                    n_qi = df.get(term, 0)
                    idf = math.log((N - n_qi + 0.5) / (n_qi + 0.5) + 1.0)
                    freq = tf_counts[term]
                    tf_norm = (freq * (k1 + 1.0)) / (freq + k1 * (1.0 - b + b * (dl / avgdl)))
                    weight = 2.0 if term in title_tokens_list[idx] else 1.0
                    if term != q_tok:
                        weight *= 0.75
                    score += idf * tf_norm * weight

            if score > 0:
                scored.append((score, doc))

        scored.sort(key=lambda x: x[0], reverse=True)
        return scored[:limit]

    def _vector_search(self, query_vector: list, all_docs: list, limit: int = 3) -> list:
        """
        Retorna `[(similarity, doc), ...]` usando pgvector o coseno en memoria.
        """
        if not query_vector or not any(v != 0.0 for v in query_vector):
            return []

        vector_str = format_embedding_for_storage(query_vector)
        docs_by_id = {d.id: d for d in all_docs}

        # 1. Intentar pgvector nativo
        try:
            with connection.cursor() as cursor:
                query_sql = """
                    SELECT id, 1 - (embedding::vector <=> %s::vector) AS sim
                    FROM agents_documentknowledge
                    WHERE embedding LIKE '[%%]'
                    ORDER BY embedding::vector <=> %s::vector
                    LIMIT %s
                """
                cursor.execute(query_sql, [vector_str, vector_str, limit])
                rows = cursor.fetchall()
            if rows:
                out = []
                for doc_id, sim in rows:
                    doc = docs_by_id.get(doc_id)
                    if doc and sim and sim > 0.2:
                        out.append((float(sim), doc))
                if out:
                    return out
        except Exception as e:
            logger.debug("[RAG] pgvector no disponible, usando coseno en memoria: %s", e)

        # 2. Coseno en memoria
        scored = []
        for doc in all_docs:
            if not doc.embedding:
                continue
            doc_vec = _parse_embedding_str(doc.embedding)
            sim = _cosine_similarity(query_vector, doc_vec)
            if sim > 0.25:
                scored.append((sim, doc))
        scored.sort(key=lambda x: x[0], reverse=True)
        return scored[:limit]

    def search_knowledge_structured(self, query: str, limit: int = 3) -> list:
        """
        Búsqueda híbrida (BM25 + Semántica cuando hay embeddings) que retorna citas
        estructuradas y verificables de `DocumentKnowledge`.
        """
        all_docs = list(DocumentKnowledge.objects.all())
        if not all_docs:
            return []

        bm25_hits = self._bm25_search(query, all_docs=all_docs, limit=max(limit * 2, 5))

        has_any_embeddings = any(bool(d.embedding) for d in all_docs)
        vector_hits = []
        if has_any_embeddings:
            q_vec = self.get_embedding(query)
            vector_hits = self._vector_search(q_vec, all_docs=all_docs, limit=max(limit * 2, 5))

        # Fusión híbrida normalizada
        max_bm25 = max((s for s, _ in bm25_hits), default=1.0) or 1.0
        combined = {}

        for bm_score, doc in bm25_hits:
            norm_bm = bm_score / max_bm25
            combined[doc.id] = {
                "doc": doc,
                "bm25": norm_bm,
                "vec": 0.0,
            }

        for vec_score, doc in vector_hits:
            if doc.id not in combined:
                combined[doc.id] = {"doc": doc, "bm25": 0.0, "vec": vec_score}
            else:
                combined[doc.id]["vec"] = vec_score

        ranked = []
        for entry in combined.values():
            doc = entry["doc"]
            bm = entry["bm25"]
            vec = entry["vec"]
            if bm > 0 and vec > 0:
                final_score = 0.55 * vec + 0.45 * bm
                method = "hybrid"
            elif vec > 0:
                final_score = vec
                method = "vector"
            else:
                final_score = bm
                method = "bm25"

            content = doc.content or ""
            snippet = content[:240] + ("..." if len(content) > 240 else "")
            ranked.append({
                "doc_id": doc.id,
                "title": doc.title,
                "source": doc.source or "Manual",
                "snippet": snippet,
                "content": content,
                "score": round(float(final_score), 3),
                "method": method,
            })

        ranked.sort(key=lambda x: x["score"], reverse=True)
        return ranked[:limit]

    def search_knowledge(self, query: str, limit: int = 3) -> str:
        """
        Retorna fragmentos formateados con etiqueta de fuente verificable para el LLM.
        """
        hits = self.search_knowledge_structured(query, limit=limit)
        if not hits:
            return "No se encontró información relevante en los manuales de la fundación para esta consulta."

        return "\n\n---\n\n".join(
            f"[Fuente: {h['source']} | {h['title']} | Método: {h['method']} | Score: {h['score']}]\n"
            f"Contenido: {h['content']}"
            for h in hits
        )

    def reindex_all_documents(self) -> dict:
        """
        Regenera vectores de embedding para todos los fragmentos de `DocumentKnowledge`.
        """
        docs = list(DocumentKnowledge.objects.all())
        indexed = 0
        for doc in docs:
            vec = self.get_embedding(doc.content)
            if vec:
                doc.embedding = format_embedding_for_storage(vec)
                doc.save(update_fields=["embedding"])
                indexed += 1
        return {
            "total": len(docs),
            "indexed": indexed,
            "bm25_ready": len(docs),
        }


def seed_knowledge_base():
    """Carga documentos base de políticas y manuales de la Fundación Unifranz."""
    documents = [
        {
            "title": "Políticas de Aprobación de Solicitudes de Ayuda",
            "source": "politicas_ayuda.pdf",
            "content": (
                "Las solicitudes de ayuda humanitaria (víveres, salud, abrigo) recibidas por la Fundación Unifranz "
                "deben pasar por una verificación en sitio. Las solicitudes con prioridad 'Crítica' o 'Alta' "
                "deben ser aprobadas y atendidas en un plazo máximo de 48 horas. Se requiere que el voluntario "
                "verifique la composición del hogar, tamaño de la familia y condiciones de vivienda antes de proceder "
                "al desembolso de donaciones. Las solicitudes de prioridad 'Media' o 'Baja' tienen un plazo de 7 a 10 días "
                "para su evaluación."
            )
        },
        {
            "title": "Lineamientos Éticos y Obligaciones del Voluntariado",
            "source": "manual_voluntario.pdf",
            "content": (
                "Todos los voluntarios registrados en la Fundación Unifranz deben cumplir con un mínimo de 4 horas "
                "de servicio al mes. Es obligatorio firmar el código de conducta ético y asistir a la inducción general "
                "antes de participar en campañas en campo. Las actividades requieren que el voluntario registre su asistencia "
                "y finalización mediante el token de código QR generado por la aplicación móvil. El comportamiento en campo "
                "debe ser de absoluto respeto, neutralidad y compromiso social."
            )
        },
        {
            "title": "Políticas de Recepción y Distribución de Donaciones",
            "source": "manual_donaciones.pdf",
            "content": (
                "Las donaciones recibidas por la fundación se clasifican en: Donaciones Monetarias y Donaciones en Especie. "
                "Las donaciones monetarias se destinan directamente a las campañas activas o al fondo general de la fundación. "
                "Las donaciones en especie (ropa, cobijas, alimentos no perecederos) deben clasificarse por su estado (Nuevo, "
                "Buen Estado, Usado) antes de ser registradas. La entrega de cualquier donación a un beneficiario debe "
                "ser registrada en el módulo de tracking indicando el ID del HelpRequest atendido."
            )
        }
    ]

    service = EmbeddingsService()
    created_count = 0

    for doc in documents:
        if not DocumentKnowledge.objects.filter(title=doc["title"]).exists():
            vec = service.get_embedding(doc["content"])
            vec_str = format_embedding_for_storage(vec)
            DocumentKnowledge.objects.create(
                title=doc["title"],
                source=doc["source"],
                content=doc["content"],
                embedding=vec_str
            )
            created_count += 1

    return created_count
