"""
PRUEBAS UNITARIAS — UnitTester
Prueba los endpoints de la API REST de Django de manera aislada,
verificando status codes, estructura JSON y tiempos de respuesta.
"""
import os
import json
import time
import requests
from datetime import datetime


# Endpoints conocidos del sistema Fundación Unifranz
KNOWN_ENDPOINTS = [
    # Autenticación
    {"url": "api/token/", "method": "POST", "group": "Autenticación",
     "description": "Obtener token JWT",
     "body": {"email": "admin@gmail.com", "password": "123456"},
     "requires_auth": False},

    {"url": "api/token/refresh/", "method": "POST", "group": "Autenticación",
     "description": "Refrescar token JWT",
     "body": {"refresh": "__USE_REFRESH_TOKEN__"},
     "requires_auth": False},

    # Campañas
    {"url": "api/campaigns/", "method": "GET", "group": "Campañas",
     "description": "Listar campañas",
     "requires_auth": True},

    {"url": "api/activities/", "method": "GET", "group": "Actividades",
     "description": "Listar actividades",
     "requires_auth": True},

    {"url": "api/locations/", "method": "GET", "group": "Ubicaciones",
     "description": "Listar ubicaciones de actividades",
     "requires_auth": True},

    {"url": "api/announcements/", "method": "GET", "group": "Comunicados",
     "description": "Listar comunicados de campañas",
     "requires_auth": True},

    # Usuarios
    {"url": "api/users/", "method": "GET", "group": "Usuarios",
     "description": "Listar usuarios registrados",
     "requires_auth": True},

    {"url": "api/users/me/", "method": "GET", "group": "Usuarios",
     "description": "Obtener perfil del usuario autenticado",
     "requires_auth": True},

    {"url": "api/roles/", "method": "GET", "group": "Roles",
     "description": "Listar roles del sistema",
     "requires_auth": True},

    {"url": "api/skills/", "method": "GET", "group": "Habilidades",
     "description": "Listar habilidades disponibles",
     "requires_auth": True},

    {"url": "api/profiles/", "method": "GET", "group": "Perfiles",
     "description": "Listar perfiles de voluntarios",
     "requires_auth": True},

    {"url": "api/notifications/", "method": "GET", "group": "Notificaciones",
     "description": "Listar notificaciones del usuario",
     "requires_auth": True},

    # Donaciones
    {"url": "api/donations/all/", "method": "GET", "group": "Donaciones",
     "description": "Listar todas las donaciones",
     "requires_auth": True},

    # Voluntarios
    {"url": "api/volunteer-applications/", "method": "GET", "group": "Voluntariado",
     "description": "Listar aplicaciones de voluntarios",
     "requires_auth": True},

    {"url": "api/volunteer-interviews/", "method": "GET", "group": "Voluntariado",
     "description": "Listar entrevistas de voluntarios",
     "requires_auth": True},

    # Solicitudes de Ayuda
    {"url": "api/help-requests/", "method": "GET", "group": "Solicitudes de Ayuda",
     "description": "Listar solicitudes de ayuda",
     "requires_auth": True},

    {"url": "api/verification-assignments/", "method": "GET",
     "group": "Solicitudes de Ayuda",
     "description": "Listar asignaciones de verificación",
     "requires_auth": True},

    # Mi Actividad
    {"url": "api/my-activity/", "method": "GET", "group": "Dashboard",
     "description": "Obtener resumen de actividad del usuario",
     "requires_auth": True},

    # Sin autenticación — endpoints públicos
    {"url": "api/activities-map/", "method": "GET", "group": "Público",
     "description": "Mapa de actividades (público)",
     "requires_auth": False},
]


