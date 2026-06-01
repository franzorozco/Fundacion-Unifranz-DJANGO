import os

class EmbeddingsService:
    """
    Servicio para generar embeddings (vectores) a partir de textos.
    Útil para indexar documentos (RAG) o guardar historial semántico en la base de datos.
    """
    def __init__(self):
        self.google_api_key = os.getenv("GOOGLE_API_KEY", "")

    def get_embedding(self, text: str):
        """
        Genera un embedding vectorial (lista de floats) para el texto proporcionado.
        Idealmente usará langchain_google_genai o Ollama embeddings.
        """
        # TODO: Implementar llamada real a Gemini Embeddings o Ollama Embeddings
        # Retorna un vector nulo temporal (dimensión 1536)
        return [0.0] * 1536
