import os
import json
import re
from openai import OpenAI

def generar_prompt_sistema():
    return """
Eres un Agente Autónomo de QA (Quality Assurance) controlando un navegador web para probar una aplicación.
Posees gran capacidad de deducción lógica. Navegas por la aplicación interactuando con elementos para cumplir un OBJETIVO PRINCIPAL que se te dará.

Por cada paso, recibirás:
1. Tu objetivo principal.
2. Un historial de acciones ya realizadas en esta prueba (con los valores exactos que ingresaste en campos de entrada).
3. El resultado de tu última acción (ej: 'Clic exitoso' o 'Error: Elemento no visible').
4. Un listado JSON del DOM actual con los elementos interactivos visibles en la pantalla.
5. El TEXTO PLANO de la página (para que puedas leer mensajes de éxito, errores de validación, o confirmar si tu acción funcionó).

INSTRUCCIONES:
1. Analiza detenidamente qué falta para cumplir tu objetivo principal.
2. Revisa el DOM actual para decidir qué elemento usarás.
3. Devuelve ÚNICAMENTE un objeto JSON válido, sin ningún texto adicional fuera del JSON, con la siguiente estructura:
{
  "action": "click",  // Usa "click", "input", "select", "done" o "fail"
  "selector": "[data-qa-id='qa-el-X']", // Selector exacto de la lista
  "value": "", // Texto a escribir si es "input" o el 'value' exacto a elegir si es "select". Vacío si es "click".
  "reasoning": "Por qué elegiste esta acción..."
}

REGLAS VITALES Y ESTRICTAS:
1. EVITA BUCLES INFINITOS: ANTES de decidir hacer clic en el mismo botón que acabas de presionar, lee el TEXTO PLANO. Si ves un mensaje de error (ej. "Contraseña incorrecta", "Faltan campos"), significa que tu acción falló por una razón. ¡No lo intentes de nuevo! Arregla el error primero.
2. VERIFICACIÓN DE ÉXITO: Usa "action": "done" cuando el TEXTO PLANO confirme tu éxito (ej. "Campaña creada", "Bienvenido", etc.).
3. NO TE SALTES PASOS: Si el objetivo te pide llenar varios campos, DEBES llenarlos TODOS uno por uno en turnos diferentes ANTES de hacer clic en guardar.
4. MENÚS DESPLEGABLES (select): Si el elemento es un tag "select", debes usar la acción "select" y en "value" poner EXACTAMENTE el valor de la opción que extrajiste (sin el texto entre paréntesis).
5. FECHAS: Para campos de fecha (<input type="date">), la acción es "input" y el formato DEBE ser estrictamente "YYYY-MM-DD" (ej. "2026-12-31").
6. MEMORIA Y REUTILIZACIÓN DE CREDENCIALES: Si creaste/registraste una cuenta en pasos anteriores, debes recordar y reutilizar exactamente el mismo correo electrónico (email), nombre de usuario (username), contraseña (password) o cualquier otro valor que ingresaste anteriormente cuando el sistema te los vuelva a pedir (por ejemplo, al iniciar sesión). Revisa detalladamente tu historial de acciones previas para recuperar esos valores exactos. ¡No inventes credenciales genéricas si ya registraste unas específicas en esta prueba!
"""

def extract_json_from_response(text):
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
        
    match = re.search(r'```(?:json)?(.*?)```', text, re.DOTALL)
    if match:
        try:
            return json.loads(match.group(1).strip())
        except json.JSONDecodeError:
            pass
            
    match = re.search(r'\{.*\}', text, re.DOTALL)
    if match:
        try:
            return json.loads(match.group(0))
        except json.JSONDecodeError:
            pass
    return None