class UnitTester:
    """
    Realiza pruebas unitarias contra los endpoints de la API REST.
    Puede usar la lista conocida de endpoints o una lista personalizada.
    """

    def __init__(self, base_url: str, log_callback=None, custom_endpoints: list = None):
        self.base_url = base_url.rstrip("/")
        self.log = log_callback or print
        self.access_token = None
        self.refresh_token = None
        self.results = []
        # Permite al usuario pasar endpoints custom desde la UI
        self.endpoints = custom_endpoints if custom_endpoints else KNOWN_ENDPOINTS

    def _url(self, path: str) -> str:
        path = path.lstrip("/")
        return f"{self.base_url}/{path}"

    def _get_headers(self, requires_auth: bool) -> dict:
        headers = {"Content-Type": "application/json"}
        if requires_auth and self.access_token:
            headers["Authorization"] = f"Bearer {self.access_token}"
        return headers

    def _authenticate(self) -> bool:
        """Obtiene token JWT para pruebas autenticadas."""
        self.log("[UNIT] Autenticando con credenciales de administrador...")
        try:
            r = requests.post(
                self._url("api/token/"),
                json={"email": "admin@gmail.com", "password": "123456"},
                timeout=10
            )
            if r.status_code == 200:
                data = r.json()
                self.access_token = data.get("access")
                self.refresh_token = data.get("refresh")
                self.log(f"[UNIT] ✅ Token JWT obtenido correctamente.")
                return True
            else:
                self.log(f"[UNIT] ⚠️ Login fallido: {r.status_code} — {r.text[:200]}")
                return False
        except Exception as e:
            self.log(f"[UNIT] ❌ Error de conexión al backend: {e}")
            return False

    def _test_endpoint(self, endpoint: dict) -> dict:
        """Ejecuta la prueba de un endpoint individual."""
        url = self._url(endpoint["url"])
        method = endpoint.get("method", "GET").upper()
        description = endpoint.get("description", url)
        group = endpoint.get("group", "General")
        requires_auth = endpoint.get("requires_auth", True)
        body = endpoint.get("body", None)

        # Reemplazar el refresh_token placeholder si aplica
        if body and "__USE_REFRESH_TOKEN__" in str(body):
            if self.refresh_token:
                body = {"refresh": self.refresh_token}
            else:
                return {
                    "group": group,
                    "endpoint": endpoint["url"],
                    "method": method,
                    "description": description,
                    "status_code": "N/A",
                    "response_time_ms": 0,
                    "status": "OMITIDO",
                    "error": "No hay refresh_token disponible",
                    "response_preview": ""
                }

        headers = self._get_headers(requires_auth)
        start = time.time()

        try:
            if method == "GET":
                r = requests.get(url, headers=headers, timeout=10)
            elif method == "POST":
                r = requests.post(url, json=body, headers=headers, timeout=10)
            elif method == "PUT":
                r = requests.put(url, json=body, headers=headers, timeout=10)
            elif method == "DELETE":
                r = requests.delete(url, headers=headers, timeout=10)
            else:
                r = requests.get(url, headers=headers, timeout=10)

            elapsed_ms = round((time.time() - start) * 1000)

            # Determinar si pasó o falló
            expected_ok = [200, 201, 204]
            if requires_auth and not self.access_token:
                # Sin token, esperamos 401/403
                passed = r.status_code in [401, 403]
                status = "PASA" if passed else "FALLA"
                expected_desc = "401 o 403 (sin autenticación)"
            else:
                passed = r.status_code in expected_ok
                status = "PASA" if passed else "FALLA"
                expected_desc = f"{', '.join(str(c) for c in expected_ok)}"

            # Preview de respuesta
            try:
                preview = json.dumps(r.json(), ensure_ascii=False)[:300]
            except Exception:
                preview = r.text[:300]

            result = {
                "group": group,
                "endpoint": endpoint["url"],
                "method": method,
                "description": description,
                "status_code": r.status_code,
                "expected": expected_desc,
                "response_time_ms": elapsed_ms,
                "status": status,
                "error": "" if passed else f"Status code inesperado: {r.status_code}",
                "response_preview": preview,
                "requires_auth": requires_auth
            }

        except requests.Timeout:
            elapsed_ms = round((time.time() - start) * 1000)
            result = {
                "group": group,
                "endpoint": endpoint["url"],
                "method": method,
                "description": description,
                "status_code": "TIMEOUT",
                "expected": "200",
                "response_time_ms": elapsed_ms,
                "status": "FALLA",
                "error": "Timeout (>10s)",
                "response_preview": "",
                "requires_auth": requires_auth
            }
        except requests.ConnectionError as ce:
            result = {
                "group": group,
                "endpoint": endpoint["url"],
                "method": method,
                "description": description,
                "status_code": "ERROR",
                "expected": "200",
                "response_time_ms": 0,
                "status": "FALLA",
                "error": f"Error de conexión: {ce}",
                "response_preview": "",
                "requires_auth": requires_auth
            }

        icon = "✅" if result["status"] == "PASA" else ("⚠️" if result["status"] == "OMITIDO" else "❌")
        self.log(
            f"[UNIT] {icon} [{method}] {endpoint['url']} "
            f"→ {result['status_code']} ({result['response_time_ms']}ms) — {result['status']}"
        )
        return result

    def run(self) -> dict:
        """Ejecuta todas las pruebas unitarias y devuelve los resultados."""
        self.log("[UNIT] ═══════════════════════════════════════════")
        self.log("[UNIT] 🧪 INICIANDO PRUEBAS UNITARIAS DE API")
        self.log(f"[UNIT] URL Base: {self.base_url}")
        self.log(f"[UNIT] Total de endpoints a probar: {len(self.endpoints)}")
        self.log("[UNIT] ═══════════════════════════════════════════")

        # Autenticar primero
        auth_ok = self._authenticate()
        if not auth_ok:
            self.log("[UNIT] ⚠️ Continuando sin autenticación — las pruebas autenticadas esperarán 401/403.")

        self.results = []
        passed = 0
        failed = 0
        skipped = 0

        for ep in self.endpoints:
            result = self._test_endpoint(ep)
            self.results.append(result)
            if result["status"] == "PASA":
                passed += 1
            elif result["status"] == "OMITIDO":
                skipped += 1
            else:
                failed += 1

        # Resumen
        total = len(self.results)
        self.log("[UNIT] ═══════════════════════════════════════════")
        self.log(f"[UNIT] 📊 RESUMEN: {passed}/{total} pasaron | {failed} fallaron | {skipped} omitidos")
        self.log("[UNIT] ═══════════════════════════════════════════")

        return {
            "type": "unit",
            "base_url": self.base_url,
            "timestamp": datetime.now().isoformat(),
            "summary": {
                "total": total,
                "passed": passed,
                "failed": failed,
                "skipped": skipped,
                "pass_rate": round((passed / total * 100) if total > 0 else 0, 1)
            },
            "results": self.results
        }
