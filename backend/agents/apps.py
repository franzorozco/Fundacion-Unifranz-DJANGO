from django.apps import AppConfig


class AgentsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'agents'

    def ready(self):
        # Activar señales proactivas (Nivel 5)
        import agents.signals  # noqa: F401
