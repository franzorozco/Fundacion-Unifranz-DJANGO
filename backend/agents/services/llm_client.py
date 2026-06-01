import os
import urllib.request
import json
from pathlib import Path

def _load_env_fallback():
    """
    Lee manualmente el archivo .env en la raíz del backend (3 niveles arriba de este archivo)
    y carga sus claves en os.environ de forma directa. Evita dependencias de python-dotenv.
    """
    base_dir = Path(__file__).resolve().parent.parent.parent
    env_path = base_dir / '.env'
    if env_path.exists():
        try:
            with open(env_path, 'r', encoding='utf-8') as f:
                for line in f:
                    line = line.strip()
                    # Ignorar comentarios y líneas vacías
                    if line and not line.startswith('#') and '=' in line:
                        key, val = line.split('=', 1)
                        key = key.strip()
                        val = val.strip().strip('\'"')
                        # Forzar la carga en os.environ para que esté disponible globalmente
                        os.environ[key] = val
        except Exception as e:
            print(f"[Agents] Error al leer .env manualmente: {e}")

# Cargar variables de entorno al importar este servicio
_load_env_fallback()


class LLMClientWrapper:
    """
    Cliente unificado para interactuar con los LLM configurados.
    Permite cambiar de forma flexible entre Groq (nube rápida), Gemini (nube) y Ollama (local).
    """
    def __init__(self):
        # Recargar variables en init para asegurar frescura
        self.ai_provider = os.getenv("AI_PROVIDER", "gemini").lower()
        
        # Configuración de Gemini
        self.google_api_key = os.getenv("GOOGLE_API_KEY", "")
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
        
        # Configuración de Groq
        self.groq_api_key = os.getenv("GROQ_API_KEY", "")
        self.groq_model = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
        
        # Configuración de Ollama
        self.ollama_url = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434/api/generate")
        self.ollama_model = os.getenv("OLLAMA_MODEL", "llama3")

    def invoke_gemini(self, system_prompt, user_prompt, history=None, temperature=0.2):
        """
        Invoca la API de Gemini usando langchain-google-genai.
        """
        try:
            from langchain_google_genai import ChatGoogleGenerativeAI
            from langchain_core.messages import SystemMessage, HumanMessage, AIMessage
            
            if not self.google_api_key:
                raise ValueError("GOOGLE_API_KEY no está configurada en las variables de entorno.")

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
        except ImportError:
            return "Error: langchain-google-genai no está instalado. Ejecuta 'pip install langchain-google-genai'"
        except Exception as e:
            return f"Error llamando a Gemini: {str(e)}"

    def invoke_groq(self, system_prompt, user_prompt, history=None, temperature=0.2):
        """
        Invoca la API de Groq de forma directa e hiper rápida usando urllib.
        """
        if not self.groq_api_key:
            return "Error: GROQ_API_KEY no está configurada en el archivo .env"
            
        url = "https://api.groq.com/openai/v1/chat/completions"
        
        messages = [{"role": "system", "content": system_prompt}]
        if history:
            for msg in history:
                role = "assistant" if msg.get("role") == "assistant" else "user"
                messages.append({"role": role, "content": msg.get("content", "")})
        messages.append({"role": "user", "content": user_prompt})
        
        payload = {
            "model": self.groq_model,
            "messages": messages,
            "temperature": temperature
        }
        
        try:
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode('utf-8'),
                headers={
                    'Content-Type': 'application/json',
                    'Authorization': f'Bearer {self.groq_api_key}',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
                }
            )
            with urllib.request.urlopen(req, timeout=45) as response:
                result = json.loads(response.read().decode('utf-8'))
                return result["choices"][0]["message"]["content"]
        except Exception as e:
            return f"Error llamando a Groq API: {str(e)}"

    def invoke_ollama(self, system_prompt, user_prompt, history=None, temperature=0.2):
        """
        Invoca a Ollama localmente usando la biblioteca estándar de Python (urllib).
        """
        history_str = ""
        if history:
            for msg in history:
                role = "ASSISTANT" if msg.get("role") == "assistant" else "USER"
                history_str += f"[{role}]\n{msg.get('content', '')}\n\n"
                
        payload = {
            "model": self.ollama_model,
            "prompt": f"[SYSTEM]\n{system_prompt}\n\n{history_str}[USER]\n{user_prompt}",
            "stream": False,
            "options": {
                "temperature": temperature
            }
        }
        
        try:
            req = urllib.request.Request(
                self.ollama_url,
                data=json.dumps(payload).encode('utf-8'),
                headers={'Content-Type': 'application/json'}
            )
            with urllib.request.urlopen(req, timeout=45) as response:
                result = json.loads(response.read().decode('utf-8'))
                return result.get("response", "")
        except Exception as e:
            return f"Error llamando a Ollama local en {self.ollama_url}: {str(e)}"

    def invoke(self, system_prompt, user_prompt, history=None, provider=None, temperature=0.2):
        """
        Punto de entrada principal. Elige dinámicamente el proveedor de acuerdo
        a la configuración del entorno (.env) o al argumento 'provider'.
        """
        active_provider = provider.lower() if provider else self.ai_provider

        if active_provider == "groq":
            return self.invoke_groq(system_prompt, user_prompt, history, temperature)
        elif active_provider == "gemini":
            return self.invoke_gemini(system_prompt, user_prompt, history, temperature)
        elif active_provider == "ollama":
            return self.invoke_ollama(system_prompt, user_prompt, history, temperature)
        else:
            # Fallback en orden de disponibilidad de keys
            if self.groq_api_key:
                return self.invoke_groq(system_prompt, user_prompt, history, temperature)
            elif self.google_api_key:
                return self.invoke_gemini(system_prompt, user_prompt, history, temperature)
            else:
                return self.invoke_ollama(system_prompt, user_prompt, history, temperature)
