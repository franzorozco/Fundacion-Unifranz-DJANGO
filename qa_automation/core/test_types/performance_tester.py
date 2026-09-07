"""
PRUEBAS DE RENDIMIENTO — PerformanceTester
Mide la velocidad de carga de páginas del frontend React usando las
Performance API del navegador, y prueba la API Django con carga concurrente.
"""
import os
import time
import json
import asyncio
import statistics
import aiohttp
from datetime import datetime
from playwright.sync_api import sync_playwright

from core.test_executor import launch_configured_browser


# Thresholds de rendimiento (en milisegundos)
THRESHOLDS = {
    "FCP": 1800,          # First Contentful Paint — debe ser < 1.8s
    "LCP": 2500,          # Largest Contentful Paint — debe ser < 2.5s
    "TTI": 3800,          # Time to Interactive — debe ser < 3.8s
    "DOMContentLoaded": 2000,  # DOM listo — debe ser < 2s
    "load": 4000,         # Carga completa — debe ser < 4s
    "api_avg_ms": 1000,   # Respuesta API promedio — debe ser < 1s
    "api_p95_ms": 2000,   # Percentil 95 de respuesta API
}

# Páginas del frontend a medir
PAGES_TO_TEST = [
    {"name": "Página Principal", "path": "/"},
    {"name": "Login", "path": "/login"},
    {"name": "Campañas", "path": "/campaigns"},
    {"name": "Dashboard", "path": "/dashboard"},
]

# Endpoints de API para prueba de carga
API_ENDPOINTS_LOAD = [
    {"url": "api/campaigns/", "concurrent_users": 5},
    {"url": "api/activities/", "concurrent_users": 5},
    {"url": "api/donations/all/", "concurrent_users": 3},
]


