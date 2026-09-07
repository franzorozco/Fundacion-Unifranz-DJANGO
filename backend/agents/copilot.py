import json
import urllib.request

class CopilotAgent:
    """
    Agente que genera contenido (Campañas, Tareas, Comunicados, Donaciones)
    a partir de un prompt o instrucciones breves.
    """
    def __init__(self, context_type, prompt):
        self.context_type = context_type # "campaign", "task", "announcement", "event", "donation_extraction"
        self.prompt = prompt

    def generate(self):
        system_prompt = (
            "Eres el Asistente Copilot de la Fundación. Tu trabajo es tomar ideas breves "
            "y convertirlas en contenido formal, estructurado y listo para publicar en formato JSON estricto."
        )

        user_prompt = ""
        fallback_response = {}

        if self.context_type == "campaign":
            user_prompt = (
                f"Convierte esta idea en una campaña: '{self.prompt}'\n\n"
                "Retorna un JSON exacto con las siguientes claves:\n"
                '{"title": "Título llamativo (max 50 chars)", '
                '"description": "Descripción detallada de al menos 3 párrafos explicando por qué es importante y cómo ayuda", '
                '"category": "Una categoría entre: Educación, Salud, Alimentación, Ambiente, Social", '
                '"goal_amount": 5000 (número), '
                '"tags": "tag1,tag2,tag3" (separados por coma, sin espacios extras)}'
            )
            fallback_response = {
                "title": f"Campaña de Apoyo Solidario",
                "description": f"Te invitamos a ser parte de esta increíble iniciativa: {self.prompt}. Nuestro objetivo principal es recaudar fondos y artículos para llevar alivio a quienes más lo necesitan. Tu aporte es vital para nuestra comunidad. ¡Únete a nosotros, conviértete en voluntario, o realiza una donación hoy mismo y juntos hagamos la diferencia!",
                "category": "Social",
                "goal_amount": 5000,
                "tags": "ayuda,voluntarios"
            }
        
        elif self.context_type == "task":
            user_prompt = (
                f"Convierte esta idea en una tarea: '{self.prompt}'\n\n"
                "Retorna un JSON exacto con las siguientes claves:\n"
                '{"title": "Título corto y claro", '
                '"description": "Descripción persuasiva que invite a los voluntarios a participar, explicando qué harán", '
                '"required_volunteers": numero estimado (ej. 3), '
                '"suggested_skills": ["Habilidad1", "Habilidad2"]}'
            )
            fallback_response = {
                "title": f"Requerimos Voluntarios para Apoyo",
                "description": f"Buscamos voluntarios entusiastas y comprometidos para la siguiente labor: {self.prompt}. Como voluntario, nos ayudarás a organizar y llevar a cabo las actividades principales. ¡Tu participación es esencial para lograr nuestra meta! Te esperamos.",
                "required_volunteers": 5,
                "suggested_skills": ["Trabajo en Equipo", "Comunicación"]
            }

        elif self.context_type == "announcement":
            user_prompt = (
                f"Redacta un comunicado sobre: '{self.prompt}'\n\n"
                "Retorna un JSON exacto con las siguientes claves:\n"
                '{"title": "Título del comunicado", '
                '"content": "Contenido del comunicado, formal pero amigable"}'
            )
            fallback_response = {
                "title": "Aviso Importante",
                "content": f"Estimada comunidad: Queremos informarles lo siguiente: {self.prompt}. Agradecemos su comprensión y compromiso constante."
            }

        elif self.context_type == "event":
            user_prompt = (
                f"Estructura esta actividad/evento: '{self.prompt}'\n\n"
                "Retorna un JSON exacto con las siguientes claves:\n"
                '{"title": "Título del evento", '
                '"description": "Descripción detallada y logística del evento"}'
            )
            fallback_response = {
                "title": f"Organización de Actividad Central",
                "description": f"Únete a esta actividad especial. Detalles generales de la logística: {self.prompt}. Nos reuniremos a primera hora, se entregarán materiales a los participantes y luego nos dividiremos en equipos. Te esperamos para compartir una experiencia inolvidable."
            }

        elif self.context_type == "donation_extraction":
            user_prompt = (
                f"Extrae los ítems a donar de este texto: '{self.prompt}'\n\n"
                "Retorna un JSON exacto con la siguiente clave:\n"
                '{"items": [{"name": "nombre del item", "quantity": numero, "condition": "Nuevo|Usado"}]}'
            )
            fallback_response = {
                "items": [
                    {"name": "Ítems extraídos (Ajusta manualmente)", "quantity": 1, "condition": "Usado"}
                ]
            }

        try:
            req = urllib.request.Request(
                'http://127.0.0.1:11434/api/generate',
                data=json.dumps({'model': 'llama3', 'system': system_prompt, 'prompt': user_prompt, 'stream': False, 'format': 'json'}).encode('utf-8'),
                headers={'Content-Type': 'application/json'}
            )
            with urllib.request.urlopen(req, timeout=15) as response:
                result = json.loads(response.read().decode('utf-8'))
                raw_response = result.get("response", "").strip()
                
                try:
                    return json.loads(raw_response)
                except json.JSONDecodeError:
                    return fallback_response
        except Exception as e:
            print("Copilot Ollama connection failed, using fallback:", e)
            return fallback_response
