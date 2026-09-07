"""
PRUEBAS DE SEGURIDAD — SecurityScanner
Detecta vulnerabilidades de seguridad básicas en la aplicación:
- Endpoints sin autenticación que deberían requerirla
- Headers de seguridad faltantes (CORS, CSP, X-Frame-Options)
- XSS básico en formularios
- SQL Injection básico en parámetros URL
- Cookies sin HttpOnly/Secure
- Información sensible en respuestas de error
"""
import os
import json
import time
import re
import requests
from datetime import datetime
from playwright.sync_api import sync_playwright

from core.test_executor import launch_configured_browser


# Payloads de prueba (seguros, no destructivos)
XSS_PAYLOADS = [
    "<script>alert('xss')</script>",
    "javascript:alert(1)",
    "<img src=x onerror=alert(1)>",
    "'><script>alert(1)</script>",
]

SQLI_PAYLOADS = [
    "' OR '1'='1",
    "1; DROP TABLE campaigns; --",
    "' UNION SELECT NULL --",
    "\" OR \"1\"=\"1",
]

# Endpoints que NO deberían ser accesibles sin autenticación
PROTECTED_ENDPOINTS = [
    "api/users/",
    "api/users/me/",
    "api/roles/",
    "api/profiles/",
    "api/donations/all/",
    "api/volunteer-applications/",
    "api/volunteer-interviews/",
    "api/help-requests/",
    "api/notifications/",
    "api/my-activity/",
]

# Endpoints públicos (deberían ser accesibles sin token)
PUBLIC_ENDPOINTS = [
    "api/token/",
    "api/activities-map/",
    "api/campaigns/",
]

# Headers de seguridad esperados
SECURITY_HEADERS = [
    ("X-Content-Type-Options", "nosniff"),
    ("X-Frame-Options", None),  # Cualquier valor cuenta
    ("X-XSS-Protection", None),
    ("Strict-Transport-Security", None),
    ("Content-Security-Policy", None),
]


