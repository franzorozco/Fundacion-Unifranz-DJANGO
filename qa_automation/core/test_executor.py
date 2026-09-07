import os
import time
from playwright.sync_api import sync_playwright
from core.ai_engine import QAAgent

def find_brave_path():
    import platform
    system = platform.system()
    if system == "Windows":
        paths = [
            r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",
            r"C:\Program Files (x86)\BraveSoftware\Brave-Browser\Application\brave.exe",
        ]
        local_app_data = os.environ.get("LOCALAPPDATA")
        if local_app_data:
            paths.append(os.path.join(local_app_data, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"))
        for path in paths:
            if os.path.exists(path):
                return path
    elif system == "Darwin":  # macOS
        paths = [
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
            os.path.expanduser("~/Applications/Brave Browser.app/Contents/MacOS/Brave Browser")
        ]
        for path in paths:
            if os.path.exists(path):
                return path
    elif system == "Linux":
        paths = [
            "/usr/bin/brave-browser",
            "/usr/bin/brave",
            "/usr/local/bin/brave-browser"
        ]
        for path in paths:
            if os.path.exists(path):
                return path
    return None

def find_windows_default_browser():
    try:
        import winreg
        reg_path = r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice"
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, reg_path) as key:
            prog_id, _ = winreg.QueryValueEx(key, "ProgId")
            return prog_id
    except Exception:
        return None

def launch_configured_browser(p, log_func, headless=False, slow_mo=700):
    browser_type = os.getenv("BROWSER_TYPE", "brave").lower()
    browser_path = os.getenv("BROWSER_PATH")
    
    # Si hay una ruta específica al ejecutable en el .env, usarla
    if browser_path and os.path.exists(browser_path):
        log_func(f"[INFO] Lanzando navegador desde ruta específica: {browser_path}")
        return p.chromium.launch(executable_path=browser_path, headless=headless, slow_mo=slow_mo)
    
    # Lanzar Brave
    def launch_brave():
        brave_path = find_brave_path()
        if brave_path:
            log_func(f"[INFO] Lanzando Brave Browser desde: {brave_path}")
            return p.chromium.launch(executable_path=brave_path, headless=headless, slow_mo=slow_mo)
        return None

    if browser_type == "default":
        import platform
        if platform.system() == "Windows":
            prog_id = find_windows_default_browser()
            if prog_id:
                log_func(f"[INFO] Navegador predeterminado detectado (ProgId): {prog_id}")
                prog_id_lower = prog_id.lower()
                if "brave" in prog_id_lower:
                    b = launch_brave()
                    if b: return b
                elif "chrome" in prog_id_lower:
                    log_func("[INFO] Lanzando Chrome por canal 'chrome'")
                    return p.chromium.launch(channel="chrome", headless=headless, slow_mo=slow_mo)
                elif "edge" in prog_id_lower or "msedge" in prog_id_lower:
                    log_func("[INFO] Lanzando Edge por canal 'msedge'")
                    return p.chromium.launch(channel="msedge", headless=headless, slow_mo=slow_mo)
                elif "firefox" in prog_id_lower:
                    log_func("[INFO] Lanzando Firefox")
                    return p.firefox.launch(headless=headless, slow_mo=slow_mo)
        
        # Si no se pudo determinar o no es de tipo conocido, buscar Brave como alta prioridad, luego Chrome, Edge, etc.
        log_func("[INFO] No se pudo determinar el navegador predeterminado de forma precisa. Buscando Brave...")
        b = launch_brave()
        if b: return b
        
        log_func("[INFO] Brave no encontrado. Intentando canal 'chrome'...")
        try:
            return p.chromium.launch(channel="chrome", headless=headless, slow_mo=slow_mo)
        except Exception:
            pass
            
        log_func("[INFO] Chrome no encontrado. Intentando canal 'msedge'...")
        try:
            return p.chromium.launch(channel="msedge", headless=headless, slow_mo=slow_mo)
        except Exception:
            pass

    elif browser_type == "brave":
        b = launch_brave()
        if b: return b
        log_func("[WARNING] Brave Browser no fue encontrado en las rutas típicas. Intentando canal 'chrome'...")
        try:
            return p.chromium.launch(channel="chrome", headless=headless, slow_mo=slow_mo)
        except Exception:
            pass

    elif browser_type == "chrome":
        log_func("[INFO] Lanzando canal 'chrome'")
        return p.chromium.launch(channel="chrome", headless=headless, slow_mo=slow_mo)
        
    elif browser_type == "msedge":
        log_func("[INFO] Lanzando canal 'msedge'")
        return p.chromium.launch(channel="msedge", headless=headless, slow_mo=slow_mo)
        
    elif browser_type == "chromium":
        log_func("[INFO] Lanzando Chromium (predeterminado de Playwright)")
        return p.chromium.launch(headless=headless, slow_mo=slow_mo)

    # Fallback global si todo falla
    log_func("[INFO] Lanzando Chromium por defecto (Playwright)")
    return p.chromium.launch(headless=headless, slow_mo=slow_mo)

def execute_autonomous_test(main_objective, reports_dir, log_callback=None, stop_event=None, pause_control=None, engine="playwright"):
    """
    Ejecuta un bucle ReAct donde el Agente GPT-4o decide autónomamente cómo lograr el objetivo
    analizando el DOM iterativamente y recordando sus acciones previas.
    """
    if engine == "selenium":
        return execute_autonomous_test_selenium(main_objective, reports_dir, log_callback, stop_event, pause_control)
        
    def log(msg):
        if log_callback:
            log_callback(msg)
        else:
            print(msg)

    results = []
    
    log("[INFO] Iniciando Playwright y preparando Cerebro de IA...")
    
    try:
        agent = QAAgent(main_objective)
    except ValueError as ve:
        log(f"[ERROR] CRÍTICO: {ve}")
        return results

    with sync_playwright() as p:
        base_url = os.getenv("TARGET_URL", "http://localhost:3000")
        browser = launch_configured_browser(p, log, headless=False, slow_mo=700)
        context = browser.new_context(viewport={"width": 1280, "height": 720}, base_url=base_url)
        page = context.new_page()
        
        log(f"[INFO] OBJETIVO MAESTRO ASIGNADO: \"{main_objective}\"")
        log("[INFO] Navegando a la página principal de inicio...")
        
        try:
            page.goto("/", wait_until='networkidle')
        except Exception as e:
            log(f"[ERROR] Error inicial de navegación: {e}")
            browser.close()
            return results
            
        step_num = 1
        max_steps = 50
        last_action_result = "Acabas de iniciar. Estás en la página de inicio. Analiza qué hacer ahora."
        
        while step_num <= max_steps:
            if stop_event and stop_event.is_set():
                log("[STOP] EJECUCIÓN DETENIDA POR EL USUARIO.")
                break
                
            # Control de Pausa y Paso a Paso (Humano-en-el-Bucle)
            if pause_control and (pause_control.get("is_paused") or pause_control.get("step_by_step")):
                log("[PAUSED] ⏸️ EJECUCIÓN PAUSADA. El navegador está libre para interacción manual.")
                if pause_control.get("step_by_step"):
                    # Si estaba en modo Paso a Paso, activamos la pausa para la próxima iteración
                    pause_control["is_paused"] = True
                    pause_control["step_by_step"] = False
                
                while pause_control.get("is_paused") and not (stop_event and stop_event.is_set()):
                    time.sleep(0.2)
                
                if stop_event and stop_event.is_set():
                    log("[STOP] Ejecución detenida durante la pausa.")
                    break
                log("[INFO] ▶️ Ejecución reanudada...")
                
            log(f"[STEP] Paso Autónomo {step_num} / {max_steps}")
            
            status = "Exitoso"
            error_msg = ""
            action_taken = ""
            action = "none"
            selector = ""
            native_selector = ""
            value = ""
            
            try:
                log("[SCAN] Escaneando la interfaz visual...")
                extracted_data = page.evaluate(r"""() => {
                    const elements = [];
                    let idCounter = 1;
                    document.querySelectorAll('a, button, input, select, textarea, [role="button"], .menu-item, [onclick]').forEach(el => {
                        const style = window.getComputedStyle(el);
                        if (style.display === 'none' || style.visibility === 'hidden' || el.offsetWidth === 0) return;
                        
                        const qid = "qa-el-" + idCounter++;
                        el.setAttribute("data-qa-id", qid);
                        
                        let text = el.innerText || el.value || el.placeholder || el.name || '';
                        let type = el.type || el.tagName.toLowerCase();
                        
                        let options = [];
                        if (el.tagName.toLowerCase() === 'select') {
                            Array.from(el.options).forEach(opt => {
                                options.push(opt.value + " (" + opt.text + ")");
                            });
                        }
                        
                        let nativeSel = "";
                        if (el.id) {
                            nativeSel = "#" + el.id;
                        } else if (el.name && ['input', 'textarea', 'select'].includes(el.tagName.toLowerCase())) {
                            nativeSel = el.tagName.toLowerCase() + '[name="' + el.name + '"]';
                        } else {
                            // build unique path
                            const path = [];
                            let curr = el;
                            while (curr && curr.nodeType === 1) {
                                let sel = curr.nodeName.toLowerCase();
                                if (curr.id) {
                                    sel += "#" + curr.id;
                                    path.unshift(sel);
                                    break;
                                } else {
                                    let sib = curr;
                                    let nth = 1;
                                    while (sib = sib.previousElementSibling) {
                                        if (sib.nodeName.toLowerCase() === curr.nodeName.toLowerCase()) {
                                            nth++;
                                        }
                                    }
                                    if (nth > 1) {
                                        sel += ":nth-of-type(" + nth + ")";
                                    }
                                }
                                path.unshift(sel);
                                curr = curr.parentNode;
                            }
                            nativeSel = path.join(" > ");
                        }

                        let elData = {
                            tag: el.tagName.toLowerCase(),
                            type: type,
                            text: text.trim().substring(0, 100),
                            selector: `[data-qa-id="${qid}"]`,
                            native_selector: nativeSel
                        };
                        
                        if (options.length > 0) {
                            elData.options = options;
                        }
                        
                        elements.push(elData);
                    });
                    
                    // Extraer texto limpio de la página para darle visión a la IA de errores y éxitos
                    let page_text = document.body.innerText.replace(/\s+/g, ' ').trim();
                    // Limitar a los primeros 2000 caracteres para no sobrecargar
                    page_text = page_text.substring(0, 2000);
                    
                    return { elements: elements, text: page_text };
                }""")
                
                elements = extracted_data['elements'][:200]
                page_text = extracted_data['text']
                
                log("[THINK] Razonando siguiente jugada...")
                ai_decision = agent.get_next_action(elements, page_text, last_action_result, log_callback=log)
                
                if not ai_decision:
                    raise Exception("Fallo crítico de comunicación con la IA.")
                
                action = ai_decision.get('action', 'fail')
                selector = ai_decision.get('selector', '')
                value = ai_decision.get('value', '')
                reasoning = ai_decision.get('reasoning', '')
                
                # Encontrar el elemento coincidente para extraer su native_selector
                # Se normalizan las comillas y espacios para evitar discrepancias entre '[data-qa-id="..."]' y "[data-qa-id='...']"
                def normalize_sel(s):
                    if not s:
                        return ""
                    return s.replace("'", '"').replace(" ", "")

                matching_el = next((e for e in elements if normalize_sel(e.get("selector")) == normalize_sel(selector)), None)
                native_selector = matching_el.get("native_selector", selector) if matching_el else selector
                
                log(f"[REASON] {reasoning}")
                
                if action == 'done':
                    log("[SUCCESS] ¡EL AGENTE DECLARA MISIÓN CUMPLIDA!")
                    action_taken = f"El Agente completó su objetivo: {reasoning}"
                    
                    time.sleep(1)
                    screenshot_path = os.path.join(reports_dir, f"evidencia_FINAL_exito.png")
                    page.screenshot(path=screenshot_path)
                    
                    results.append({
                        "step": step_num,
                        "url": page.url,
                        "description": "Validación final de Éxito",
                        "status": "Exitoso",
                        "error": "",
                        "screenshot": screenshot_path,
                        "expected": action_taken
                    })
                    break
                    
                log(f"[ACTION] [{action.upper()}] en '{selector}' (Valor: '{value}')")
                action_taken = f"[{action.upper()}] en {selector} con valor '{value}' -> Razón: {reasoning}"
                
                if action == 'click':
                    page.wait_for_selector(selector, timeout=5000)
                    page.click(selector, timeout=5000, force=True)
                    page.wait_for_timeout(2000)
                    last_action_result = f"Hiciste clic exitosamente en {selector}. La pantalla actual se actualizó."
                    
                elif action == 'input':
                    page.wait_for_selector(selector, timeout=5000)
                    page.fill(selector, value, timeout=5000, force=True)
                    page.wait_for_timeout(500)
                    last_action_result = f"Ingresaste correctamente el texto '{value}' en {selector}."
                    
                elif action == 'select':
                    page.wait_for_selector(selector, timeout=5000)
                    page.select_option(selector, value, timeout=5000, force=True)
                    page.wait_for_timeout(500)
                    last_action_result = f"Seleccionaste correctamente la opción '{value}' en el dropdown {selector}."
                    
                elif action == 'fail':
                    log("[FAIL] EL AGENTE NO PUDO ENCONTRAR SOLUCIÓN.")
                    raise Exception(f"El Agente se rindió autónomamente. Razón: {reasoning}")
                else:
                    raise Exception(f"Acción desconocida solicitada por el agente: {action}")
                
            except Exception as e:
                status = "Fallido"
                error_msg = str(e)
                log(f"[ERROR] Falló la ejecución: {error_msg}")
                last_action_result = f"ERROR AL INTENTAR TU ACCIÓN ANTERIOR: {error_msg}. Por favor intenta otra estrategia o selector."
                
            time.sleep(1)
            screenshot_path = os.path.join(reports_dir, f"evidencia_paso_{step_num}.png")
            try:
                page.screenshot(path=screenshot_path)
            except:
                pass
                
            results.append({
                "step": step_num,
                "url": page.url,
                "description": f"Paso Razonado {step_num}",
                "status": status,
                "error": error_msg,
                "screenshot": screenshot_path,
                "expected": action_taken,
                "raw_action": action,
                "raw_selector": selector,
                "raw_native_selector": native_selector if native_selector else selector,
                "raw_value": value
            })
            
            step_num += 1
            
            if step_num > max_steps:
                log("[STOP] Se detuvo el Agente por seguridad (Alcanzó el límite de pasos).")
                
        browser.close()
        
    return results

def execute_autonomous_test_selenium(main_objective, reports_dir, log_callback=None, stop_event=None, pause_control=None):
    def log(msg):
        if log_callback: log_callback(msg)
        else: print(msg)
        
    results = []
    log("[INFO] Iniciando Selenium WebDriver y preparando Cerebro de IA...")
    
    try:
        from core.ai_engine import QAAgent
        agent = QAAgent(main_objective)
    except ValueError as ve:
        log(f"[ERROR] CRÍTICO: {ve}")
        return results

    from selenium import webdriver
    from webdriver_manager.chrome import ChromeDriverManager
    from selenium.webdriver.chrome.service import Service as ChromeService
    from selenium.webdriver.common.by import By
    import time
    import os
    
    options = webdriver.ChromeOptions()
    options.add_argument('--window-size=1280,720')
    service = ChromeService(ChromeDriverManager().install())
    driver = webdriver.Chrome(service=service, options=options)
    driver.implicitly_wait(2)
    
    base_url = os.getenv("TARGET_URL", "http://localhost:3000")
    log(f"[INFO] OBJETIVO MAESTRO ASIGNADO: \"{main_objective}\"")
    log("[INFO] Navegando a la página principal de inicio usando Selenium...")
    
    try:
        driver.get(base_url)
        time.sleep(2)
    except Exception as e:
        log(f"[ERROR] Error inicial de navegación: {e}")
        driver.quit()
        return results
        
    step_num = 1
    max_steps = 50
    last_action_result = "Acabas de iniciar. Estás en la página de inicio. Analiza qué hacer ahora."
    
    while step_num <= max_steps:
        if stop_event and stop_event.is_set():
            log("[STOP] EJECUCIÓN DETENIDA POR EL USUARIO.")
            break
            
        log(f"[STEP] Paso Autónomo {step_num} / {max_steps} [Motor: SELENIUM]")
        
        status = "Exitoso"
        error_msg = ""
        action_taken = ""
        action = "none"
        selector = ""
        native_selector = ""
        value = ""
        
        try:
            log("[SCAN] Escaneando la interfaz visual con JS inyectado por Selenium...")
            extracted_data = driver.execute_script(r"""
                const elements = [];
                let idCounter = 1;
                document.querySelectorAll('a, button, input, select, textarea, [role="button"], .menu-item, [onclick]').forEach(el => {
                    const style = window.getComputedStyle(el);
                    if (style.display === 'none' || style.visibility === 'hidden' || el.offsetWidth === 0) return;
                    
                    const qid = "qa-el-" + idCounter++;
                    el.setAttribute("data-qa-id", qid);
                    
                    let text = el.innerText || el.value || el.placeholder || el.name || '';
                    let type = el.type || el.tagName.toLowerCase();
                    
                    let nativeSel = "";
                    if (el.id) {
                        nativeSel = "#" + el.id;
                    } else if (el.name && ['input', 'textarea', 'select'].includes(el.tagName.toLowerCase())) {
                        nativeSel = el.tagName.toLowerCase() + '[name="' + el.name + '"]';
                    } else {
                        nativeSel = `[data-qa-id="${qid}"]`;
                    }

                    elements.push({
                        tag: el.tagName.toLowerCase(),
                        type: type,
                        text: text.trim().substring(0, 100),
                        selector: `[data-qa-id="${qid}"]`,
                        native_selector: nativeSel
                    });
                });
                
                let page_text = document.body.innerText.replace(/\s+/g, ' ').trim().substring(0, 2000);
                return { elements: elements, text: page_text };
            """)
            
            elements = extracted_data['elements'][:200]
            page_text = extracted_data['text']
            
            log("[THINK] Razonando siguiente jugada...")
            ai_decision = agent.get_next_action(elements, page_text, last_action_result, log_callback=log)
            
            if not ai_decision: raise Exception("Fallo crítico de comunicación con la IA.")
            
            action = ai_decision.get('action', 'fail')
            selector = ai_decision.get('selector', '')
            value = ai_decision.get('value', '')
            reasoning = ai_decision.get('reasoning', '')
            
            matching_el = next((e for e in elements if e.get("selector") == selector), None)
            native_selector = matching_el.get("native_selector", selector) if matching_el else selector
            
            log(f"[REASON] {reasoning}")
            
            if action == 'done':
                log("[SUCCESS] ¡EL AGENTE DECLARA MISIÓN CUMPLIDA!")
                action_taken = f"El Agente completó su objetivo: {reasoning}"
                time.sleep(1)
                screenshot_path = os.path.join(reports_dir, f"evidencia_FINAL_exito.png")
                driver.save_screenshot(screenshot_path)
                
                results.append({
                    "step": step_num, "url": driver.current_url, "description": "Validación final de Éxito",
                    "status": "Exitoso", "error": "", "screenshot": screenshot_path, "expected": action_taken
                })
                break
                
            log(f"[ACTION] [{action.upper()}] en '{selector}' (Valor: '{value}')")
            action_taken = f"[{action.upper()}] en {selector} con valor '{value}' -> Razón: {reasoning}"
            
            target_element = driver.find_element(By.CSS_SELECTOR, selector)
            
            if action == 'click':
                driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", target_element)
                time.sleep(0.5)
                target_element.click()
                time.sleep(2)
                last_action_result = f"Hiciste clic exitosamente en {selector}."
                
            elif action == 'input':
                driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", target_element)
                time.sleep(0.5)
                target_element.clear()
                target_element.send_keys(value)
                time.sleep(0.5)
                last_action_result = f"Ingresaste correctamente el texto '{value}' en {selector}."
                
            elif action == 'select':
                from selenium.webdriver.support.ui import Select
                Select(target_element).select_by_value(value)
                time.sleep(0.5)
                last_action_result = f"Seleccionaste correctamente la opción '{value}' en {selector}."
                
            elif action == 'fail':
                log("[FAIL] EL AGENTE NO PUDO ENCONTRAR SOLUCIÓN.")
                raise Exception(f"El Agente se rindió autónomamente. Razón: {reasoning}")
            
        except Exception as e:
            status = "Fallido"
            error_msg = str(e)
            log(f"[ERROR] Falló la ejecución: {error_msg}")
            last_action_result = f"ERROR AL INTENTAR TU ACCIÓN ANTERIOR: {error_msg}. Intenta otra estrategia."
            
        time.sleep(1)
        screenshot_path = os.path.join(reports_dir, f"evidencia_paso_{step_num}.png")
        try: driver.save_screenshot(screenshot_path)
        except: pass
            
        results.append({
            "step": step_num, "url": driver.current_url, "description": f"Paso Razonado {step_num}",
            "status": status, "error": error_msg, "screenshot": screenshot_path, "expected": action_taken,
            "raw_action": action, "raw_selector": selector, "raw_native_selector": native_selector, "raw_value": value
        })
        
        step_num += 1
        if step_num > max_steps: log("[STOP] Se detuvo el Agente por seguridad (Alcanzó límite).")
            
    driver.quit()
    return results
