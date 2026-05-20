import json
import urllib.request
import urllib.error
from datetime import timedelta
from django.utils import timezone
from django.db.models import Sum

class AdminChatbotAgent:
    def __init__(self):
        self._load_models()
        self.ollama_url = "http://localhost:11434/api/generate"
        # Modelo por defecto, si no funciona se mostrará un error amigable pidiendo descargarlo.
        self.model = "llama3" 

    def _load_models(self):
        """Lazy-import all models to avoid circular imports."""
        from task.models import Task, TaskVolunteer
        from donations.models import Donation
        from campaigns.models import Campaign
        try:
            from volunteer.models import VolunteerApplication
            self.VolunteerApplication = VolunteerApplication
        except Exception:
            self.VolunteerApplication = None

        try:
            from django.contrib.auth import get_user_model
            self.User = get_user_model()
        except Exception:
            self.User = None

        self.Task = Task
        self.TaskVolunteer = TaskVolunteer
        self.Donation = Donation
        self.Campaign = Campaign

    def respond(self, message: str) -> dict:
        """
        Main entry point.
        Returns {"text": str, "data": dict | None}
        """
        context_text = self._gather_context()
        
        system_prompt = (
            "Eres el Asistente Administrativo virtual de 'Fundación Solidaria', una ONG. "
            "Tu tarea es responder a las preguntas de los administradores basándote ÚNICA Y EXCLUSIVAMENTE en el contexto del sistema que se te proporciona a continuación. "
            "NO inventes información. Si te preguntan algo que no está en el contexto o que no tiene relación con la fundación o el sistema, "
            "responde amablemente que solo puedes ayudar con información de la plataforma administrativa y sus datos actuales.\n\n"
            "Responde de manera profesional, clara, directa y muy concisa. Utiliza formato Markdown (negritas, listas, emojis) para que tu respuesta sea fácil de leer.\n\n"
            f"--- CONTEXTO ACTUAL DE LA BASE DE DATOS ---\n{context_text}\n-----------------------------------"
        )
        
        payload = {
            "model": self.model,
            "prompt": message,
            "system": system_prompt,
            "stream": False
        }
        
        try:
            req = urllib.request.Request(
                self.ollama_url, 
                data=json.dumps(payload).encode('utf-8'),
                headers={'Content-Type': 'application/json'}
            )
            # Aumentamos el timeout porque los modelos de Ollama pueden tardar un poco en responder
            with urllib.request.urlopen(req, timeout=45) as response:
                result = json.loads(response.read().decode('utf-8'))
                llm_text = result.get("response", "Error al generar respuesta.")
                return {"text": llm_text, "data": None}
        except Exception as e:
            # Fallback en caso de que Ollama esté apagado o el modelo no exista
            return {
                "text": f"⚠️ **Error de conexión con la IA local:** No se pudo comunicar con Ollama en {self.ollama_url}. "
                        f"Asegúrate de que el servicio de Ollama esté ejecutándose y de tener el modelo `{self.model}` descargado (puedes ejecutar `ollama run {self.model}` en tu terminal).\n\n*Detalle técnico: {str(e)}*",
                "data": None
            }

    def _gather_context(self) -> str:
        """
        Recolecta estadísticas de la base de datos para inyectarlas como contexto en el LLM.
        """
        now = timezone.now()
        week_ago = now - timedelta(days=7)

        # Tasks
        tasks_open = self.Task.objects.filter(is_deleted=False, status="open").count()
        tasks_urgent = self.Task.objects.filter(is_deleted=False, status="open", priority__in=["urgent","high"]).count()
        urgent_tasks_list = self.Task.objects.filter(is_deleted=False, status="open", priority__in=["urgent","high"])[:5]
        urgent_tasks_names = ", ".join([t.title for t in urgent_tasks_list])

        # Donations
        donations_pnd = self.Donation.objects.filter(status="pending").count()
        pickup_pnd = self.Donation.objects.filter(status="pending", requires_pickup=True).count()
        money = self.Donation.objects.filter(status="accepted").aggregate(total=Sum("money_amount"))["total"] or 0
        
        # Campaigns
        campaigns_act = self.Campaign.objects.filter(is_active=True).count() if hasattr(self.Campaign, 'is_active') else self.Campaign.objects.all().count()

        # Users
        users_total = self.User.objects.filter(is_active=True).count() if self.User else 0
        new_users = self.User.objects.filter(date_joined__gte=week_ago).count() if self.User else 0

        # Volunteer applications
        vol_pending = 0
        if self.VolunteerApplication:
            vol_pending = self.VolunteerApplication.objects.filter(status="pending").count()

        lines = [
            f"1. Usuarios Totales Registrados: {users_total}",
            f"2. Usuarios Nuevos (últimos 7 días): {new_users}",
            f"3. Tareas Abiertas Disponibles: {tasks_open}",
            f"4. Tareas Urgentes o de Alta Prioridad: {tasks_urgent}",
            f"5. Nombres de algunas tareas urgentes: {urgent_tasks_names if urgent_tasks_names else 'Ninguna'}",
            f"6. Donaciones Pendientes de Revisión: {donations_pnd}",
            f"7. Donaciones con Recojo Físico Pendiente: {pickup_pnd}",
            f"8. Dinero Total Recaudado (en Bs): {money:,.0f}",
            f"9. Campañas Activas: {campaigns_act}",
            f"10. Solicitudes de Voluntariado Pendientes de Revisión: {vol_pending}",
        ]
        return "\n".join(lines)
