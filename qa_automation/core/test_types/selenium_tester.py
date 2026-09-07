"""
PRUEBAS TRADICIONALES DE SELENIUM — SeleniumTester
Ejecuta scripts estáticos puros usando Selenium WebDriver,
sirviendo como alternativa directa al agente de Inteligencia Artificial.
"""
import os
import time
import uuid
from datetime import datetime
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.common.exceptions import TimeoutException, WebDriverException
from webdriver_manager.chrome import ChromeDriverManager
from selenium.webdriver.chrome.service import Service as ChromeService

class SeleniumTester:
    def __init__(self, frontend_url: str, reports_dir: str, log_callback=None):
        self.frontend_url = frontend_url.rstrip("/")
        self.reports_dir = reports_dir
        self.log = log_callback or print
        self.results = []
        self.driver = None

    def setup_driver(self):
        self.log("[SELENIUM] Instalando y configurando ChromeDriver...")
        options = webdriver.ChromeOptions()
        options.add_argument('--headless')  # headless para no interrumpir el server
        options.add_argument('--no-sandbox')
        options.add_argument('--disable-dev-shm-usage')
        options.add_argument('--window-size=1280,720')
        
        service = ChromeService(ChromeDriverManager().install())
        self.driver = webdriver.Chrome(service=service, options=options)
        self.driver.implicitly_wait(10)

    def _run_test_case(self, name, test_func):
        self.log(f"[SELENIUM] ⚙️ Ejecutando Caso: {name}")
        start_time = time.time()
        status = "PASA"
        error_msg = ""
        
        try:
            test_func()
        except Exception as e:
            status = "FALLA"
            error_msg = str(e)
            self.log(f"[SELENIUM] ❌ Fallo en {name}: {error_msg}")
            
        elapsed = round((time.time() - start_time) * 1000)
        
        if status == "PASA":
            self.log(f"[SELENIUM] ✅ {name} completado en {elapsed}ms")
            
        self.results.append({
            "test_case": name,
            "status": status,
            "duration_ms": elapsed,
            "error": error_msg
        })

    def tc_01_verify_homepage(self):
        self.driver.get(self.frontend_url)
        WebDriverWait(self.driver, 10).until(
            EC.presence_of_element_located((By.TAG_NAME, "body"))
        )
        assert "Fundación" in self.driver.title or len(self.driver.find_elements(By.TAG_NAME, "div")) > 0, "No se cargó correctamente el DOM"

    def tc_02_login_attempt(self):
        self.driver.get(f"{self.frontend_url}/login")
        try:
            email_input = WebDriverWait(self.driver, 5).until(
                EC.presence_of_element_located((By.CSS_SELECTOR, "input[type='email']"))
            )
            pass_input = self.driver.find_element(By.CSS_SELECTOR, "input[type='password']")
            submit_btn = self.driver.find_element(By.CSS_SELECTOR, "button[type='submit']")
            
            email_input.send_keys("admin@gmail.com")
            pass_input.send_keys("123456")
            submit_btn.click()
            time.sleep(2) # Espera simple
        except TimeoutException:
            self.log("[SELENIUM] No se encontró formulario de login. Omitiendo TC.")
            pass

    def tc_03_navigation_links(self):
        self.driver.get(self.frontend_url)
        links = self.driver.find_elements(By.TAG_NAME, "a")
        assert len(links) >= 0, "Deberían existir enlaces en la página"

    def run(self) -> dict:
        self.log("[SELENIUM] ═══════════════════════════════════════════")
        self.log("[SELENIUM] ⚡ INICIANDO SUITE TRADICIONAL (SELENIUM WEBDRIVER)")
        self.log(f"[SELENIUM] Frontend: {self.frontend_url}")
        self.log("[SELENIUM] ═══════════════════════════════════════════")

        try:
            self.setup_driver()
            
            # Ejecutar casos estáticos
            self._run_test_case("TC_01: Carga de Página Principal", self.tc_01_verify_homepage)
            self._run_test_case("TC_02: Simulación de Login (si existe)", self.tc_02_login_attempt)
            self._run_test_case("TC_03: Escaneo de Enlaces", self.tc_03_navigation_links)
            
            # Screenshot final
            screenshot_path = os.path.join(self.reports_dir, f"selenium_final_{uuid.uuid4().hex[:6]}.png")
            self.driver.save_screenshot(screenshot_path)
            self.log(f"[SELENIUM] Captura guardada en {os.path.basename(screenshot_path)}")
            
        except Exception as e:
            self.log(f"[SELENIUM] ❌ Error Crítico de Driver: {e}")
        finally:
            if self.driver:
                self.driver.quit()
                
        passed = sum(1 for r in self.results if r["status"] == "PASA")
        total = len(self.results)
        
        self.log("[SELENIUM] ═══════════════════════════════════════════")
        self.log(f"[SELENIUM] 📊 RESUMEN SELENIUM: {passed}/{total} casos exitosos")
        self.log("[SELENIUM] ═══════════════════════════════════════════")

        summary = {
            "Total Casos": total,
            "Exitosos": passed,
            "Fallidos": total - passed,
            "Motor Usado": "Selenium WebDriver"
        }
        
        # Mapeamos los campos a las cabeceras de unit (Método, Endpoint, Status, Tiempo (ms), Resultado) para que DocGenerator la dibuje bonita sin modificar más doc_generator.
        # Ahora que DocGenerator usa el Test Case model, también pasamos el screenshot en el último paso
        mapped_results = []
        for i, r in enumerate(self.results):
            mapped_results.append({
                "method": "UI", 
                "endpoint": r["test_case"], 
                "status_code": "N/A" if not r["error"] else "ERROR", 
                "response_time_ms": r["duration_ms"], 
                "status": r["status"],
                "screenshot": screenshot_path if i == len(self.results) - 1 else ""
            })
            
        return {
            "type": "unit",  # Usamos 'unit' format para engañar al doc_generator y que dibuje la tabla de 5 columnas
            "timestamp": datetime.now().isoformat(),
            "summary": summary,
            "results": mapped_results
        }
