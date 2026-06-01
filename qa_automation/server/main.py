import os
from dotenv import load_dotenv
# Cargar variables de entorno desde el archivo .env en la raíz
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"))

import threading
import queue
import asyncio
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
import sys

# Añadir el root al path para importar core
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.test_executor import execute_autonomous_test
from core.doc_generator import DocGenerator
from core.ai_engine import QAAgent
from docx import Document
import re
import json
import uuid

app = FastAPI(title="TQA Dashboard")

def build_selenium_side(titulo, target_url, raw_results):
    test_id = str(uuid.uuid4())
    side_json = {
        "id": str(uuid.uuid4()),
        "version": "2.0",
        "name": titulo,
        "url": target_url,
        "tests": [{
            "id": test_id,
            "name": titulo,
            "commands": [{
                "id": str(uuid.uuid4()),
                "command": "open",
                "target": "/",
                "value": ""
            }]
        }],
        "suites": [{
            "id": str(uuid.uuid4()),
            "name": "Default Suite",
            "persistSession": False,
            "parallel": False,
            "timeout": 300,
            "tests": [test_id]
        }],
        "urls": [target_url],
        "plugins": []
    }
    
    def normalize_url(url):
        if not url:
            return ""
        if url.endswith("/"):
            return url[:-1]
        return url

    last_url = normalize_url(target_url)
    
    for r in raw_results:
        act = r.get("raw_action", "none")
        if act == "none" or act == "done":
            continue
            
        cmd = "click"
        if act == "input":
            cmd = "type"
        elif act == "select":
            cmd = "select"
            
        side_json["tests"][0]["commands"].append({
            "id": str(uuid.uuid4()),
            "command": cmd,
            "target": f"css={r.get('raw_native_selector', r.get('raw_selector', ''))}",
            "value": r.get('raw_value', '')
        })
        
        # Detectar transiciones de página o redirecciones.
        # Si la URL resultante de esta acción cambió respecto a la URL anterior,
        # agregamos una pausa (pause) inmediatamente después del comando que causó la transición.
        current_url = normalize_url(r.get("url"))
        if last_url and current_url and current_url != last_url:
            side_json["tests"][0]["commands"].append({
                "id": str(uuid.uuid4()),
                "command": "pause",
                "target": "3000",
                "value": ""
            })
            
        last_url = current_url
        
    return side_json

# Variables Globales de Estado
active_websockets = []
log_queue = queue.Queue()
stop_event = threading.Event()
current_task = None
reports_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "reports")

pause_control = {
    "is_paused": False,
    "step_by_step": False
}

class TestParams(BaseModel):
    objective: str
    target_url: str

# Montar frontend estático
static_dir = os.path.join(os.path.dirname(__file__), "static")
app.mount("/static", StaticFiles(directory=static_dir), name="static")

def sync_log(msg: str):
    """Callback síncrono que el executor usará en lugar de print()"""
    print(msg)
    log_queue.put(msg)

async def broadcast_logs():
    """Tarea asíncrona que lee la cola de logs y envía por WebSocket"""
    while True:
        try:
            # get_nowait o con pequeño sleep
            if not log_queue.empty():
                msg = log_queue.get_nowait()
                disconnected = []
                for ws in active_websockets:
                    try:
                        await ws.send_text(msg)
                    except Exception:
                        disconnected.append(ws)
                for d in disconnected:
                    active_websockets.remove(d)
            else:
                await asyncio.sleep(0.1)
        except Exception as e:
            await asyncio.sleep(1)

@app.on_event("startup")
async def startup_event():
    if not os.path.exists(reports_dir):
        os.makedirs(reports_dir)
    asyncio.create_task(broadcast_logs())

