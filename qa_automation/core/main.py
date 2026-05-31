import sys
import os
from dotenv import load_dotenv

from core.ai_engine import QAAgent
from core.test_executor import execute_autonomous_test
from core.doc_generator import DocGenerator

load_dotenv()

TARGET_URL = os.getenv("TARGET_URL", "http://localhost:3000/")
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPORTS_DIR = os.path.join(PROJECT_ROOT, "reports")

def check_url_availability(url):
    print(f"\n[1] Verificando disponibilidad de la URL: {url}")
    try:
        response = requests.get(url, timeout=10)
        return True
    except requests.ConnectionError:
        print("  ❌ Error de conexión. El servidor no está en ejecución en esa URL.")
        return False
    except Exception as e:
        return False

def main():
    print("="*60)
    print("🚀 SISTEMA QA AUTÓNOMO (REACT AGENT) CON GPT-4o 🚀")
    print("="*60)
    
    if not os.path.exists(REPORTS_DIR):
        os.makedirs(REPORTS_DIR)
        
    if not check_url_availability(TARGET_URL):
        print("\n⛔ Ejecución abortada. Frontend apagado.")
        sys.exit(1)

    print("\n[2] Inicializando Agente Autónomo ReAct...")
    
    # OBJETIVO PRINCIPAL: La IA deducirá cada paso necesario para lograrlo.
    objective = (
        "Crea una nueva campaña en el sistema. "
        "Si la pantalla te pide Iniciar Sesión, utiliza el correo electrónico 'admin@gmail.com' y la contraseña '123456'. "
        "Una vez dentro del sistema, busca el menú de campañas y abre el formulario de crear campaña. "
        "Llena el título con 'Campaña Escolar', el monto con '5000', la descripción y cualquier otro campo necesario. "
        "Dale a guardar. APENAS verifiques que se guardó exitosamente, usa la acción 'done' para terminar la prueba. NO CREES UNA SEGUNDA CAMPAÑA."
    )
    
    print("\n[3] Cediendo el control absoluto al Cerebro GPT-4o...")
    results = execute_autonomous_test(objective, REPORTS_DIR)

    print("\n[4] Consolidando y resumiendo resultados con IA para el Word Profesional...")
    if results:
        # Usamos Groq para agrupar los micro-pasos en un reporte limpio
        agent = QAAgent(objective)
        pasos_resumidos = agent.summarize_report(results)
        
        test_data = {
            "titulo": "Creación Autónoma de Campaña",
            "id": "TQA-AUTO-01",
            "autor": "Agente ReAct Qwen3",
            "caso_uso": "Gestión de Campañas",
            "modulo": "Campañas",
            "version": "1.0",
            "descripcion": "El agente debe loguearse y crear una campaña de 5000 Bs.",
            "datos_requeridos": "Credenciales admin, datos de campaña",
            "prerrequisitos": "Servidor backend y frontend activos",
            "postcondiciones": "La campaña debe aparecer en la tabla de campañas",
            "notas": "Prueba ejecutada 100% de manera autónoma y resumida con IA",
            "pasos": pasos_resumidos
        }
        
        doc = DocGenerator()
        doc.create_test_case_tables(test_data, "Reporte_Autonomo_Inteligente")
        print("  📄 Reporte Word Profesional generado en: reports/Reporte_Autonomo_Inteligente.docx")
    else:
        print("  ⚠️ No se generaron resultados validos.")

    print("\n" + "="*60)
    print("✅ PROCESO AUTÓNOMO FINALIZADO ✅")
    print("="*60)

if __name__ == "__main__":
    main()