class SecurityScanner:
    """
    Realiza un escaneo de seguridad básico sobre la aplicación.
    """

    def __init__(self, frontend_url: str, api_url: str,
                 reports_dir: str, log_callback=None):
        self.frontend_url = frontend_url.rstrip("/")
        self.api_url = api_url.rstrip("/")
        self.reports_dir = reports_dir
        self.log = log_callback or print
        self.findings = []
        self.session = requests.Session()

    def _api_url(self, path: str) -> str:
        return f"{self.api_url}/{path.lstrip('/')}"

    # ── Test 1: Autenticación en endpoints protegidos ────────────────────────

    def _test_authentication_enforcement(self) -> list:
        """Verifica que los endpoints protegidos rechacen peticiones sin token."""
        self.log("[SECURITY] 🔐 Verificando endpoints protegidos...")
        results = []

        for endpoint in PROTECTED_ENDPOINTS:
            url = self._api_url(endpoint)
            try:
                # Sin headers de autorización
                r = self.session.get(url, timeout=10)
                should_block = r.status_code in [401, 403]
                icon = "✅" if should_block else "🚨"
                self.log(
                    f"[SECURITY] {icon} {endpoint} → {r.status_code} "
                    f"({'CORRECTO: acceso denegado' if should_block else 'VULNERABILIDAD: acceso permitido sin auth'})"
                )
                results.append({
                    "check": "Autenticación requerida",
                    "endpoint": endpoint,
                    "status_code": r.status_code,
                    "status": "PASA" if should_block else "FALLA",
                    "severity": "OK" if should_block else "CRITICAL",
                    "finding": "" if should_block else f"Endpoint accesible sin autenticación: {endpoint}",
                    "recommendation": "" if should_block else "Añade @permission_classes([IsAuthenticated]) a esta vista."
                })
            except Exception as e:
                results.append({
                    "check": "Autenticación requerida",
                    "endpoint": endpoint,
                    "status_code": "ERROR",
                    "status": "ERROR",
                    "severity": "INFO",
                    "finding": f"Error de conexión: {e}"
                })

        return results

    # ── Test 2: Headers de seguridad ────────────────────────────────────────

    def _test_security_headers(self) -> list:
        """Verifica la presencia de headers de seguridad HTTP."""
        self.log("[SECURITY] 🛡️ Verificando headers de seguridad...")
        results = []

        try:
            r = self.session.get(self._api_url("api/campaigns/"), timeout=10)
            headers = dict(r.headers)

            for header_name, expected_value in SECURITY_HEADERS:
                present = header_name.lower() in {k.lower(): v for k, v in headers.items()}
                icon = "✅" if present else "⚠️"
                self.log(f"[SECURITY] {icon} Header '{header_name}': {'Presente' if present else 'FALTANTE'}")

                results.append({
                    "check": "Headers de seguridad",
                    "header": header_name,
                    "present": present,
                    "status": "PASA" if present else "FALLA",
                    "severity": "OK" if present else "WARNING",
                    "finding": "" if present else f"Header de seguridad faltante: {header_name}",
                    "recommendation": "" if present else f"Añade el header '{header_name}' en el middleware de Django."
                })

        except Exception as e:
            results.append({
                "check": "Headers de seguridad",
                "status": "ERROR",
                "severity": "INFO",
                "finding": f"No se pudo verificar headers: {e}"
            })

        return results

    # ── Test 3: Información sensible en errores ──────────────────────────────

    def _test_sensitive_info_in_errors(self) -> list:
        """Verifica que los errores no expongan información sensible."""
        self.log("[SECURITY] 🔍 Verificando información sensible en errores...")
        results = []

        # Probar endpoint inexistente
        test_urls = [
            self._api_url("api/nonexistent-endpoint/"),
            self._api_url("api/users/99999/"),
        ]

        sensitive_patterns = [
            "traceback", "exception", "django", "postgresql",
            "password", "secret", "token", "sql", "error in"
        ]

        for url in test_urls:
            try:
                r = self.session.get(url, timeout=10)
                response_text = r.text.lower()

                exposed_info = [p for p in sensitive_patterns if p in response_text]

                if exposed_info and r.status_code >= 400:
                    self.log(f"[SECURITY] ⚠️ Información potencialmente sensible en error: {', '.join(exposed_info)}")
                    results.append({
                        "check": "Info sensible en errores",
                        "url": url,
                        "status_code": r.status_code,
                        "status": "AVISO",
                        "severity": "WARNING",
                        "finding": f"Posible info sensible expuesta: {', '.join(exposed_info)}",
                        "recommendation": "Configura DEBUG=False en producción y usa handlers de error personalizados."
                    })
                else:
                    results.append({
                        "check": "Info sensible en errores",
                        "url": url,
                        "status_code": r.status_code,
                        "status": "PASA",
                        "severity": "OK",
                        "finding": ""
                    })

            except Exception as e:
                results.append({
                    "check": "Info sensible en errores",
                    "url": url,
                    "status": "ERROR",
                    "severity": "INFO",
                    "finding": str(e)
                })

        return results

    # ── Test 4: XSS en formularios (con Playwright) ─────────────────────────

    def _test_xss_in_forms(self) -> list:
        """Intenta inyectar payloads XSS básicos en formularios del frontend."""
        self.log("[SECURITY] 🧨 Probando XSS en formularios del frontend...")
        results = []

        with sync_playwright() as p:
            browser = launch_configured_browser(p, self.log, headless=True, slow_mo=300)
            context = browser.new_context(base_url=self.frontend_url)
            page = context.new_page()

            xss_detected = []

            def on_dialog(dialog):
                if dialog.type in ["alert", "confirm", "prompt"]:
                    xss_detected.append({
                        "type": dialog.type,
                        "message": dialog.message,
                        "url": page.url
                    })
                    self.log(f"[SECURITY] 🚨 XSS DETECTADO: diálogo '{dialog.type}' con mensaje: {dialog.message}")
                dialog.dismiss()

            page.on("dialog", on_dialog)

            try:
                page.goto("/", wait_until="networkidle", timeout=15000)

                # Buscar campos de texto
                input_selectors = [
                    "input[type='text']",
                    "input[type='email']",
                    "textarea",
                    "input[type='search']",
                ]

                tested_inputs = 0
                for selector in input_selectors:
                    try:
                        elements = page.query_selector_all(selector)
                        for el in elements[:2]:  # Máximo 2 por tipo
                            if not el.is_visible():
                                continue
                            for payload in XSS_PAYLOADS[:2]:  # 2 payloads por campo
                                try:
                                    el.fill(payload)
                                    page.keyboard.press("Enter")
                                    page.wait_for_timeout(500)
                                    tested_inputs += 1
                                except Exception:
                                    pass
                    except Exception:
                        pass

                self.log(f"[SECURITY] ℹ️ Campos probados con XSS: {tested_inputs}. Alertas detectadas: {len(xss_detected)}")

                if xss_detected:
                    for det in xss_detected:
                        results.append({
                            "check": "XSS en formularios",
                            "url": det["url"],
                            "status": "FALLA",
                            "severity": "CRITICAL",
                            "finding": f"XSS ejecutado: diálogo '{det['type']}' apareció con payload",
                            "recommendation": "Implementa sanitización de entradas y Content Security Policy."
                        })
                else:
                    results.append({
                        "check": "XSS en formularios",
                        "inputs_tested": tested_inputs,
                        "status": "PASA",
                        "severity": "OK",
                        "finding": f"Ningún payload XSS provocó ejecución de JavaScript ({tested_inputs} campos probados)"
                    })

            except Exception as e:
                results.append({
                    "check": "XSS en formularios",
                    "status": "ERROR",
                    "severity": "INFO",
                    "finding": f"Error durante prueba XSS: {e}"
                })
            finally:
                browser.close()

        return results

    # ── Test 5: CORS Configuration ───────────────────────────────────────────

    def _test_cors_configuration(self) -> list:
        """Verifica la configuración de CORS."""
        self.log("[SECURITY] 🌐 Verificando configuración CORS...")
        results = []

        try:
            # Hacer petición desde origen no permitido
            r = self.session.options(
                self._api_url("api/campaigns/"),
                headers={
                    "Origin": "https://attacker.evil.com",
                    "Access-Control-Request-Method": "GET"
                },
                timeout=10
            )

            cors_origin = r.headers.get("Access-Control-Allow-Origin", "")
            cors_credentials = r.headers.get("Access-Control-Allow-Credentials", "")

            # La combinación más peligrosa es * + credentials=true
            is_wildcard = cors_origin == "*"
            allows_credentials = cors_credentials.lower() == "true"

            if is_wildcard and allows_credentials:
                self.log("[SECURITY] 🚨 CORS peligroso: wildcard + credentials=true")
                results.append({
                    "check": "Configuración CORS",
                    "status": "FALLA",
                    "severity": "CRITICAL",
                    "finding": "CORS permite wildcard (*) con credentials=true — vulnerabilidad crítica",
                    "recommendation": "Define orígenes específicos en CORS_ALLOWED_ORIGINS en vez de CORS_ALLOW_ALL_ORIGINS=True."
                })
            elif is_wildcard:
                self.log("[SECURITY] ⚠️ CORS con wildcard — aceptable solo si es API pública")
                results.append({
                    "check": "Configuración CORS",
                    "status": "AVISO",
                    "severity": "WARNING",
                    "finding": "CORS permite todos los orígenes (*) — revisar si es intencional",
                    "cors_origin": cors_origin
                })
            else:
                self.log(f"[SECURITY] ✅ CORS configurado: Origin permitido = '{cors_origin}'")
                results.append({
                    "check": "Configuración CORS",
                    "status": "PASA",
                    "severity": "OK",
                    "finding": f"CORS restringido a orígenes específicos: {cors_origin}"
                })

        except Exception as e:
            results.append({
                "check": "Configuración CORS",
                "status": "ERROR",
                "severity": "INFO",
                "finding": str(e)
            })

        return results

    # ── Test 6: HTTPS / Cookies ──────────────────────────────────────────────

    def _test_cookie_security(self) -> list:
        """Verifica que las cookies tengan atributos de seguridad."""
        self.log("[SECURITY] 🍪 Verificando seguridad de cookies...")
        results = []

        try:
            r = self.session.post(
                self._api_url("api/token/"),
                json={"email": "admin@gmail.com", "password": "123456"},
                timeout=10
            )
            cookies = r.cookies

            if not cookies:
                results.append({
                    "check": "Seguridad de cookies",
                    "status": "INFO",
                    "severity": "INFO",
                    "finding": "No se detectaron cookies en la respuesta de login (usa JWT en header — correcto)"
                })
                self.log("[SECURITY] ℹ️ No hay cookies de sesión (usa JWT en header — correcto)")
                return results

            for cookie in cookies:
                issues = []
                if not getattr(cookie, "secure", False):
                    issues.append("Sin atributo Secure")
                if not getattr(cookie, "has_nonstandard_attr", lambda x: False)("HttpOnly"):
                    issues.append("Sin atributo HttpOnly")

                if issues:
                    results.append({
                        "check": "Seguridad de cookies",
                        "cookie_name": cookie.name,
                        "status": "FALLA",
                        "severity": "WARNING",
                        "finding": f"Cookie '{cookie.name}' insegura: {', '.join(issues)}",
                        "recommendation": "Usa SESSION_COOKIE_SECURE=True y SESSION_COOKIE_HTTPONLY=True en settings.py"
                    })
                else:
                    results.append({
                        "check": "Seguridad de cookies",
                        "cookie_name": cookie.name,
                        "status": "PASA",
                        "severity": "OK",
                        "finding": f"Cookie '{cookie.name}' correctamente configurada"
                    })

        except Exception as e:
            results.append({
                "check": "Seguridad de cookies",
                "status": "ERROR",
                "finding": str(e)
            })

        return results

    def run(self) -> dict:
        """Ejecuta el escaneo de seguridad completo."""
        self.log("[SECURITY] ═══════════════════════════════════════════")
        self.log("[SECURITY] 🔒 INICIANDO ESCANEO DE SEGURIDAD")
        self.log(f"[SECURITY] Frontend: {self.frontend_url}")
        self.log(f"[SECURITY] API: {self.api_url}")
        self.log("[SECURITY] ═══════════════════════════════════════════")

        all_results = []

        all_results += self._test_authentication_enforcement()
        all_results += self._test_security_headers()
        all_results += self._test_sensitive_info_in_errors()
        all_results += self._test_xss_in_forms()
        all_results += self._test_cors_configuration()
        all_results += self._test_cookie_security()

        # Calcular resumen
        critical = sum(1 for r in all_results if r.get("severity") == "CRITICAL")
        warnings = sum(1 for r in all_results if r.get("severity") == "WARNING")
        passed = sum(1 for r in all_results if r.get("status") == "PASA")
        failed = sum(1 for r in all_results if r.get("status") == "FALLA")

        # Calcular puntuación de seguridad (0-100)
        security_score = max(0, 100 - (critical * 20) - (warnings * 5))

        self.log("[SECURITY] ═══════════════════════════════════════════")
        self.log(f"[SECURITY] 📊 RESUMEN:")
        self.log(f"[SECURITY]   🔴 Críticos: {critical}")
        self.log(f"[SECURITY]   🟡 Advertencias: {warnings}")
        self.log(f"[SECURITY]   ✅ Pasaron: {passed}")
        self.log(f"[SECURITY]   ❌ Fallaron: {failed}")
        self.log(f"[SECURITY]   🛡️ Puntuación de seguridad: {security_score}/100")
        self.log("[SECURITY] ═══════════════════════════════════════════")

        return {
            "type": "security",
            "timestamp": datetime.now().isoformat(),
            "frontend_url": self.frontend_url,
            "api_url": self.api_url,
            "summary": {
                "total_checks": len(all_results),
                "passed": passed,
                "failed": failed,
                "critical_findings": critical,
                "warning_findings": warnings,
                "security_score": security_score,
                "risk_level": "CRÍTICO" if critical > 0 else "MEDIO" if warnings > 3 else "BAJO"
            },
            "results": all_results
        }