@app.websocket("/ws/logs")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    active_websockets.append(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        active_websockets.remove(websocket)

def run_test_thread(objective, target_url):
    global current_task
    sync_log("[SYSTEM] SISTEMA QA AUTÓNOMO INICIADO DESDE WEB")
    
    # Inyectar url dinámicamente
    os.environ["TARGET_URL"] = target_url

    # Resetear control de pausa
    pause_control["is_paused"] = False
    pause_control["step_by_step"] = False

    results = execute_autonomous_test(objective, reports_dir, log_callback=sync_log, stop_event=stop_event, pause_control=pause_control)
    
    if results:
        sync_log("[INFO] Consolidando resultados y generando reporte Word...")
        agent = QAAgent(objective)
        resumen_data = agent.summarize_report(results, log_callback=sync_log)
        
        # Obtener el siguiente ID buscando archivos TC-* en la carpeta
        tc_count = 1
        for fname in os.listdir(reports_dir):
            if fname.startswith("TC-") and fname.endswith(".docx"):
                tc_count += 1
                
        test_id = f"TC-{tc_count:03d}"
        
        # Formatear el título para que sea un nombre de archivo válido
        safe_title = re.sub(r'[^a-zA-Z0-9]', '_', resumen_data.get("titulo", "Prueba"))
        safe_title = re.sub(r'_+', '_', safe_title).strip('_')
        individual_filename = f"{test_id}_{safe_title}.docx"
        individual_path = os.path.join(reports_dir, individual_filename)
        
        master_filename = "Reporte_Maestro_QA.docx"
        master_path = os.path.join(reports_dir, master_filename)
        
        test_data = {
            "titulo": resumen_data.get("titulo", "Prueba Autónoma de QA"),
            "id": test_id,
            "autor": "Agente ReAct Qwen3",
            "caso_uso": "Validación Autónoma",
            "modulo": resumen_data.get("modulo", "General"),
            "version": "1.0",
            "descripcion": objective,
            "datos_requeridos": "N/A",
            "prerrequisitos": f"Servidor activo en {target_url}",
            "postcondiciones": "N/A",
            "notas": "Ejecutado desde Dashboard Web",
            "pasos": resumen_data.get("pasos", [])
        }
        
        doc_gen = DocGenerator()
        
        # 1. Generar Reporte Individual
        individual_doc = Document()
        doc_gen.append_test_case(individual_doc, test_data)
        individual_doc.save(individual_path)
        
        # 2. Generar/Anexar a Reporte Maestro
        if os.path.exists(master_path):
            master_doc = Document(master_path)
            master_doc.add_page_break()
        else:
            master_doc = Document()
            
        doc_gen.append_test_case(master_doc, test_data)
        master_doc.save(master_path)
        
        # 3. Exportar Gherkin (.feature)
        feature_text = agent.generate_gherkin(test_data["titulo"], objective, test_data["pasos"], log_callback=sync_log)
        feature_filename = f"{test_id}_{safe_title}.feature"
        feature_path = os.path.join(reports_dir, feature_filename)
        with open(feature_path, "w", encoding="utf-8") as f:
            f.write(feature_text)
            
        # 4. Exportar Selenium IDE (.side)
        sync_log("[INFO] Generando exportación Selenium IDE (.side)...")
        side_json = build_selenium_side(test_data["titulo"], target_url, results)
        side_filename = f"{test_id}_{safe_title}.side"
        side_path = os.path.join(reports_dir, side_filename)
        with open(side_path, "w", encoding="utf-8") as f:
            json.dump(side_json, f, indent=2)
        
        sync_log("[SUCCESS] Reportes y Exportaciones generados exitosamente!")
        sync_log(f"[DOWNLOAD_READY] {individual_filename}|{master_filename}|{feature_filename}|{side_filename}") # 4 Archivos
    else:
        sync_log("[ERROR] La ejecución terminó sin resultados.")
    
    current_task = None
    stop_event.clear()

@app.post("/api/start")
async def start_test(params: TestParams):
    global current_task
    if current_task and current_task.is_alive():
        return {"status": "error", "message": "Ya hay una prueba en ejecución"}
    
    stop_event.clear()
    current_task = threading.Thread(target=run_test_thread, args=(params.objective, params.target_url))
    current_task.start()
    return {"status": "ok", "message": "Prueba iniciada en segundo plano"}

@app.post("/api/stop")
async def stop_test():
    if current_task and current_task.is_alive():
        stop_event.set()
        sync_log("[STOP] SEÑAL DE DETENCIÓN RECIBIDA. Deteniendo ejecución de forma segura...")
        return {"status": "ok", "message": "Señal enviada"}
    return {"status": "error", "message": "No hay prueba corriendo"}

@app.post("/api/pause")
async def pause_test():
    global pause_control
    if current_task and current_task.is_alive():
        pause_control["is_paused"] = True
        sync_log("[SYSTEM] Solicitud de pausa recibida.")
        return {"status": "ok", "message": "Prueba pausada"}
    return {"status": "error", "message": "No hay prueba corriendo para pausar"}

@app.post("/api/resume")
async def resume_test():
    global pause_control
    if current_task and current_task.is_alive():
        pause_control["is_paused"] = False
        pause_control["step_by_step"] = False
        sync_log("[SYSTEM] Solicitud de reanudación recibida.")
        return {"status": "ok", "message": "Prueba reanudada"}
    return {"status": "error", "message": "No hay prueba corriendo para reanudar"}

@app.post("/api/step")
async def step_test():
    global pause_control
    if current_task and current_task.is_alive():
        pause_control["is_paused"] = False
        pause_control["step_by_step"] = True
        sync_log("[SYSTEM] Solicitud de ejecutar un paso recibida.")
        return {"status": "ok", "message": "Ejecutando un paso"}
    return {"status": "error", "message": "No hay prueba corriendo para avanzar paso"}

@app.get("/api/download/{filename}")
async def download_report(filename: str):
    # Validar que el filename sea seguro (no directory traversal)
    if ".." in filename or "/" in filename or "\\" in filename:
        return {"error": "Archivo inválido"}
        
    filepath = os.path.join(reports_dir, filename)
    if os.path.exists(filepath):
        return FileResponse(path=filepath, filename=filename, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    return {"error": "Reporte no encontrado"}

@app.get("/")
async def serve_index():
    return FileResponse(os.path.join(static_dir, "index.html"))
