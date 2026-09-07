import os
from dotenv import load_dotenv
# Cargar variables de entorno desde el archivo .env en la raíz
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"))

import threading
import queue
import asyncio
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel
from typing import Optional, List
import sys
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.base import MIMEBase
from email.mime.text import MIMEText
from email import encoders

# Añadir el root al path para importar core
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.test_executor import execute_autonomous_test
from core.doc_generator import DocGenerator
from core.ai_engine import QAAgent
from docx import Document
import re
import json
import uuid

# ── Importar módulos de tipos de prueba ───────────────────────────────────────
from core.test_types.unit_tester import UnitTester, KNOWN_ENDPOINTS
from core.test_types.integration_tester import IntegrationTester
from core.test_types.regression_tester import RegressionTester
from core.test_types.whitebox_analyzer import WhiteboxAnalyzer, BACKEND_ROOT
from core.test_types.performance_tester import PerformanceTester
from core.test_types.security_scanner import SecurityScanner
from core.test_types.compatibility_tester import CompatibilityTester
from core.test_types.selenium_tester import SeleniumTester

app = FastAPI(title="TQA Dashboard")

# URL del backend Django (configurable via .env o parámetro)
DEFAULT_API_URL = os.getenv("API_URL", "http://127.0.0.1:8000")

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
    engine: Optional[str] = "playwright"
    audit_data: Optional[dict] = {}


class ShareReportParams(BaseModel):
    filename: str
    email_to: Optional[str] = "ftanzorozco2@gmail.com"


class SuiteParams(BaseModel):
    test_type: str          # 'functional'|'unit'|'integration'|'regression'|'whitebox'|'performance'|'security'|'compatibility'
    objective: Optional[str] = ""
    target_url: str         # URL del frontend
    api_url: Optional[str] = "http://127.0.0.1:8000"
    custom_endpoints: Optional[List[dict]] = None  # Para pruebas unitarias manuales
    audit_data: Optional[dict] = {}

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

def run_test_thread(objective, target_url, engine="playwright", audit_data=None):
    global current_task
    sync_log(f"[SYSTEM] SISTEMA QA AUTÓNOMO INICIADO DESDE WEB (Motor: {engine.upper()})")
    
    # Inyectar url dinámicamente
    os.environ["TARGET_URL"] = target_url

    # Resetear control de pausa
    pause_control["is_paused"] = False
    pause_control["step_by_step"] = False

    results = execute_autonomous_test(objective, reports_dir, log_callback=sync_log, stop_event=stop_event, pause_control=pause_control, engine=engine)
    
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
            "audit_data": audit_data or {},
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
async def start_test(request: Request, params: TestParams):
    global current_task
    if current_task and current_task.is_alive():
        return {"status": "error", "message": "Ya hay una prueba en ejecución"}
    
    stop_event.clear()    
    if params.audit_data is not None:
        params.audit_data["ip"] = request.client.host

    current_task = threading.Thread(target=run_test_thread, args=(params.objective, params.target_url, params.engine, params.audit_data))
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

@app.post("/api/share-report")
async def share_report(params: ShareReportParams):
    smtp_user = os.getenv("SMTP_USER", "ftanzorozco2@gmail.com")
    smtp_password = os.getenv("SMTP_PASSWORD")
    
    if not smtp_password:
        return {"status": "error", "message": "Falta configurar SMTP_PASSWORD en el archivo .env"}
        
    filepath = os.path.join(reports_dir, params.filename)
    if not os.path.exists(filepath):
        return {"status": "error", "message": "Reporte no encontrado."}
        
    try:
        msg = MIMEMultipart()
        msg['From'] = smtp_user
        msg['To'] = params.email_to
        msg['Subject'] = f"Reporte TQA: {params.filename}"
        
        body = "Hola,\n\nAdjunto el reporte de QA generado automáticamente por el sistema TQA Dashboard.\n\nSaludos."
        msg.attach(MIMEText(body, 'plain'))
        
        with open(filepath, "rb") as attachment:
            part = MIMEBase("application", "octet-stream")
            part.set_payload(attachment.read())
        
        encoders.encode_base64(part)
        part.add_header("Content-Disposition", f"attachment; filename= {params.filename}")
        msg.attach(part)
        
        server = smtplib.SMTP("smtp.gmail.com", 587)
        server.starttls()
        server.login(smtp_user, smtp_password)
        server.send_message(msg)
        server.quit()
        
        return {"status": "ok", "message": "Enviado con éxito"}
    except Exception as e:
        return {"status": "error", "message": f"Error SMTP: {str(e)}"}

