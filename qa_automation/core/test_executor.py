import os
import time
from playwright.sync_api import sync_playwright
from core.ai_engine import QAAgent

def execute_autonomous_test(main_objective, reports_dir, log_callback=None, stop_event=None):
    """
    Ejecuta un bucle ReAct donde el Agente GPT-4o decide autónomamente cómo lograr el objetivo
    analizando el DOM iterativamente y recordando sus acciones previas.
    """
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
        browser = p.chromium.launch(headless=False, slow_mo=700)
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
                
            log(f"[STEP] Paso Autónomo {step_num} / {max_steps}")
            
            status = "Exitoso"
            error_msg = ""
            action_taken = ""
            
            try:
                log("[SCAN] Escaneando la interfaz visual...")
                extracted_data = page.evaluate("""() => {
                    const elements = [];
                    let idCounter = 1;
                    document.querySelectorAll('a, button, input, select, textarea').forEach(el => {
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
                        
                        let elData = {
                            tag: el.tagName.toLowerCase(),
                            type: type,
                            text: text.trim().substring(0, 100),
                            selector: `[data-qa-id="${qid}"]`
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
                ai_decision = agent.get_next_action(elements, page_text, last_action_result)
                
                if not ai_decision:
                    raise Exception("Fallo crítico de comunicación con la IA.")
                
                action = ai_decision.get('action', 'fail')
                selector = ai_decision.get('selector', '')
                value = ai_decision.get('value', '')
                reasoning = ai_decision.get('reasoning', '')
                
                log(f"[REASON] {reasoning}")
                
                if action == 'done':
                    log("[SUCCESS] ¡EL AGENTE DECLARA MISIÓN CUMPLIDA!")
                    action_taken = f"El Agente completó su objetivo: {reasoning}"
                    
                    time.sleep(1)
                    screenshot_path = os.path.join(reports_dir, f"evidencia_FINAL_exito.png")
                    page.screenshot(path=screenshot_path)
                    
                    results.append({
                        "step": step_num,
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
                
            # Guardamos historial (ahora con los campos crudos para exportaciones)
            # Definir variables crudos en caso de fallos antes de que sean declaradas
            r_action = locals().get('action', 'none')
            r_selector = locals().get('selector', '')
            r_value = locals().get('value', '')
            
            results.append({
                "step": step_num,
                "description": f"Paso Razonado {step_num}",
                "status": status,
                "error": error_msg,
                "screenshot": screenshot_path,
                "expected": action_taken,
                "raw_action": r_action,
                "raw_selector": r_selector,
                "raw_value": r_value
            })
            
            step_num += 1
            
            if step_num > max_steps:
                log("[STOP] Se detuvo el Agente por seguridad (Alcanzó el límite de pasos).")
                
        browser.close()
        
    return results
