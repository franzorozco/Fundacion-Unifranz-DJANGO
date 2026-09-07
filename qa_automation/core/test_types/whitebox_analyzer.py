"""
PRUEBAS DE CAJA BLANCA — WhiteboxAnalyzer
Analiza el código fuente del backend Django usando análisis estático (AST + IA).
Detecta malas prácticas, falta de manejo de errores, vistas sin autenticación,
queries potencialmente peligrosas y código duplicado.
"""
import os
import ast
import json
import re
from datetime import datetime
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()

# Directorio raíz del backend Django
BACKEND_ROOT = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "..", "backend")
)

# Apps del proyecto a analizar
APPS_TO_ANALYZE = [
    "campaigns",
    "users",
    "donations",
    "volunteer",
    "aid_requests",
    "task",
    "core",
    "agents",
]

# Archivos a analizar dentro de cada app
FILES_TO_ANALYZE = ["views.py", "models.py", "serializers.py", "urls.py"]


class WhiteboxAnalyzer:
    """
    Realiza análisis estático del código fuente backend de la Fundación Unifranz.
    """

    def __init__(self, log_callback=None, backend_root: str = None):
        self.log = log_callback or print
        self.backend_root = backend_root or BACKEND_ROOT
        self.findings = []
        self.analyzed_files = []

        # Configurar cliente IA
        provider = os.getenv("AI_PROVIDER", "groq").lower()
        if provider == "groq":
            self.client = OpenAI(
                api_key=os.getenv("GROQ_API_KEY"),
                base_url="https://api.groq.com/openai/v1"
            )
            self.model = "llama-3.1-8b-instant"
        elif provider == "ollama":
            self.client = OpenAI(api_key="ollama", base_url="http://localhost:11434/v1")
            self.model = "llama3.2:1b"
        else:
            self.client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
            self.model = "gpt-4o-mini"

    # ── Analizadores AST ─────────────────────────────────────────────────────

    def _analyze_views_ast(self, source_code: str, filepath: str) -> list:
        """Analiza views.py para detectar funciones sin manejo de excepciones."""
        issues = []
        try:
            tree = ast.parse(source_code)
        except SyntaxError as e:
            return [{"severity": "ERROR", "issue": f"Error de sintaxis: {e}", "line": 0}]

        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                func_name = node.name
                has_try = any(isinstance(child, ast.Try) for child in ast.walk(node))
                has_return = any(isinstance(child, ast.Return) for child in ast.walk(node))

                # Detectar funciones de vista sin try/except
                if "view" in func_name.lower() or "api_" in func_name.lower():
                    if not has_try:
                        issues.append({
                            "severity": "WARNING",
                            "issue": f"La función `{func_name}` en views.py no tiene bloque try/except",
                            "line": node.lineno,
                            "recommendation": "Envuelve la lógica de la vista en try/except para manejar errores inesperados."
                        })

        return issues

    def _analyze_models_ast(self, source_code: str, filepath: str) -> list:
        """Analiza models.py para detectar problemas comunes."""
        issues = []
        try:
            tree = ast.parse(source_code)
        except SyntaxError:
            return []

        for node in ast.walk(tree):
            if isinstance(node, ast.ClassDef):
                # Detectar modelos sin __str__
                has_str = any(
                    isinstance(n, ast.FunctionDef) and n.name == "__str__"
                    for n in node.body
                )
                is_model = any(
                    "Model" in (getattr(base, "id", "") or getattr(base, "attr", ""))
                    for base in node.bases
                )
                if is_model and not has_str:
                    issues.append({
                        "severity": "INFO",
                        "issue": f"El modelo `{node.name}` no tiene método `__str__` definido",
                        "line": node.lineno,
                        "recommendation": "Agrega un __str__ para mejor legibilidad en el admin de Django."
                    })

                # Detectar ForeignKey sin on_delete
                for child in ast.walk(node):
                    if isinstance(child, ast.Call):
                        func = getattr(child.func, "attr", "") or getattr(child.func, "id", "")
                        if func == "ForeignKey":
                            has_on_delete = any(kw.arg == "on_delete" for kw in child.keywords)
                            if not has_on_delete:
                                issues.append({
                                    "severity": "ERROR",
                                    "issue": f"ForeignKey en `{node.name}` sin parámetro `on_delete`",
                                    "line": getattr(child, "lineno", 0),
                                    "recommendation": "Añade on_delete=models.CASCADE o similar."
                                })
        return issues

    def _check_security_patterns(self, source_code: str, filepath: str) -> list:
        """Busca patrones de seguridad peligrosos en el código fuente."""
        issues = []
        lines = source_code.splitlines()

        danger_patterns = [
            (r"eval\(", "ERROR", "Uso de `eval()` detectado — riesgo de ejecución de código arbitrario"),
            (r"exec\(", "ERROR", "Uso de `exec()` detectado — riesgo de ejecución de código arbitrario"),
            (r"shell=True", "WARNING", "subprocess con `shell=True` — riesgo de command injection"),
            (r"SECRET_KEY\s*=\s*['\"][^'\"]{1,10}['\"]", "WARNING", "SECRET_KEY corta o débil detectada"),
            (r"DEBUG\s*=\s*True", "INFO", "DEBUG=True en configuración — no usar en producción"),
            (r"\.raw\(", "WARNING", "Uso de `.raw()` en ORM — posible inyección SQL si hay input del usuario"),
            (r"AllowAny", "INFO", "Permiso `AllowAny` — verifica que este endpoint no expone datos sensibles"),
            (r"password.*=.*['\"]123", "ERROR", "Contraseña por defecto débil en código fuente"),
            (r"ALLOWED_HOSTS\s*=\s*\[\"\\*\"\]", "WARNING", "ALLOWED_HOSTS con wildcard — restringir en producción"),
        ]

        for line_num, line in enumerate(lines, 1):
            for pattern, severity, message in danger_patterns:
                if re.search(pattern, line):
                    issues.append({
                        "severity": severity,
                        "issue": message,
                        "line": line_num,
                        "code_snippet": line.strip()[:120],
                        "recommendation": "Revisar y corregir antes de desplegar en producción."
                    })
        return issues

    def _ai_review_code(self, source_code: str, filename: str) -> list:
        """Usa la IA para detectar problemas adicionales en el código."""
        if len(source_code) > 4000:
            source_code = source_code[:4000] + "\n... (código truncado)"

        prompt = f"""Analiza este archivo Python del backend Django de una fundación sin fines de lucro.
Archivo: {filename}

Código:
```python
{source_code}
```

Identifica SOLO problemas reales y concretos. Busca:
1. Queries N+1 (select_related/prefetch_related faltantes)
2. Vistas que retornan datos sensibles sin paginación
3. Endpoints que deberían requerir autenticación y no la tienen
4. Lógica de negocio en serializers que debería estar en models/services
5. Campos de modelo sin índices para búsquedas frecuentes

Responde ÚNICAMENTE con un JSON válido:
{{
  "findings": [
    {{
      "severity": "ERROR|WARNING|INFO",
      "issue": "descripción del problema",
      "line": número_de_línea_aproximado_o_0,
      "recommendation": "cómo solucionarlo"
    }}
  ]
}}

Si no encuentras problemas significativos, responde: {{"findings": []}}
"""
        try:
            response = self.client.chat.completions.create(
                model=self.model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.1,
                response_format={"type": "json_object"}
            )
            data = json.loads(response.choices[0].message.content)
            return data.get("findings", [])
        except Exception as e:
            self.log(f"[WHITEBOX] ⚠️ IA no disponible para {filename}: {e}")
            return []

    def run(self) -> dict:
        """Ejecuta el análisis de caja blanca completo."""
        self.log("[WHITEBOX] ═══════════════════════════════════════════")
        self.log("[WHITEBOX] 🔬 INICIANDO ANÁLISIS DE CAJA BLANCA")
        self.log(f"[WHITEBOX] Directorio backend: {self.backend_root}")
        self.log("[WHITEBOX] ═══════════════════════════════════════════")

        all_findings = []
        files_analyzed = 0
        errors_count = 0
        warnings_count = 0
        info_count = 0

        for app_name in APPS_TO_ANALYZE:
            app_dir = os.path.join(self.backend_root, app_name)
            if not os.path.isdir(app_dir):
                self.log(f"[WHITEBOX] ⚠️ App no encontrada: {app_name}")
                continue

            self.log(f"[WHITEBOX] 📁 Analizando app: {app_name}/")

            for file_name in FILES_TO_ANALYZE:
                file_path = os.path.join(app_dir, file_name)
                if not os.path.isfile(file_path):
                    continue

                self.log(f"[WHITEBOX]   → {app_name}/{file_name}")
                files_analyzed += 1

                try:
                    with open(file_path, "r", encoding="utf-8", errors="replace") as f:
                        source_code = f.read()
                except Exception as e:
                    self.log(f"[WHITEBOX] ❌ No se pudo leer {file_path}: {e}")
                    continue

                file_findings = []

                # Análisis AST
                if file_name == "views.py":
                    file_findings += self._analyze_views_ast(source_code, file_path)
                elif file_name == "models.py":
                    file_findings += self._analyze_models_ast(source_code, file_path)

                # Patrones de seguridad (todos los archivos)
                file_findings += self._check_security_patterns(source_code, file_path)

                # Revisión con IA (solo views y models por costo)
                if file_name in ["views.py", "models.py"]:
                    ai_findings = self._ai_review_code(source_code, f"{app_name}/{file_name}")
                    file_findings += ai_findings

                # Contadores
                for f_item in file_findings:
                    sev = f_item.get("severity", "INFO")
                    if sev == "ERROR":
                        errors_count += 1
                    elif sev == "WARNING":
                        warnings_count += 1
                    else:
                        info_count += 1
                    f_item["file"] = f"{app_name}/{file_name}"

                if file_findings:
                    self.log(f"[WHITEBOX]     → {len(file_findings)} hallazgos en {app_name}/{file_name}")

                all_findings += file_findings

        # Análisis del settings.py
        settings_path = os.path.join(self.backend_root, "backend", "settings.py")
        if os.path.isfile(settings_path):
            self.log("[WHITEBOX]   → backend/settings.py")
            files_analyzed += 1
            try:
                with open(settings_path, "r", encoding="utf-8") as f:
                    settings_code = f.read()
                settings_findings = self._check_security_patterns(settings_code, settings_path)
                for f_item in settings_findings:
                    f_item["file"] = "backend/settings.py"
                    sev = f_item.get("severity", "INFO")
                    if sev == "ERROR":
                        errors_count += 1
                    elif sev == "WARNING":
                        warnings_count += 1
                    else:
                        info_count += 1
                all_findings += settings_findings
            except Exception as e:
                self.log(f"[WHITEBOX] ❌ Error leyendo settings.py: {e}")

        total_findings = len(all_findings)
        self.log("[WHITEBOX] ═══════════════════════════════════════════")
        self.log(f"[WHITEBOX] 📊 RESUMEN:")
        self.log(f"[WHITEBOX]   Archivos analizados: {files_analyzed}")
        self.log(f"[WHITEBOX]   Total hallazgos: {total_findings}")
        self.log(f"[WHITEBOX]   🔴 Errores: {errors_count}")
        self.log(f"[WHITEBOX]   🟡 Advertencias: {warnings_count}")
        self.log(f"[WHITEBOX]   🔵 Informativos: {info_count}")
        self.log("[WHITEBOX] ═══════════════════════════════════════════")

        # Agrupar por app/archivo para el reporte
        grouped = {}
        for finding in all_findings:
            file_key = finding.get("file", "Desconocido")
            if file_key not in grouped:
                grouped[file_key] = []
            grouped[file_key].append(finding)

        return {
            "type": "whitebox",
            "timestamp": datetime.now().isoformat(),
            "backend_root": self.backend_root,
            "summary": {
                "files_analyzed": files_analyzed,
                "total_findings": total_findings,
                "errors": errors_count,
                "warnings": warnings_count,
                "info": info_count,
                "quality_score": max(0, 100 - (errors_count * 10) - (warnings_count * 3) - info_count)
            },
            "findings_by_file": grouped,
            "all_findings": all_findings
        }