@app.get("/api/endpoints")
async def get_known_endpoints():
    """Devuelve la lista de endpoints conocidos del backend para las pruebas unitarias."""
    return JSONResponse(content={"endpoints": KNOWN_ENDPOINTS})


@app.get("/api/reports")
async def list_reports():
    """Lista los reportes generados disponibles para descarga."""
    files = []
    try:
        for fname in os.listdir(reports_dir):
            fpath = os.path.join(reports_dir, fname)
            if os.path.isfile(fpath):
                ext = os.path.splitext(fname)[1].lower()
                size = os.path.getsize(fpath)
                files.append({
                    "name": fname,
                    "ext": ext,
                    "size_kb": round(size / 1024, 1)
                })
        files.sort(key=lambda x: x["name"], reverse=True)
    except Exception as e:
        return JSONResponse(content={"error": str(e)}, status_code=500)
    return JSONResponse(content={"reports": files})

@app.get("/api/stats")
async def list_stats():
    """Calcula y devuelve métricas basadas en los reportes JSON guardados."""
    stats = {
        "total": 0,
        "passed": 0,
        "failed": 0,
        "by_type": {}
    }
    
    try:
        if os.path.exists(reports_dir):
            for fname in os.listdir(reports_dir):
                if fname.endswith(".json") and fname.startswith("suite_"):
                    fpath = os.path.join(reports_dir, fname)
                    stats["total"] += 1
                    try:
                        with open(fpath, "r", encoding="utf-8") as f:
                            data = json.load(f)
                            # Extraer tipo
                            test_type = data.get("type", "unknown")
                            stats["by_type"][test_type] = stats["by_type"].get(test_type, 0) + 1
                            
                            # Inferir pass/fail. La mayoría tienen 'summary' con 'passed'/'failed'
                            # o podemos inferir desde el global 'quality_score' o 'security_score'
                            summary = data.get("summary", {})
                            if "failed" in summary and summary["failed"] > 0:
                                stats["failed"] += 1
                            elif "errors" in summary and summary["errors"] > 0:
                                stats["failed"] += 1
                            elif "críticos" in summary and summary.get("críticos", 0) > 0:
                                stats["failed"] += 1
                            else:
                                # Consideramos 'passed' por defecto si existe y no hay errores explícitos
                                stats["passed"] += 1
                    except Exception:
                        pass
    except Exception as e:
        return JSONResponse(content={"error": str(e)}, status_code=500)
        
    return JSONResponse(content=stats)