class PerformanceTester:
    """
    Mide métricas de rendimiento del frontend y el backend.
    """

    def __init__(self, frontend_url: str, api_url: str,
                 reports_dir: str, log_callback=None):
        self.frontend_url = frontend_url.rstrip("/")
        self.api_url = api_url.rstrip("/")
        self.reports_dir = reports_dir
        self.log = log_callback or print
        self.results = []

    def _measure_page_performance(self, page, path: str) -> dict:
        """Mide métricas de rendimiento de una página usando Performance API."""
        try:
            page.goto(path, wait_until="networkidle", timeout=30000)
            page.wait_for_timeout(2000)  # Esperar a que LCP se estabilice

            # Obtener métricas de Performance API del navegador
            metrics = page.evaluate("""() => {
                const timing = performance.timing;
                const nav = performance.getEntriesByType('navigation')[0];
                const paints = {};
                performance.getEntriesByType('paint').forEach(e => {
                    paints[e.name] = Math.round(e.startTime);
                });
                
                // LCP desde PerformanceObserver (si está disponible)
                let lcp = 0;
                const lcpEntries = performance.getEntriesByType('largest-contentful-paint');
                if (lcpEntries && lcpEntries.length > 0) {
                    lcp = Math.round(lcpEntries[lcpEntries.length - 1].startTime);
                }
                
                const domContentLoaded = nav ? 
                    Math.round(nav.domContentLoadedEventEnd - nav.startTime) :
                    Math.round(timing.domContentLoadedEventEnd - timing.navigationStart);
                    
                const loadTime = nav ?
                    Math.round(nav.loadEventEnd - nav.startTime) :
                    Math.round(timing.loadEventEnd - timing.navigationStart);
                
                return {
                    FCP: paints['first-contentful-paint'] || 0,
                    LCP: lcp || paints['first-contentful-paint'] || 0,
                    DOMContentLoaded: domContentLoaded,
                    load: loadTime,
                    resources: performance.getEntriesByType('resource').length
                };
            }""")
            return metrics
        except Exception as e:
            return {"error": str(e), "FCP": 0, "LCP": 0, "DOMContentLoaded": 0, "load": 0}

    def _evaluate_metric(self, name: str, value: float) -> dict:
        """Evalúa si una métrica cumple el threshold."""
        threshold = THRESHOLDS.get(name, 9999)
        passed = value <= threshold and value > 0
        return {
            "metric": name,
            "value_ms": value,
            "threshold_ms": threshold,
            "status": "PASA" if passed else ("FALLA" if value > 0 else "N/A"),
            "delta_ms": round(value - threshold)
        }

    def _test_frontend_performance(self) -> list:
        """Mide el rendimiento de las páginas del frontend."""
        results = []

        with sync_playwright() as p:
            browser = launch_configured_browser(p, self.log, headless=True, slow_mo=0)
            context = browser.new_context(
                viewport={"width": 1280, "height": 720},
                base_url=self.frontend_url
            )
            page = context.new_page()

            for page_info in PAGES_TO_TEST:
                if self.stop_flag:
                    break

                self.log(f"[PERF] 📐 Midiendo: {page_info['name']} ({page_info['path']})")

                try:
                    metrics = self._measure_page_performance(page, page_info["path"])

                    if "error" in metrics:
                        self.log(f"[PERF] ⚠️ Error midiendo {page_info['name']}: {metrics['error']}")
                        results.append({
                            "page": page_info["name"],
                            "path": page_info["path"],
                            "status": "ERROR",
                            "error": metrics["error"],
                            "metrics": []
                        })
                        continue

                    page_results = []
                    any_fail = False

                    for metric_name in ["FCP", "LCP", "DOMContentLoaded", "load"]:
                        value = metrics.get(metric_name, 0)
                        eval_result = self._evaluate_metric(metric_name, value)
                        page_results.append(eval_result)

                        icon = "✅" if eval_result["status"] == "PASA" else "❌"
                        self.log(
                            f"[PERF]   {icon} {metric_name}: {value}ms "
                            f"(umbral: {THRESHOLDS.get(metric_name, 'N/A')}ms)"
                        )
                        if eval_result["status"] == "FALLA":
                            any_fail = True

                    # Screenshot con métricas
                    screenshot_path = os.path.join(
                        self.reports_dir,
                        f"perf_{page_info['name'].replace(' ', '_')}.png"
                    )
                    try:
                        page.screenshot(path=screenshot_path)
                    except Exception:
                        screenshot_path = ""

                    results.append({
                        "page": page_info["name"],
                        "path": page_info["path"],
                        "status": "FALLA" if any_fail else "PASA",
                        "metrics": page_results,
                        "resources_count": metrics.get("resources", 0),
                        "screenshot": screenshot_path
                    })

                except Exception as e:
                    self.log(f"[PERF] ❌ Error en {page_info['name']}: {e}")
                    results.append({
                        "page": page_info["name"],
                        "path": page_info["path"],
                        "status": "ERROR",
                        "error": str(e),
                        "metrics": []
                    })

            browser.close()

        return results

    def _test_api_load(self) -> list:
        """Prueba la API con múltiples usuarios concurrentes."""
        results = []

        # Obtener token JWT primero
        import requests as req_lib
        token = None
        try:
            r = req_lib.post(
                f"{self.api_url}/api/token/",
                json={"email": "admin@gmail.com", "password": "123456"},
                timeout=10
            )
            if r.status_code == 200:
                token = r.json().get("access")
        except Exception:
            pass

        for ep_config in API_ENDPOINTS_LOAD:
            url = f"{self.api_url}/{ep_config['url']}"
            n_users = ep_config.get("concurrent_users", 5)
            self.log(f"[PERF] ⚡ Carga concurrente: {ep_config['url']} con {n_users} usuarios")

            times = []
            errors = 0

            try:
                # Usar requests en loop simple (sin asyncio para compatibilidad)
                import concurrent.futures
                import requests

                headers = {}
                if token:
                    headers["Authorization"] = f"Bearer {token}"

                def make_request(_):
                    start = time.time()
                    try:
                        r = requests.get(url, headers=headers, timeout=15)
                        elapsed = (time.time() - start) * 1000
                        return elapsed, r.status_code
                    except Exception:
                        return None, 0

                with concurrent.futures.ThreadPoolExecutor(max_workers=n_users) as executor:
                    futures = [executor.submit(make_request, i) for i in range(n_users)]
                    for future in concurrent.futures.as_completed(futures):
                        elapsed, status = future.result()
                        if elapsed is not None and status in [200, 201]:
                            times.append(elapsed)
                        else:
                            errors += 1

                if times:
                    avg_ms = round(statistics.mean(times))
                    p95_ms = round(sorted(times)[int(len(times) * 0.95)] if len(times) > 1 else times[0])
                    min_ms = round(min(times))
                    max_ms = round(max(times))

                    avg_status = "PASA" if avg_ms <= THRESHOLDS["api_avg_ms"] else "FALLA"
                    p95_status = "PASA" if p95_ms <= THRESHOLDS["api_p95_ms"] else "FALLA"

                    self.log(f"[PERF]   Promedio: {avg_ms}ms | P95: {p95_ms}ms | Errores: {errors}/{n_users}")

                    results.append({
                        "endpoint": ep_config["url"],
                        "concurrent_users": n_users,
                        "successful_requests": len(times),
                        "failed_requests": errors,
                        "avg_ms": avg_ms,
                        "p95_ms": p95_ms,
                        "min_ms": min_ms,
                        "max_ms": max_ms,
                        "avg_status": avg_status,
                        "p95_status": p95_status,
                        "overall_status": "PASA" if avg_status == "PASA" and p95_status == "PASA" else "FALLA"
                    })
                else:
                    results.append({
                        "endpoint": ep_config["url"],
                        "concurrent_users": n_users,
                        "successful_requests": 0,
                        "failed_requests": errors,
                        "avg_ms": 0,
                        "overall_status": "FALLA",
                        "error": "Todas las peticiones fallaron"
                    })

            except Exception as e:
                self.log(f"[PERF] ❌ Error en prueba de carga {ep_config['url']}: {e}")
                results.append({
                    "endpoint": ep_config["url"],
                    "overall_status": "ERROR",
                    "error": str(e)
                })

        return results

    def run(self) -> dict:
        """Ejecuta todas las pruebas de rendimiento."""
        self.stop_flag = False
        self.log("[PERF] ═══════════════════════════════════════════")
        self.log("[PERF] ⚡ INICIANDO PRUEBAS DE RENDIMIENTO")
        self.log(f"[PERF] Frontend: {self.frontend_url}")
        self.log(f"[PERF] API: {self.api_url}")
        self.log("[PERF] ═══════════════════════════════════════════")

        # 1. Rendimiento del frontend
        self.log("[PERF] [1/2] Midiendo rendimiento de páginas del frontend...")
        frontend_results = self._test_frontend_performance()

        # 2. Carga concurrente de la API
        self.log("[PERF] [2/2] Probando API con carga concurrente...")
        api_results = self._test_api_load()

        # Calcular resumen
        total_frontend = len(frontend_results)
        passed_frontend = sum(1 for r in frontend_results if r["status"] == "PASA")
        failed_frontend = sum(1 for r in frontend_results if r["status"] == "FALLA")

        total_api = len(api_results)
        passed_api = sum(1 for r in api_results if r.get("overall_status") == "PASA")
        failed_api = sum(1 for r in api_results if r.get("overall_status") != "PASA")

        self.log("[PERF] ═══════════════════════════════════════════")
        self.log(f"[PERF] 📊 Frontend: {passed_frontend}/{total_frontend} páginas en umbral")
        self.log(f"[PERF] 📊 API: {passed_api}/{total_api} endpoints en umbral")
        self.log("[PERF] ═══════════════════════════════════════════")

        return {
            "type": "performance",
            "timestamp": datetime.now().isoformat(),
            "frontend_url": self.frontend_url,
            "api_url": self.api_url,
            "thresholds": THRESHOLDS,
            "summary": {
                "frontend_pages_tested": total_frontend,
                "frontend_passed": passed_frontend,
                "frontend_failed": failed_frontend,
                "api_endpoints_tested": total_api,
                "api_passed": passed_api,
                "api_failed": failed_api,
            },
            "frontend_results": frontend_results,
            "api_load_results": api_results
        }
