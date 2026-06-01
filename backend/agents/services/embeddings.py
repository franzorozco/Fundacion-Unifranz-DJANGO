import os
import urllib.request
import json
from pathlib import Path
from django.db import connection
from django.db.models import Q
from ..models import DocumentKnowledge

# Asegurar carga de variables de entorno del fallback manual
from .llm_client import _load_env_fallback
_load_env_fallback()

class EmbeddingsService:
    """
    Servicio de generación de embeddings y búsqueda vectorial RAG.
    Soporta Gemini API, Ollama y búsquedas híbridas (vectorial y textual).
    """
    def __init__(self):
        self.google_api_key = os.getenv("GOOGLE_API_KEY", "")
        self.ai_provider = os.getenv("AI_PROVIDER", "gemini").lower()
        self.ollama_url = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434/api/embeddings")
        # all-minilm es un modelo de embeddings muy liviano (45MB) ideal para PCs de bajo recurso
        self.ollama_model = os.getenv("OLLAMA_EMBEDDINGS_MODEL", "all-minilm")

    def get_embedding(self, text: str) -> list:
        """
        Genera el vector de embedding para un texto dado.
        """
        if self.ai_provider == "gemini" and self.google_api_key:
            return self._get_gemini_embedding(text)
        elif self.ai_provider == "ollama" or (not self.google_api_key):
            # Fallback a Ollama local
            return self._get_ollama_embedding(text)
        return [0.0] * 768  # Retorno nulo si no hay proveedores configurados

    def _get_gemini_embedding(self, text: str) -> list:
        """Llama a la API de embeddings de Google Gemini (text-embedding-004)"""
        url = f"https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key={self.google_api_key}"
        payload = {
            "content": {
                "parts": [{"text": text}]
            }
        }
        try:
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode('utf-8'),
                headers={'Content-Type': 'application/json'}
            )
            with urllib.request.urlopen(req, timeout=15) as response:
                res = json.loads(response.read().decode('utf-8'))
                return res.get("embedding", {}).get("values", [])
        except Exception as e:
            print(f"[RAG] Error en Gemini Embeddings: {e}")
            return []

    def _get_ollama_embedding(self, text: str) -> list:
        """Llama a la API local de embeddings de Ollama"""
        payload = {
            "model": self.ollama_model,
            "prompt": text
        }
        try:
            req = urllib.request.Request(
                self.ollama_url,
                data=json.dumps(payload).encode('utf-8'),
                headers={'Content-Type': 'application/json'}
            )
            with urllib.request.urlopen(req, timeout=15) as response:
                res = json.loads(response.read().decode('utf-8'))
                return res.get("embedding", [])
        except Exception as e:
            print(f"[RAG] Error en Ollama Embeddings ({self.ollama_url}): {e}")
            return []

    def search_knowledge(self, query: str, limit: int = 3) -> str:
        """
        Realiza una búsqueda semántica (vectorial) si la base de datos soporta pgvector.
        Si falla o no hay vectores guardados, realiza una búsqueda textual (híbrida / Q) en Django.
        """
        query_vector = self.get_embedding(query)
        
        # Validar si tenemos un vector real
        if query_vector and any(v != 0.0 for v in query_vector):
            # Intentar búsqueda vectorial nativa con raw SQL usando el operador <=> de pgvector
            # Formatear el vector como string de PostgreSQL: [0.1, 0.2, ...]
            vector_str = "[" + ",".join(map(str, query_vector)) + "]"
            
            try:
                # Comprobar si hay registros con embeddings en la tabla
                has_embeddings = DocumentKnowledge.objects.exclude(embedding__isnull=True).exclude(embedding="").exists()
                
                if has_embeddings:
                    # Hacemos una consulta SQL nativa casteando la columna y el parámetro a 'vector'
                    with connection.cursor() as cursor:
                        query_sql = """
                            SELECT id, title, content, source 
                            FROM agents_documentknowledge 
                            ORDER BY embedding::vector <=> %s::vector 
                            LIMIT %s
                        """
                        cursor.execute(query_sql, [vector_str, limit])
                        rows = cursor.fetchall()
                        
                    if rows:
                        results = []
                        for row in rows:
                            results.append(
                                f"Documento: {row[1]} (Origen: {row[3]})\n"
                                f"Contenido: {row[2]}"
                            )
                        return "\n\n---\n\n".join(results)
            except Exception as e:
                # Si falla (ej. la extensión vector no está habilitada o no compila),
                # dejamos que caiga en la búsqueda textual sin alterar la ejecución.
                print(f"[RAG] Falló la búsqueda vectorial, recurriendo a búsqueda de texto: {e}")

        # --- BÚSQUEDA TEXTUAL DE RESPALDO (Scored Keyword Search) ---
        import re
        # Limpiar puntuación para evitar problemas con comas, signos de interrogación, etc.
        clean_query = re.sub(r'[^\w\s]', ' ', query)
        words = [w.lower() for w in clean_query.split() if len(w) > 2]
        
        q_lookup = Q()
        for word in words:
            q_lookup |= Q(content__icontains=word) | Q(title__icontains=word)
                
        fallback_docs = DocumentKnowledge.objects.filter(q_lookup)
        
        # Puntuación por coincidencia de palabras clave
        scored_docs = []
        for doc in fallback_docs:
            score = 0
            doc_text = (doc.title + " " + doc.content).lower()
            for word in words:
                if word in doc_text:
                    score += 1
                    # Coincidencia de palabra completa da un bonus de +2 para destacar sobre subcadenas
                    if re.search(r'\b' + re.escape(word) + r'\b', doc_text):
                        score += 2
            scored_docs.append((score, doc))
            
        # Ordenar por mayor puntuación
        scored_docs.sort(key=lambda x: x[0], reverse=True)
        
        best_docs = [item[1] for item in scored_docs[:limit]]
        
        if best_docs:
            results = []
            for doc in best_docs:
                results.append(
                    f"Documento: {doc.title} (Origen: {doc.source or 'Manual'})\n"
                    f"Contenido: {doc.content}"
                )
            return "\n\n---\n\n".join(results)

        return "No se encontró información relevante en los manuales de la fundación para esta consulta."


def seed_knowledge_base():
    """
    Carga documentos base de políticas y manuales de la Fundación Unifranz en la base de datos
    para que la búsqueda RAG tenga datos sobre los cuales operar de inmediato.
    """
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
            # Intentar generar el vector
            vec = service.get_embedding(doc["content"])
            vec_str = ",".join(map(str, vec)) if vec else ""
            
            DocumentKnowledge.objects.create(
                title=doc["title"],
                source=doc["source"],
                content=doc["content"],
                embedding=vec_str
            )
            created_count += 1
            
    print(f"[RAG Seed] Se cargaron {created_count} documentos de políticas institucionales.")
