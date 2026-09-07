"""
PRUEBAS DE REGRESIÓN — RegressionTester
Re-ejecuta todos los casos de prueba documentados anteriormente (archivos .feature)
y reporta cuáles regresionaron (fallaron en esta ejecución cuando antes pasaban).
"""
import os
import re
import json
import threading
from datetime import datetime

from core.ai_engine import QAAgent
from core.test_executor import execute_autonomous_test


def parse_gherkin_objective(feature_content: str) -> str:
    """
    Extrae el objetivo principal de un archivo .feature Gherkin.
    Convierte el Scenario en un objetivo legible para el agente.
    """
    lines = feature_content.strip().splitlines()
    feature_name = ""
    scenario_name = ""
    steps = []

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("Feature:"):
            feature_name = stripped.replace("Feature:", "").strip()
        elif stripped.startswith("Scenario:"):
            scenario_name = stripped.replace("Scenario:", "").strip()
        elif any(stripped.startswith(k) for k in ["Given", "When", "Then", "And", "Pero"]):
            steps.append(stripped)

    if scenario_name:
        objective = f"{scenario_name}. "
    elif feature_name:
        objective = f"{feature_name}. "
    else:
        objective = "Ejecutar el caso de prueba. "

    if steps:
        objective += " ".join(steps)

    return objective.strip()


class RegressionTester:
    """
    Lee los archivos .feature existentes en el directorio de reportes
    y re-ejecuta cada escenario como prueba de regresión.
    """

    def __init__(self, frontend_url: str, reports_dir: str,
                 log_callback=None, stop_event=None):
        self.frontend_url = frontend_url
        self.reports_dir = reports_dir
        self.log = log_callback or print
        self.stop_event = stop_event
        self.regression_dir = os.path.join(reports_dir, "regression")
        os.makedirs(self.regression_dir, exist_ok=True)

    def _find_feature_files(self) -> list:
        """Busca todos los archivos .feature en el directorio de reportes."""
        features = []
        for fname in os.listdir(self.reports_dir):
            if fname.endswith(".feature"):
                features.append({
                    "filename": fname,
                    "path": os.path.join(self.reports_dir, fname),
                    "test_id": fname.split("_")[0] if "_" in fname else fname
                })
        return features

    def run(self) -> dict:
        """Ejecuta todas las pruebas de regresión."""
        self.log("[REGRESSION] ═══════════════════════════════════════════")
        self.log("[REGRESSION] 🔄 INICIANDO PRUEBAS DE REGRESIÓN")
        self.log(f"[REGRESSION] Directorio de reportes: {self.reports_dir}")
        self.log("[REGRESSION] ═══════════════════════════════════════════")

        feature_files = self._find_feature_files()

        if not feature_files:
            self.log("[REGRESSION] ⚠️ No se encontraron archivos .feature para regresión.")
            self.log("[REGRESSION] Tip: Ejecuta primero una prueba funcional (Caja Negra) para generar archivos .feature.")
            return {
                "type": "regression",
                "timestamp": datetime.now().isoformat(),
                "summary": {"total": 0, "passed": 0, "failed": 0, "pass_rate": 0},
                "results": [],
                "message": "No hay archivos .feature. Ejecuta primero una prueba funcional."
            }

        self.log(f"[REGRESSION] 📂 Encontrados {len(feature_files)} casos de prueba para regresión:")
        for f in feature_files:
            self.log(f"[REGRESSION]   → {f['filename']}")

        results = []
        passed = 0
        failed = 0

        for i, feature in enumerate(feature_files):
            if self.stop_event and self.stop_event.is_set():
                self.log("[REGRESSION] [STOP] Detenido por el usuario.")
                break

            self.log(f"[REGRESSION] ─────────────────────────────────────────")
            self.log(f"[REGRESSION] [{i+1}/{len(feature_files)}] Re-ejecutando: {feature['filename']}")

            try:
                with open(feature["path"], "r", encoding="utf-8") as f_file:
                    feature_content = f_file.read()

                objective = parse_gherkin_objective(feature_content)
                self.log(f"[REGRESSION] 🎯 Objetivo extraído: {objective[:150]}...")

                # Sub-directorio para evidencias de regresión
                regression_subdir = os.path.join(self.regression_dir, feature["test_id"])
                os.makedirs(regression_subdir, exist_ok=True)

                # Ejecutar el test
                os.environ["TARGET_URL"] = self.frontend_url
                raw_results = execute_autonomous_test(
                    main_objective=objective,
                    reports_dir=regression_subdir,
                    log_callback=self.log,
                    stop_event=self.stop_event
                )

                # Evaluar si el test pasó
                test_passed = any(r.get("status") == "Exitoso" for r in raw_results) and \
                              any(r.get("description", "").startswith("Validación final") for r in raw_results)

                if test_passed:
                    passed += 1
                    status = "PASA"
                    self.log(f"[REGRESSION] ✅ {feature['filename']} — PASA (sin regresión)")
                else:
                    failed += 1
                    status = "FALLA"
                    self.log(f"[REGRESSION] ❌ {feature['filename']} — FALLA (REGRESIÓN DETECTADA)")

                results.append({
                    "test_id": feature["test_id"],
                    "filename": feature["filename"],
                    "objective": objective,
                    "status": status,
                    "steps_executed": len(raw_results),
                    "error": "" if test_passed else "El agente no completó el objetivo exitosamente",
                    "evidence_dir": regression_subdir
                })

            except Exception as e:
                failed += 1
                self.log(f"[REGRESSION] ❌ Error ejecutando {feature['filename']}: {e}")
                results.append({
                    "test_id": feature["test_id"],
                    "filename": feature["filename"],
                    "objective": "N/A",
                    "status": "FALLA",
                    "steps_executed": 0,
                    "error": str(e),
                    "evidence_dir": ""
                })

        total = len(results)
        self.log("[REGRESSION] ═══════════════════════════════════════════")
        self.log(f"[REGRESSION] 📊 RESUMEN: {passed}/{total} sin regresión | {failed} regresiones detectadas")
        self.log("[REGRESSION] ═══════════════════════════════════════════")

        return {
            "type": "regression",
            "timestamp": datetime.now().isoformat(),
            "frontend_url": self.frontend_url,
            "summary": {
                "total": total,
                "passed": passed,
                "failed": failed,
                "pass_rate": round((passed / total * 100) if total > 0 else 0, 1),
                "regressions": failed
            },
            "results": results
        }
