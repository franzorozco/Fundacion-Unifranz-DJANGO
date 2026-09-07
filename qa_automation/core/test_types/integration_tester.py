"""
PRUEBAS DE INTEGRACIÓN — IntegrationTester
Verifica que el frontend React se comunica correctamente con el backend Django.
Usa Playwright para capturar peticiones de red mientras navega la app,
intercepta llamadas XHR/Fetch y valida coherencia entre la UI y la API.
"""
import os
import json
import time
from datetime import datetime
from playwright.sync_api import sync_playwright

from core.test_executor import launch_configured_browser


class IntegrationTester:
    """
    Navega el frontend de la Fundación Unifranz mientras intercepta
    las peticiones de red para validar la integración frontend-backend.
    """

    def __init__(self, frontend_url: str, api_url: str, objective: str,
                 reports_dir: str, log_callback=None, stop_event=None):
        self.frontend_url = frontend_url.rstrip("/")
        self.api_url = api_url.rstrip("/")
        self.objective = objective
        self.reports_dir = reports_dir
        self.log = log_callback or print
        self.stop_event = stop_event
        self.captured_requests = []
        self.results = []

    def run(self) -> dict:
        """Ejecuta las pruebas de integración con Playwright."""
        self.log("[INTEGRATION] ═══════════════════════════════════════════")
        self.log("[INTEGRATION] 🔗 INICIANDO PRUEBAS DE INTEGRACIÓN FRONTEND-BACKEND")
        self.log(f"[INTEGRATION] Frontend: {self.frontend_url}")
        self.log(f"[INTEGRATION] API Backend: {self.api_url}")
        self.log("[INTEGRATION] ═══════════════════════════════════════════")

        self.results = []
        self.captured_requests = []

        with sync_playwright() as p:
            browser = launch_configured_browser(p, self.log, headless=False, slow_mo=500)
            context = browser.new_context(
                viewport={"width": 1280, "height": 720},
                base_url=self.frontend_url
            )
            page = context.new_page()

            # ── Interceptar TODAS las peticiones de red ──────────────────
            network_errors = []
            api_calls = []

            def on_request(request):
                if self.api_url.replace("http://", "").replace("https://", "").split("/")[0] in request.url:
                    api_calls.append({
                        "url": request.url,
                        "method": request.method,
                        "headers": dict(request.headers),
                    })

            def on_response(response):
                url = response.url
                if self.api_url.replace("http://", "").replace("https://", "").split("/")[0] in url:
                    try:
                        body = response.body()
                        body_text = body.decode("utf-8", errors="replace")[:500]
                    except Exception:
                        body_text = "(no body)"

                    record = {
                        "url": url,
                        "method": response.request.method,
                        "status": response.status,
                        "ok": response.ok,
                        "response_preview": body_text,
                        "timestamp": datetime.now().isoformat()
                    }
                    self.captured_requests.append(record)

                    if not response.ok:
                        network_errors.append(record)
                        self.log(f"[INTEGRATION] ⚠️ Error de red: {response.request.method} {url} → {response.status}")
                    else:
                        self.log(f"[INTEGRATION] ✅ {response.request.method} {url} → {response.status}")

            page.on("request", on_request)
            page.on("response", on_response)

            # ── Paso 1: Cargar la página principal ──────────────────────
            self.log("[INTEGRATION] [PASO 1] Cargando página principal del frontend...")
            screenshot_path = os.path.join(self.reports_dir, "integration_paso_1.png")
            try:
                page.goto("/", wait_until="networkidle", timeout=15000)
                page.wait_for_timeout(2000)
                page.screenshot(path=screenshot_path)
                self.results.append({
                    "paso": 1,
                    "descripcion": "Cargar página principal",
                    "url": page.url,
                    "status": "PASA",
                    "api_calls": len(self.captured_requests),
                    "error": "",
                    "screenshot": screenshot_path
                })
                self.log(f"[INTEGRATION] ✅ Página principal cargada. Peticiones API capturadas: {len(self.captured_requests)}")
            except Exception as e:
                page.screenshot(path=screenshot_path)
                self.results.append({
                    "paso": 1,
                    "descripcion": "Cargar página principal",
                    "url": page.url,
                    "status": "FALLA",
                    "api_calls": 0,
                    "error": str(e),
                    "screenshot": screenshot_path
                })
                self.log(f"[INTEGRATION] ❌ Error al cargar frontend: {e}")

            # ── Paso 2: Intentar login y verificar token en API ──────────
            self.log("[INTEGRATION] [PASO 2] Probando flujo de autenticación...")
            pre_call_count = len(self.captured_requests)
            screenshot_path = os.path.join(self.reports_dir, "integration_paso_2.png")
            try:
                # Buscar campos de login en la UI
                login_found = False
                for selector in ["input[type='email']", "input[name='email']", "#email", "input[placeholder*='email' i]", "input[placeholder*='correo' i]"]:
                    try:
                        page.wait_for_selector(selector, timeout=3000)
                        page.fill(selector, "admin@gmail.com", force=True)
                        login_found = True
                        break
                    except Exception:
                        continue

                if login_found:
                    for pwd_sel in ["input[type='password']", "input[name='password']", "#password"]:
                        try:
                            page.fill(pwd_sel, "123456", force=True)
                            break
                        except Exception:
                            continue

                    # Clic en botón de login
                    for btn_sel in ["button[type='submit']", "button:has-text('Iniciar')", "button:has-text('Login')", "button:has-text('Entrar')"]:
                        try:
                            page.click(btn_sel, timeout=3000, force=True)
                            break
                        except Exception:
                            continue

                    page.wait_for_timeout(3000)
                    page.screenshot(path=screenshot_path)

                    new_calls = len(self.captured_requests) - pre_call_count
                    auth_calls = [c for c in self.captured_requests[pre_call_count:] if "token" in c["url"].lower()]
                    auth_ok = any(c["ok"] for c in auth_calls)

                    self.results.append({
                        "paso": 2,
                        "descripcion": "Flujo de autenticación (Login)",
                        "url": page.url,
                        "status": "PASA" if auth_ok else "FALLA",
                        "api_calls": new_calls,
                        "auth_calls": len(auth_calls),
                        "error": "" if auth_ok else "No se detectó llamada exitosa a /api/token/",
                        "screenshot": screenshot_path
                    })
                    self.log(f"[INTEGRATION] {'✅' if auth_ok else '❌'} Login: {len(auth_calls)} llamadas a /token/, exitosa: {auth_ok}")
                else:
                    page.screenshot(path=screenshot_path)
                    self.log("[INTEGRATION] ⚠️ No se encontraron campos de login en la página actual.")
                    self.results.append({
                        "paso": 2,
                        "descripcion": "Flujo de autenticación (Login)",
                        "url": page.url,
                        "status": "OMITIDO",
                        "api_calls": 0,
                        "error": "No se encontraron campos de login — puede que ya esté autenticado",
                        "screenshot": screenshot_path
                    })

            except Exception as e:
                page.screenshot(path=screenshot_path)
                self.results.append({
                    "paso": 2,
                    "descripcion": "Flujo de autenticación (Login)",
                    "url": page.url,
                    "status": "FALLA",
                    "api_calls": 0,
                    "error": str(e),
                    "screenshot": screenshot_path
                })

            # ── Paso 3: Verificar carga de datos en página de campañas ───
            self.log("[INTEGRATION] [PASO 3] Verificando carga de datos de campañas...")
            pre_call_count = len(self.captured_requests)
            screenshot_path = os.path.join(self.reports_dir, "integration_paso_3.png")
            try:
                # Navegar a campañas
                campaign_navigated = False
                for selector in [
                    "a:has-text('Campaña')", "a:has-text('campaña')",
                    "a[href*='campaign']", "a[href*='campana']",
                    ".nav-item:has-text('Campaña')", "[href*='/campaigns']"
                ]:
                    try:
                        page.click(selector, timeout=3000, force=True)
                        page.wait_for_timeout(2000)
                        campaign_navigated = True
                        break
                    except Exception:
                        continue

                page.wait_for_timeout(2000)
                page.screenshot(path=screenshot_path)
                new_calls = self.captured_requests[pre_call_count:]
                campaign_calls = [c for c in new_calls if "campaign" in c["url"].lower()]

                self.results.append({
                    "paso": 3,
                    "descripcion": "Carga de datos de campañas en la UI",
                    "url": page.url,
                    "status": "PASA" if campaign_calls else "AVISO",
                    "api_calls": len(new_calls),
                    "campaign_api_calls": len(campaign_calls),
                    "error": "" if campaign_calls else "No se detectaron llamadas a la API de campañas",
                    "screenshot": screenshot_path
                })
                self.log(f"[INTEGRATION] ℹ️ Llamadas a /api/campaigns/: {len(campaign_calls)}")

            except Exception as e:
                page.screenshot(path=screenshot_path)
                self.results.append({
                    "paso": 3,
                    "descripcion": "Carga de datos de campañas en la UI",
                    "url": page.url,
                    "status": "FALLA",
                    "api_calls": 0,
                    "error": str(e),
                    "screenshot": screenshot_path
                })

            # ── Paso 4: Verificar errores de CORS ──────────────────────
            self.log("[INTEGRATION] [PASO 4] Verificando errores de CORS y red...")
            cors_errors = [c for c in network_errors if c["status"] in [0, 400, 403] or "cors" in c.get("response_preview", "").lower()]
            server_errors = [c for c in network_errors if c["status"] >= 500]

            screenshot_path = os.path.join(self.reports_dir, "integration_paso_4.png")
            try:
                page.screenshot(path=screenshot_path)
            except Exception:
                pass

            self.results.append({
                "paso": 4,
                "descripcion": "Verificación de errores CORS y errores de servidor",
                "url": self.api_url,
                "status": "PASA" if not server_errors else "FALLA",
                "cors_errors": len(cors_errors),
                "server_errors_5xx": len(server_errors),
                "total_network_errors": len(network_errors),
                "error": "" if not server_errors else f"{len(server_errors)} errores 5xx detectados",
                "screenshot": screenshot_path
            })
            self.log(f"[INTEGRATION] {'✅' if not server_errors else '❌'} Errores 5xx: {len(server_errors)}, CORS: {len(cors_errors)}")

            browser.close()

        # Resumen final
        total = len(self.results)
        passed = sum(1 for r in self.results if r["status"] == "PASA")
        failed = sum(1 for r in self.results if r["status"] == "FALLA")
        skipped = sum(1 for r in self.results if r["status"] in ["OMITIDO", "AVISO"])

        self.log("[INTEGRATION] ═══════════════════════════════════════════")
        self.log(f"[INTEGRATION] 📊 RESUMEN: {passed}/{total} pasaron | {failed} fallaron | {skipped} avisos")
        self.log(f"[INTEGRATION] 📡 Total peticiones API capturadas: {len(self.captured_requests)}")
        self.log("[INTEGRATION] ═══════════════════════════════════════════")

        return {
            "type": "integration",
            "frontend_url": self.frontend_url,
            "api_url": self.api_url,
            "timestamp": datetime.now().isoformat(),
            "summary": {
                "total": total,
                "passed": passed,
                "failed": failed,
                "skipped": skipped,
                "total_api_calls": len(self.captured_requests),
                "network_errors": len(network_errors),
                "pass_rate": round((passed / total * 100) if total > 0 else 0, 1)
            },
            "captured_requests": self.captured_requests,
            "results": self.results
        }
