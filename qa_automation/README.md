# Sistema de Pruebas QA Automatizadas con IA

Este es un sistema modular en Python diseñado para generar, ejecutar y reportar pruebas funcionales web utilizando Inteligencia Artificial (Llama3 local) y Playwright.

## Estructura del Sistema
- `ai_engine.py`: Encargado de solicitar a la IA (vía API local u otra) el plan de pruebas y formatearlo como un JSON válido.
- `test_executor.py`: Interpreta el JSON e interactúa con el navegador usando Playwright. Ejecuta acciones como navegar, hacer clics, rellenar campos y tomar capturas.
- `doc_generator.py`: Genera un reporte en formato Word (`.docx`) resumiendo el estado de cada paso e incrustando las capturas de evidencia.
- `main.py`: Orquesta todo el flujo, desde verificar que la `TARGET_URL` esté activa, hasta la generación final del reporte.

Los reportes generados se guardarán en una carpeta `reports/` creada en la raíz de tu proyecto (al mismo nivel que `frontend/` y `backend/`).

## Requisitos Previos

1. **Python 3.9 o superior** instalado.
2. **Motor de IA**: Se asume el uso de [Ollama](https://ollama.com/) ejecutándose localmente con el modelo `llama3`.
   - Inicia Ollama: `ollama run llama3`
   - Ollama expone la API en `http://localhost:11434/api/generate`

## Instalación

1. Ubícate en la carpeta `qa_automation`.
2. Crea un entorno virtual (opcional pero recomendado):
   ```bash
   python -m venv venv
   # En Windows:
   venv\Scripts\activate
   ```
3. Instala las dependencias:
   ```bash
   pip install -r requirements.txt
   ```
4. Instala los navegadores necesarios para Playwright:
   ```bash
   playwright install chromium
   ```

## Configuración
Edita el archivo `.env` según tus necesidades:
- `TARGET_URL`: La URL principal de tu frontend (ej. `http://localhost:3000/`).
- `LLM_API_URL`: URL del proveedor de LLM. Por defecto apunta a tu instancia local de Ollama.

## Ejecución
Asegúrate de que tu Frontend de React (o equivalente) y tu Backend estén corriendo.
Luego ejecuta:

```bash
python main.py
```

### ¿Qué sucederá?
1. Se comprobará si `http://localhost:3000/` responde.
2. Se enviará un prompt a Llama3 solicitando un plan de pruebas para el sistema (Campañas, Donaciones y Voluntariado).
3. Playwright abrirá Chromium y ejecutará los pasos definidos por Llama3.
4. Por cada paso, tomará una captura de pantalla guardada temporalmente en `../reports/`.
5. Se generará un documento de Word en `../reports/QA_Report_YYYYMMDD_HHMMSS.docx` que contendrá el resumen de resultados y todas las evidencias.
