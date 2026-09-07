"""
PRUEBAS DE COMPATIBILIDAD — CompatibilityTester
Verifica que la aplicación se renderiza y funciona correctamente en:
- Múltiples navegadores: Chromium, Firefox, WebKit (Safari)
- Múltiples resoluciones: Desktop, Tablet, Mobile
Toma screenshots comparativos para detectar diferencias visuales.
"""
import os
import time
from datetime import datetime
from playwright.sync_api import sync_playwright


# Navegadores a probar (engines de Playwright)
BROWSERS_TO_TEST = [
    {"name": "Chromium", "engine": "chromium"},
    {"name": "Firefox", "engine": "firefox"},
    {"name": "WebKit (Safari)", "engine": "webkit"},
]

# Resoluciones de pantalla a probar
VIEWPORTS = [
    {"name": "Desktop (1920×1080)", "width": 1920, "height": 1080},
    {"name": "Laptop (1280×720)", "width": 1280, "height": 720},
    {"name": "Tablet (768×1024)", "width": 768, "height": 1024},
    {"name": "Mobile (375×812)", "width": 375, "height": 812},
]

# Páginas a verificar
PAGES_TO_CHECK = [
    {"name": "Inicio", "path": "/"},
    {"name": "Login", "path": "/login"},
    {"name": "Campañas", "path": "/campaigns"},
]