def run_suite_thread(suite_params: SuiteParams):
    """Thread que ejecuta el tipo de prueba seleccionado y loguea via WebSocket."""
    global current_task
    test_type = suite_params.test_type
    frontend_url = suite_params.target_url
    api_url = suite_params.api_url or DEFAULT_API_URL

    sync_log(f"[SYSTEM] ══════════════════════════════════════")
    sync_log(f"[SYSTEM] 🚀 INICIANDO SUITE: {test_type.upper()}")
    sync_log(f"[SYSTEM] ══════════════════════════════════════")

    result_data = None

    try:
        if test_type == "unit":
            tester = UnitTester(
                base_url=api_url,
                log_callback=sync_log,
                custom_endpoints=suite_params.custom_endpoints
            )
            result_data = tester.run()

        elif test_type == "integration":
            tester = IntegrationTester(
                frontend_url=frontend_url,
                api_url=api_url,
                objective=suite_params.objective or "Verificar integración frontend-backend",
                reports_dir=reports_dir,
                log_callback=sync_log,
                stop_event=stop_event
            )
            result_data = tester.run()

        elif test_type == "regression":
            tester = RegressionTester(
                frontend_url=frontend_url,
                reports_dir=reports_dir,
                log_callback=sync_log,
                stop_event=stop_event
            )
            result_data = tester.run()

        elif test_type == "whitebox":
            tester = WhiteboxAnalyzer(
                log_callback=sync_log,
                backend_root=BACKEND_ROOT
            )
            result_data = tester.run()

        elif test_type == "performance":
            tester = PerformanceTester(
                frontend_url=frontend_url,
                api_url=api_url,
                reports_dir=reports_dir,
                log_callback=sync_log
            )
            result_data = tester.run()

        elif test_type == "security":
            tester = SecurityScanner(
                frontend_url=frontend_url,
                api_url=api_url,
                reports_dir=reports_dir,
                log_callback=sync_log
            )
            result_data = tester.run()

        elif test_type == "compatibility":
            tester = CompatibilityTester(
                frontend_url=frontend_url,
                reports_dir=reports_dir,
                log_callback=sync_log,
                stop_event=stop_event
            )
            result_data = tester.run()

        elif test_type == "selenium_suite":
            tester = SeleniumTester(
                frontend_url=frontend_url,
                reports_dir=reports_dir,
                log_callback=sync_log
            )
            result_data = tester.run()

        else:
            sync_log(f"[ERROR] Tipo de prueba desconocido: {test_type}")
            current_task = None
            stop_event.clear()
            return

    except Exception as e:
        sync_log(f"[ERROR] Error ejecutando suite '{test_type}': {e}")
        current_task = None
        stop_event.clear()
        return

    # ── Guardar resultado como JSON ───────────────────────────────────────
    if result_data:
        result_data["audit_data"] = suite_params.audit_data or {}
        result_filename = f"suite_{test_type}_{uuid.uuid4().hex[:8]}.json"
        result_path = os.path.join(reports_dir, result_filename)
        try:
            with open(result_path, "w", encoding="utf-8") as f:
                json.dump(result_data, f, ensure_ascii=False, indent=2)
            sync_log(f"[SUCCESS] Resultados guardados en JSON: {result_filename}")
            
            # Generar Reporte Word
            try:
                doc_filename = f"Reporte_{test_type.capitalize()}_{uuid.uuid4().hex[:8]}.docx"
                doc_path = os.path.join(reports_dir, doc_filename)
                doc_gen = DocGenerator()
                doc_gen.generate_suite_report(test_type, result_data, doc_path)
                sync_log(f"[SUCCESS] Reporte Word generado: {doc_filename}")
                sync_log(f"[SUITE_DONE] {test_type}|{result_filename}|{doc_filename}")
            except Exception as doc_err:
                sync_log(f"[ERROR] Error generando Word: {doc_err}")
                sync_log(f"[SUITE_DONE] {test_type}|{result_filename}")
                
        except Exception as e:
            sync_log(f"[ERROR] No se pudieron guardar los resultados: {e}")

    current_task = None
    stop_event.clear()


@app.post("/api/run-suite")
async def run_suite(request: Request, params: SuiteParams):
    """Inicia la ejecución de un tipo de prueba específico."""
    global current_task
    if current_task and current_task.is_alive():
        return {"status": "error", "message": "Ya hay una prueba en ejecución"}

    stop_event.clear()
    pause_control["is_paused"] = False
    pause_control["step_by_step"] = False
    
    if params.audit_data is not None:
        params.audit_data["ip"] = request.client.host

    current_task = threading.Thread(target=run_suite_thread, args=(params,))
    current_task.start()
    return {"status": "ok", "message": f"Suite '{params.test_type}' iniciada"}


@app.get("/")
async def serve_index():
    return FileResponse(os.path.join(static_dir, "index.html"))