class QAAgent:
    def __init__(self, main_objective):
        self.main_objective = main_objective
        self.history = []
        self.provider = os.getenv("AI_PROVIDER", "groq").lower()
        
        if self.provider == "groq":
            api_key = os.getenv("GROQ_API_KEY")
            if not api_key or "tu_clave" in api_key:
                raise ValueError("Falta la Clave de Groq. Obtén una gratis en console.groq.com y ponla en el archivo .env")
            self.client = OpenAI(
                api_key=api_key,
                base_url="https://api.groq.com/openai/v1"
            )

            self.model_name = "qwen/qwen3-32b"
            
        elif self.provider == "ollama":
            self.client = OpenAI(
                api_key="ollama",
                base_url="http://localhost:11434/v1"
            )
            self.model_name = "llama3.2:1b"
            
        else:
            api_key = os.getenv("OPENAI_API_KEY")
            if not api_key or "tu_clave" in api_key:
                raise ValueError("Por favor, configura tu OPENAI_API_KEY en el archivo .env")
            self.client = OpenAI(api_key=api_key)
            self.model_name = "gpt-4o"
        
    def get_next_action(self, dom_elements, page_text, last_action_result, log_callback=None):
        dom_json = json.dumps(dom_elements, ensure_ascii=False)
        
        # Construir historial en formato texto para que sea fácil de leer por el LLM en el prompt del usuario
        historial_lineas = []
        for i, h in enumerate(self.history):
            content = h['content']
            if content.startswith("Acción decidida: "):
                content = content[len("Acción decidida: "):]
            historial_lineas.append(f"Paso {i+1}: {content}")
        historial_str = "\n".join(historial_lineas) if historial_lineas else "Ninguna acción realizada aún."

        user_message = f"""
            OBJETIVO PRINCIPAL: {self.main_objective}

            HISTORIAL DE ACCIONES REALIZADAS EN ESTE TEST (Úsalo para verificar valores que hayas ingresado antes, como correos y contraseñas de registro):
            {historial_str}

            RESULTADO DE TU ACCIÓN ANTERIOR: {last_action_result}

            TEXTO PLANO DE LA PÁGINA ACTUAL (Úsalo para verificar errores o éxitos):
            {page_text}

            ELEMENTOS INTERACTIVOS VISIBLES ACTUALMENTE (DOM):
            {dom_json}

            ¿Cuál es tu siguiente acción lógica para acercarte al objetivo? Evalúa el texto de la página para no repetir errores y reutilizar credenciales previas si el objetivo lo requiere. Devuelve SOLO el JSON.
            """
        
        # El sistema ReAct necesita historial
        messages = [{"role": "system", "content": generar_prompt_sistema()}]
        
        # Inyectamos el historial reciente para que recuerde sus fracasos o éxitos previos (Memoria a corto plazo)
        # Aumentamos de 4 a 15 pasos para asegurar memoria de flujos completos
        for msg in self.history[-15:]:
            messages.append(msg)
            
        messages.append({"role": "user", "content": user_message})
        
        try:
            # Llamada multiproveedor
            response = self.client.chat.completions.create(
                model=self.model_name,
                messages=messages,
                temperature=0.1,
                response_format={ "type": "json_object" }
            )
            
            texto_respuesta = response.choices[0].message.content
            json_data = extract_json_from_response(texto_respuesta)
            
            if json_data:
                # Guardar en su memoria interna lo que acaba de decidir para la próxima iteración, incluyendo el valor ingresado
                action = json_data.get('action')
                selector = json_data.get('selector')
                value = json_data.get('value', '')
                reasoning = json_data.get('reasoning')
                
                action_desc = f"Acción decidida: {action} en {selector}"
                if action in ['input', 'select'] and value:
                    action_desc += f" con el valor '{value}'"
                action_desc += f". Razón: {reasoning}"
                
                self.history.append({
                    "role": "assistant", 
                    "content": action_desc
                })
                return json_data
            else:
                msg = "⚠️ El motor de IA devolvió un formato que no se pudo parsear como JSON válido."
                if log_callback:
                    log_callback(f"[ERROR] {msg}")
                else:
                    print(msg)
                return None
                
        except Exception as e:
            msg = f"Error comunicándose con la IA ({self.provider}): {e}"
            if log_callback:
                log_callback(f"[ERROR] {msg}")
            else:
                print(msg)
            return None

    def summarize_report(self, raw_results, log_callback=None):
        def log(msg):
            if log_callback:
                log_callback(msg)
            else:
                print(msg)
                
        prompt = """
        Aquí tienes una lista de micro-pasos (acciones individuales como clics y tipeo) que realizó un agente QA en una aplicación web:
        
        {raw_results_json}
        
        Tu tarea es RESUMIR o AGRUPAR estos micro-pasos en pasos lógicos principales (máximo 5 a 8 pasos) para un reporte de pruebas profesional en formato JSON.
        Además, debes deducir un Título corto y el Módulo del sistema afectado basándote en la actividad realizada.
        Por ejemplo, si hubo 4 pasos para escribir credenciales y hacer clic en entrar, agruparlo como "Iniciar sesión".
        Para cada paso agrupado, debes elegir UNA "evidencia" (la ruta de la captura de pantalla de uno de los micro-pasos que mejor lo represente, preferiblemente el último del grupo).
        
        Devuelve ÚNICAMENTE un JSON con la siguiente estructura:
        {{
          "titulo": "Ej: Inicio de Sesión de Administrador",
          "modulo": "Ej: Autenticación",
          "pasos": [
            {{
              "num": 1,
              "accion": "Resumen de la acción principal",
              "esperado": "Lo que debía pasar",
              "obtenido": "Lo que realmente pasó",
              "defectos": "Ninguno o el error si lo hubo",
              "estado": "PASA o FALLA",
              "evidencia": "reports/ruta_exacta.png",
              "observaciones": ""
            }}
          ]
        }}
        """
        
        user_message = prompt.format(raw_results_json=json.dumps(raw_results, indent=2))
        
        try:
            log("[INFO] Resumiendo reporte con IA (Groq)...")
            response = self.client.chat.completions.create(
                model="llama-3.1-8b-instant" if self.provider == "groq" else self.model_name,
                messages=[{"role": "user", "content": user_message}],
                temperature=0.2,
                response_format={ "type": "json_object" }
            )
            
            texto_respuesta = response.choices[0].message.content
            json_data = extract_json_from_response(texto_respuesta)
            
            if json_data and "pasos" in json_data:
                for idx, p in enumerate(json_data["pasos"]):
                    p["num"] = idx + 1
                return json_data # Ahora devuelve el dict completo con titulo, modulo y pasos
            else:
                return {"titulo": "Prueba Autónoma", "modulo": "General", "pasos": raw_results}
                
        except Exception as e:
            log(f"Error al resumir reporte: {e}")
            return {"titulo": "Prueba Autónoma", "modulo": "General", "pasos": raw_results}

    def generate_gherkin(self, titulo, objetivo, pasos_resumidos, log_callback=None):
        def log(msg):
            if log_callback:
                log_callback(msg)
            else:
                print(msg)
                
        prompt = """
        Aquí tienes el resumen de una prueba automatizada que se acaba de ejecutar con éxito:
        
        Objetivo Original: {objetivo}
        Título de la Prueba: {titulo}
        Pasos Ejecutados:
        {pasos_json}
        
        Tu tarea es redactar esto estrictamente en formato Gherkin (.feature).
        Usa la sintaxis oficial (Feature, Scenario, Given, When, Then, And).
        Debe estar en el idioma del objetivo (generalmente Español).
        
        Devuelve ÚNICAMENTE el texto en Gherkin puro, sin markdown de bloques de código (```), sin JSON y sin comentarios adicionales.
        """
        user_message = prompt.format(
            objetivo=objetivo, 
            titulo=titulo, 
            pasos_json=json.dumps(pasos_resumidos, indent=2)
        )
        
        try:
            log("[INFO] Generando archivo Gherkin (.feature) con IA...")
            response = self.client.chat.completions.create(
                model="llama-3.1-8b-instant" if self.provider == "groq" else self.model_name,
                messages=[{"role": "user", "content": user_message}],
                temperature=0.2
            )
            
            gherkin_text = response.choices[0].message.content
            # Limpiar posible markdown residual
            gherkin_text = gherkin_text.replace("```gherkin", "").replace("```", "").strip()
            return gherkin_text
                
        except Exception as e:
            log(f"[ERROR] Fallo al generar Gherkin: {e}")
            return f"Feature: {titulo}\n\n  Scenario: Ejecución Autónoma\n    # Falló la generación de Gherkin"