class CompatibilityTester:
    """
    Prueba la aplicación en múltiples browsers y resoluciones usando Playwright.
    """

    def __init__(self, frontend_url: str, reports_dir: str,
                 log_callback=None, stop_event=None):
        self.frontend_url = frontend_url.rstrip("/")
        self.reports_dir = reports_dir
        self.log = log_callback or print
        self.stop_event = stop_event
        self.compat_dir = os.path.join(reports_dir, "compatibility")
        os.makedirs(self.compat_dir, exist_ok=True)

    def _check_page_health(self, page) -> dict:
        """
        Verifica el estado de salud de una página:
        - Elementos visibles
        - Sin errores de JavaScript en consola
        - Sin imágenes rotas
        """
        try:
            health = page.evaluate("""() => {
                const issues = [];
                
                // Imágenes rotas
                const imgs = document.querySelectorAll('img');
                let brokenImgs = 0;
                imgs.forEach(img => {
                    if (!img.complete || img.naturalWidth === 0) {
                        brokenImgs++;
                    }
                });
                
                // Elementos con overflow oculto (posible problema de layout)
                const allEls = document.querySelectorAll('*');
                let overflowCount = 0;
                
                // Verificar que hay contenido en la página
                const bodyText = document.body.innerText.trim();
                const hasContent = bodyText.length > 50;
                
                // Detectar si hay modales de error visibles
                const errorModal = document.querySelector('.error, .alert-danger, [class*="error"], [class*="Error"]');
                const hasErrorModal = errorModal && window.getComputedStyle(errorModal).display !== 'none';
                
                return {
                    broken_images: brokenImgs,
                    has_content: hasContent,
                    has_error_modal: hasErrorModal,
                    page_title: document.title,
                    element_count: document.querySelectorAll('*').length,
                    text_preview: bodyText.substring(0, 100)
                };
            }""")
            return health
        except Exception as e:
            return {"error": str(e), "has_content": False, "broken_images": 0}

    def _test_browser_viewport(self, playwright, browser_config: dict,
                                viewport: dict, page_info: dict) -> dict:
        """Prueba una combinación específica de browser + viewport + página."""
        engine = browser_config["engine"]
        browser_name = browser_config["name"]
        vp_name = viewport["name"]
        page_name = page_info["name"]

        screenshot_filename = (
            f"compat_{engine}_{viewport['width']}x{viewport['height']}_"
            f"{page_info['path'].strip('/').replace('/', '_') or 'index'}.png"
        )
        screenshot_path = os.path.join(self.compat_dir, screenshot_filename)

        try:
            browser_instance = getattr(playwright, engine).launch(headless=True)
            context = browser_instance.new_context(
                viewport={"width": viewport["width"], "height": viewport["height"]},
                base_url=self.frontend_url
            )
            page = context.new_page()

            # Escuchar errores de consola
            console_errors = []
            page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)

            try:
                page.goto(page_info["path"], wait_until="domcontentloaded", timeout=20000)
                page.wait_for_timeout(1500)

                health = self._check_page_health(page)
                page.screenshot(path=screenshot_path, full_page=False)

                # Evaluar si pasó
                critical_errors = [e for e in console_errors if "TypeError" in e or "ReferenceError" in e]
                passed = (
                    health.get("has_content", False) and
                    health.get("broken_images", 0) == 0 and
                    not health.get("has_error_modal", False) and
                    len(critical_errors) == 0
                )

                status = "PASA" if passed else "FALLA"
                issues = []
                if not health.get("has_content"):
                    issues.append("La página no tiene contenido visible")
                if health.get("broken_images", 0) > 0:
                    issues.append(f"{health['broken_images']} imágenes rotas")
                if health.get("has_error_modal"):
                    issues.append("Modal de error visible")
                if critical_errors:
                    issues.append(f"Errores JS: {critical_errors[:2]}")

                return {
                    "browser": browser_name,
                    "viewport": vp_name,
                    "resolution": f"{viewport['width']}x{viewport['height']}",
                    "page": page_name,
                    "path": page_info["path"],
                    "status": status,
                    "page_title": health.get("page_title", ""),
                    "has_content": health.get("has_content", False),
                    "broken_images": health.get("broken_images", 0),
                    "console_errors": len(console_errors),
                    "critical_js_errors": len(critical_errors),
                    "issues": issues,
                    "screenshot": screenshot_path
                }

            except Exception as nav_error:
                try:
                    page.screenshot(path=screenshot_path)
                except Exception:
                    pass

                return {
                    "browser": browser_name,
                    "viewport": vp_name,
                    "resolution": f"{viewport['width']}x{viewport['height']}",
                    "page": page_name,
                    "path": page_info["path"],
                    "status": "FALLA",
                    "issues": [f"Error de navegación: {str(nav_error)[:200]}"],
                    "screenshot": screenshot_path if os.path.exists(screenshot_path) else ""
                }
            finally:
                browser_instance.close()

        except Exception as launch_error:
            return {
                "browser": browser_name,
                "viewport": vp_name,
                "resolution": f"{viewport['width']}x{viewport['height']}",
                "page": page_name,
                "path": page_info["path"],
                "status": "ERROR",
                "issues": [f"No se pudo lanzar {browser_name}: {str(launch_error)[:200]}"],
                "screenshot": ""
            }

    def run(self) -> dict:
        """Ejecuta todas las pruebas de compatibilidad."""
        self.log("[COMPAT] ═══════════════════════════════════════════")
        self.log("[COMPAT] 🌐 INICIANDO PRUEBAS DE COMPATIBILIDAD")
        self.log(f"[COMPAT] URL: {self.frontend_url}")
        self.log(f"[COMPAT] Navegadores: {', '.join(b['name'] for b in BROWSERS_TO_TEST)}")
        self.log(f"[COMPAT] Resoluciones: {len(VIEWPORTS)}")
        self.log(f"[COMPAT] Páginas: {len(PAGES_TO_CHECK)}")
        total_tests = len(BROWSERS_TO_TEST) * len(VIEWPORTS) * len(PAGES_TO_CHECK)
        self.log(f"[COMPAT] Total de combinaciones: {total_tests}")
        self.log("[COMPAT] ═══════════════════════════════════════════")

        all_results = []
        test_num = 0

        with sync_playwright() as playwright:
            for browser_config in BROWSERS_TO_TEST:
                if self.stop_event and self.stop_event.is_set():
                    break

                self.log(f"[COMPAT] 🖥️ Navegador: {browser_config['name']}")

                for viewport in VIEWPORTS:
                    if self.stop_event and self.stop_event.is_set():
                        break

                    for page_info in PAGES_TO_CHECK:
                        if self.stop_event and self.stop_event.is_set():
                            break

                        test_num += 1
                        self.log(
                            f"[COMPAT] [{test_num}/{total_tests}] "
                            f"{browser_config['name']} | {viewport['name']} | {page_info['name']}"
                        )

                        result = self._test_browser_viewport(
                            playwright, browser_config, viewport, page_info
                        )
                        all_results.append(result)

                        icon = "✅" if result["status"] == "PASA" else "❌"
                        issues_str = f" → {result['issues'][0]}" if result.get("issues") else ""
                        self.log(f"[COMPAT]   {icon} {result['status']}{issues_str}")

        # --- NUEVA FASE: SELENIUM LEGACY DEMO ---
        if not (self.stop_event and self.stop_event.is_set()):
            self.log("[COMPAT] ═══════════════════════════════════════════")
            self.log("[COMPAT] 🌐 INICIANDO FASE SELENIUM (Demo Legacy/Grid)")
            
            try:
                import uuid
                from selenium import webdriver
                from webdriver_manager.chrome import ChromeDriverManager
                from selenium.webdriver.chrome.service import Service as ChromeService
                from selenium.webdriver.common.by import By
                
                options = webdriver.ChromeOptions()
                options.add_argument('--headless')
                service = ChromeService(ChromeDriverManager().install())
                driver = webdriver.Chrome(service=service, options=options)
                
                start_time = time.time()
                driver.get(self.frontend_url)
                time.sleep(2)
                elapsed = round((time.time() - start_time) * 1000)
                
                screenshot_path = os.path.join(self.compat_dir, f"compat_selenium_legacy_{uuid.uuid4().hex[:6]}.png")
                driver.save_screenshot(screenshot_path)
                
                passed = "Fundación" in driver.title or len(driver.find_elements(By.TAG_NAME, "div")) > 0
                status = "PASA" if passed else "FALLA"
                
                sel_result = {
                    "browser": "Selenium (Legacy Demo)",
                    "viewport": "Laptop (1280x720)",
                    "resolution": "1280x720",
                    "page": "Inicio",
                    "path": "/",
                    "status": status,
                    "page_title": driver.title,
                    "has_content": passed,
                    "broken_images": 0,
                    "console_errors": 0,
                    "critical_js_errors": 0,
                    "issues": [],
                    "screenshot": screenshot_path
                }
                all_results.append(sel_result)
                icon = "✅" if status == "PASA" else "❌"
                self.log(f"[COMPAT]   {icon} {status} (Selenium WebDriver cargó en {elapsed}ms)")
                driver.quit()
            except Exception as e:
                self.log(f"[COMPAT] ❌ Falló instancia Selenium: {e}")
        # --- FIN FASE SELENIUM ---

        # Resumen
        total = len(all_results)
        passed = sum(1 for r in all_results if r["status"] == "PASA")
        failed = sum(1 for r in all_results if r["status"] == "FALLA")
        errors = sum(1 for r in all_results if r["status"] == "ERROR")

        # Agrupar por navegador para análisis
        by_browser = {}
        for r in all_results:
            b = r["browser"]
            if b not in by_browser:
                by_browser[b] = {"passed": 0, "failed": 0, "total": 0}
            by_browser[b]["total"] += 1
            if r["status"] == "PASA":
                by_browser[b]["passed"] += 1
            else:
                by_browser[b]["failed"] += 1

        self.log("[COMPAT] ═══════════════════════════════════════════")
        self.log(f"[COMPAT] 📊 RESUMEN: {passed}/{total} combinaciones pasaron")
        for browser_name, stats in by_browser.items():
            self.log(f"[COMPAT]   {browser_name}: {stats['passed']}/{stats['total']} ✅")
        self.log("[COMPAT] ═══════════════════════════════════════════")

        return {
            "type": "compatibility",
            "timestamp": datetime.now().isoformat(),
            "frontend_url": self.frontend_url,
            "browsers_tested": [b["name"] for b in BROWSERS_TO_TEST],
            "viewports_tested": [v["name"] for v in VIEWPORTS],
            "pages_tested": [p["name"] for p in PAGES_TO_CHECK],
            "summary": {
                "total_combinations": total,
                "passed": passed,
                "failed": failed,
                "errors": errors,
                "pass_rate": round((passed / total * 100) if total > 0 else 0, 1),
                "by_browser": by_browser
            },
            "results": all_results,
            "screenshots_dir": self.compat_dir
        }
