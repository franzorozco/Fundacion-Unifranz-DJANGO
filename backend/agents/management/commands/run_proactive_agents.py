import json
from django.core.management.base import BaseCommand
from agents.signals import run_proactive_scan


class Command(BaseCommand):
    help = (
        "Ejecuta el escáner proactivo de anomalías (Nivel 5): detecta campañas rezagadas, "
        "solicitudes >48h sin asignar y tareas prioritarias con déficit de voluntarios."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--notify",
            action="store_true",
            help="Envía notificaciones internas a coordinadores/administradores si se crean alertas nuevas.",
        )
        parser.add_argument(
            "--json",
            action="store_true",
            help="Imprime el resultado en formato JSON.",
        )

    def handle(self, *args, **options):
        result = run_proactive_scan(notify=options["notify"])

        if options["json"]:
            self.stdout.write(json.dumps(result, ensure_ascii=False))
            return

        count = result["new_alerts_created"]
        if count > 0:
            self.stdout.write(
                self.style.SUCCESS(
                    f"[Agente Proactivo] Se crearon {count} nueva(s) alerta(s): {result['alert_ids']}"
                )
            )
        else:
            self.stdout.write("[Agente Proactivo] Escaneo completado sin nuevas anomalías.")
