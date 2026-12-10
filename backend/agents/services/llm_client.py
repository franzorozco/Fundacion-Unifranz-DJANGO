import os
import urllib.request
import json
import logging
from pathlib import Path

logger = logging.getLogger(__name__)


def _load_env_fallback():
    """
    Lee manualmente el archivo .env en la raíz del backend (3 niveles arriba de este archivo)
    y carga sus claves en os.environ si no existen ya.
    """
    base_dir = Path(__file__).resolve().parent.parent.parent
    env_path = base_dir / '.env'
    if env_path.exists():
        try:
            with open(env_path, 'r', encoding='utf-8') as f:
                for line in f:
                    line = line.strip()
                    if line and not line.startswith('#') and '=' in line:
                        key, val = line.split('=', 1)
                        key = key.strip()
                        val = val.strip().strip('\'"')
                        os.environ.setdefault(key, val)
        except Exception as e:
            logger.warning("[Agents] Error al leer .env manualmente: %s", e)


_load_env_fallback()


class LLMClientWrapper:
    """
    Cliente unificado para interactuar con los LLM configurados.
    Prioriza Groq (con fallback automático a Gemini y Ollama) y expone
    modelos LangChain (ChatGroq / ChatGoogleGenerativeAI) para Tool Calling nativo en LangGraph.
    """
    def __init__(self):
        self.ai_provider = os.getenv("AI_PROVIDER", "groq").lower()

        # Configuración de Groq (Principal)
        self.groq_api_key = os.getenv("GROQ_API_KEY", "")
        self.groq_model = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
        self.groq_fallback_model = os.getenv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b")

        # Configuración de Gemini (Fallback)
        self.google_api_key = os.getenv("GOOGLE_API_KEY", "")
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")

        # Configuración de Ollama (Local opcional)
        self.ollama_url = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434/api/generate")
        self.ollama_model = os.getenv("OLLAMA_MODEL", "llama3")

    def get_chat_model(self, provider=None, temperature=0.15):
        """
        Retorna un BaseChatModel de LangChain compatible con `.bind_tools()` para LangGraph.
        Soporta Groq (principal) y Gemini (fallback).
        """
        target = (provider or self.ai_provider or "groq").lower()

        if target == "groq" and self.groq_api_key:
            try:
                from langchain_groq import ChatGroq
                return ChatGroq(
                    model=self.groq_model,
                    api_key=self.groq_api_key,
                    temperature=temperature,
                    max_retries=2,
                )
            except Exception as e:
                logger.warning("[LLMClient] No se pudo inicializar ChatGroq: %s", e)

        if target in ("gemini", "google") and self.google_api_key:
            try:
                from langchain_google_genai import ChatGoogleGenerativeAI
                return ChatGoogleGenerativeAI(
                    model=self.gemini_model,
                    google_api_key=self.google_api_key,
                    temperature=temperature,
                    max_retries=2,
                )
            except Exception as e:
                logger.warning("[LLMClient] No se pudo inicializar ChatGoogleGenerativeAI: %s", e)

        # Fallback cruzado si el proveedor solicitado no estaba disponible
        if self.groq_api_key and target != "groq":
            try:
                from langchain_groq import ChatGroq
                return ChatGroq(
                    model=self.groq_model,
                    api_key=self.groq_api_key,
                    temperature=temperature,
                    max_retries=2,
                )
            except Exception:
                pass

        if self.google_api_key and target not in ("gemini", "google"):
            try:
                from langchain_google_genai import ChatGoogleGenerativeAI
                return ChatGoogleGenerativeAI(
                    model=self.gemini_model,
                    google_api_key=self.google_api_key,
                    temperature=temperature,
                    max_retries=2,
                )
            except Exception:
                pass

        return None

    def get_chat_models_ordered(self, temperature=0.15):
        """
        Retorna una lista ordenada [modelo_principal, modelo_fallback] para
        tolerancia a fallos (ej. Groq principal -> Gemini fallback).
        """
        models = []
        primary_order = ["groq", "gemini"] if self.ai_provider != "gemini" else ["gemini", "groq"]
        for prov in primary_order:
            if prov == "groq" and self.groq_api_key:
                try:
                    from langchain_groq import ChatGroq
                    models.append(("groq", ChatGroq(
                        model=self.groq_model,
                        api_key=self.groq_api_key,
                        temperature=temperature,
                        max_retries=1,
                    )))
                    if self.groq_fallback_model and self.groq_fallback_model != self.groq_model:
                        models.append(("groq_fallback", ChatGroq(
                            model=self.groq_fallback_model,
                            api_key=self.groq_api_key,
                            temperature=temperature,
                            max_retries=1,
                        )))
                except Exception as e:
                    logger.warning("[LLMClient] Error cargando ChatGroq: %s", e)
            elif prov == "gemini" and self.google_api_key:
                try:
                    from langchain_google_genai import ChatGoogleGenerativeAI
                    models.append(("gemini", ChatGoogleGenerativeAI(
                        model=self.gemini_model,
                        google_api_key=self.google_api_key,
                        temperature=temperature,
                        max_retries=1,
                    )))
                except Exception as e:
                    logger.warning("[LLMClient] Error cargando ChatGoogleGenerativeAI: %s", e)
        return models

    def invoke_gemini(self, system_prompt, user_prompt, history=None, temperature=0.2):
        """Invoca la API de Gemini usando langchain-google-genai."""
        from langchain_google_genai import ChatGoogleGenerativeAI
        from langchain_core.messages import SystemMessage, HumanMessage, AIMessage

        if not self.google_api_key:
            raise ValueError("GOOGLE_API_KEY no está configurada.")

        llm = ChatGoogleGenerativeAI(
            model=self.gemini_model,
            temperature=temperature,
            google_api_key=self.google_api_key
        )

        messages = [SystemMessage(content=system_prompt)]
        if history:
            for msg in history:
                if msg.get("role") == "user":
                    messages.append(HumanMessage(content=msg.get("content", "")))
                else:
                    messages.append(AIMessage(content=msg.get("content", "")))
        messages.append(HumanMessage(content=user_prompt))

        response = llm.invoke(messages)
        return response.content

    def invoke_groq(self, system_prompt, user_prompt, history=None, temperature=0.2, json_mode=False):
        """Invoca la API de Groq directamente con fallback automático entre modelos Groq."""
        if not self.groq_api_key:
            raise ValueError("GROQ_API_KEY no está configurada.")

        url = "https://api.groq.com/openai/v1/chat/completions"

        messages = [{"role": "system", "content": system_prompt}]
        if history:
            for msg in history:
                role = "assistant" if msg.get("role") == "assistant" else "user"
                messages.append({"role": role, "content": msg.get("content", "")})
        messages.append({"role": "user", "content": user_prompt})

        candidate_models = [self.groq_model]
        if self.groq_fallback_model and self.groq_fallback_model != self.groq_model:
            candidate_models.append(self.groq_fallback_model)

        last_err = None
        for model_id in candidate_models:
            payload = {
                "model": model_id,
                "messages": messages,
                "temperature": temperature
            }
            if json_mode:
                payload["response_format"] = {"type": "json_object"}

            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode('utf-8'),
                headers={
                    'Content-Type': 'application/json',
                    'Authorization': f'Bearer {self.groq_api_key}',
                    'User-Agent': 'FundacionUnifranzAgents/2.0'
                }
            )
            try:
                with urllib.request.urlopen(req, timeout=45) as response:
                    result = json.loads(response.read().decode('utf-8'))
                    return result["choices"][0]["message"]["content"]
            except Exception as e:
                last_err = e
                logger.warning("[LLMClient] Modelo Groq '%s' falló: %s", model_id, e)

        raise last_err

    def invoke_ollama(self, system_prompt, user_prompt, history=None, temperature=0.2, json_mode=False):
        """Invoca a Ollama localmente."""
        history_str = ""
        if history:
            for msg in history:
                role = "ASSISTANT" if msg.get("role") == "assistant" else "USER"
                history_str += f"[{role}]\n{msg.get('content', '')}\n\n"

        payload = {
            "model": self.ollama_model,
            "prompt": f"[SYSTEM]\n{system_prompt}\n\n{history_str}[USER]\n{user_prompt}",
            "stream": False,
            "options": {"temperature": temperature}
        }
        if json_mode:
            payload["format"] = "json"

        req = urllib.request.Request(
            self.ollama_url,
            data=json.dumps(payload).encode('utf-8'),
            headers={'Content-Type': 'application/json'}
        )
        with urllib.request.urlopen(req, timeout=30) as response:
            result = json.loads(response.read().decode('utf-8'))
            return result.get("response", "")

    def invoke(self, system_prompt, user_prompt, history=None, provider=None, temperature=0.2, json_mode=False):
        """
        Punto de entrada principal con cadena de fallback automática:
        Proveedor configurado (Groq) -> Gemini -> Ollama.
        """
        active_provider = (provider or self.ai_provider or "groq").lower()

        if active_provider == "gemini":
            chain = ["gemini", "groq", "ollama"]
        elif active_provider == "ollama":
            chain = ["ollama", "groq", "gemini"]
        else:
            chain = ["groq", "gemini", "ollama"]

        last_error = None
        for prov in chain:
            try:
                if prov == "groq" and self.groq_api_key:
                    return self.invoke_groq(system_prompt, user_prompt, history, temperature, json_mode=json_mode)
                elif prov == "gemini" and self.google_api_key:
                    return self.invoke_gemini(system_prompt, user_prompt, history, temperature)
                elif prov == "ollama":
                    return self.invoke_ollama(system_prompt, user_prompt, history, temperature, json_mode=json_mode)
            except Exception as e:
                last_error = e
                logger.warning("[LLMClient] Falló proveedor '%s': %s. Probando fallback...", prov, e)

        raise RuntimeError(f"Todos los proveedores LLM fallaron. Último error: {last_error}")
