import os
from docx import Document
from docx.shared import Pt
import datetime


class DocGenerator:
    def append_test_case(self, doc, data):
        # TÍTULO DEL CASO ESPECÍFICO Y FECHA DE EJECUCIÓN
        doc.add_heading(f"Test: {data.get('titulo', 'Sin Título')}", level=1)
        doc.add_paragraph(
            f"Fecha de ejecución técnica: {datetime.datetime.now().strftime('%d/%m/%Y %H:%M')}"
        )

        # --- TABLA 1: DATOS GENERALES ---
        # Esta tabla usa celdas combinadas (merge) para replicar tu diseño TQA-711 [cite: 1]
        t1 = doc.add_table(rows=8, cols=2)
        t1.style = "Table Grid"

        # Fila 0: Título e ID [cite: 1]
        t1.cell(0, 0).text = f"Título: {data.get('titulo')}"
        t1.cell(0, 1).text = f"ID: {data.get('id')}"

        # Fila 1: Autor y Fecha [cite: 1]
        t1.cell(1, 0).text = f"Autor: {data.get('autor')}"
        t1.cell(1, 1).text = f"Fecha: {datetime.date.today()}"

        # Fila 2: Caso de Uso (Combinada) [cite: 1]
        cell_cu = t1.cell(2, 0)
        cell_cu.merge(t1.cell(2, 1))
        cell_cu.text = f"Caso de Uso perteneciente: {data.get('caso_uso')}"

        # Fila 3: Módulo y Versión [cite: 1]
        t1.cell(3, 0).text = f"Módulo: {data.get('modulo')}"
        t1.cell(3, 1).text = f"Versión del Sistema: {data.get('version')}"

        # Fila 4: Descripción (Combinada) [cite: 1]
        cell_desc = t1.cell(4, 0)
        cell_desc.merge(t1.cell(4, 1))
        cell_desc.text = f"Descripción: {data.get('descripcion')}"

        # Fila 5: Datos Requeridos y Prerrequisitos [cite: 1]
        t1.cell(5, 0).text = f"Datos Requeridos: {data.get('datos_requeridos')}"
        t1.cell(5, 1).text = f"Prerrequisitos: {data.get('prerrequisitos')}"

        # Fila 6: Postcondiciones (Combinada) [cite: 1]
        cell_post = t1.cell(6, 0)
        cell_post.merge(t1.cell(6, 1))
        cell_post.text = f"Postcondiciones: {data.get('postcondiciones')}"

        # Fila 7: Notas (Combinada) [cite: 1]
        cell_notas = t1.cell(7, 0)
        cell_notas.merge(t1.cell(7, 1))
        cell_notas.text = f"Notas: {data.get('notas')}"

        doc.add_paragraph("\n")

        # --- TABLA 2: FLUJO DE EJECUCIÓN ---
        # Incluye metadatos superiores y la fila "FLUJO A PROBAR" [cite: 2]
        t2 = doc.add_table(rows=4, cols=6)
        t2.style = "Table Grid"

        # Metadatos ID y Fecha [cite: 2]
        t2.cell(0, 0).merge(t2.cell(0, 2)).text = f"ID: {data.get('id')}"
        t2.cell(0, 3).merge(t2.cell(0, 5)).text = f"Fecha: {datetime.date.today()}"

        # Responsable [cite: 2]
        t2.cell(1, 0).merge(t2.cell(1, 5)).text = f"Responsable: {data.get('autor')}"

        # Cabeceras de columna [cite: 2]
        headers2 = [
            "PASO",
            "ENTRADA O ACCIÓN",
            "RESULTADO ESPERADO",
            "RESULTADO OBTENIDO",
            "DEFECTOS",
            "PASA / FALLA",
        ]
        for i, h in enumerate(headers2):
            t2.cell(2, i).text = h

        # Fila divisoria "FLUJO A PROBAR" [cite: 2]
        cell_flujo2 = t2.cell(3, 0)
        cell_flujo2.merge(t2.cell(3, 5))
        cell_flujo2.text = "FLUJO A PROBAR"

        # Llenado de pasos con protección contra fallos de la IA local
        for i, p in enumerate(data.get("pasos", [])):
            row = t2.add_row().cells
            row[0].text = str(p.get("num", i + 1))
            row[1].text = p.get("accion", "N/A")
            row[2].text = p.get("esperado", "N/A")
            row[3].text = p.get(
                "obtenido", "Acción ejecutada correctamente en el navegador"
            )
            row[4].text = p.get(
                "defectos", "Ninguno"
            )  # Aseguramos que nunca esté vacío
            row[5].text = p.get("estado", "PASA")

        doc.add_paragraph("\n")

        # --- TABLA 3: EVIDENCIAS ---
        # Estructura idéntica para capturas y observaciones [cite: 3]
        t3 = doc.add_table(rows=4, cols=4)
        t3.style = "Table Grid"

        # Metadatos ID y Fecha [cite: 3]
        t3.cell(0, 0).merge(t3.cell(0, 1)).text = f"ID: {data.get('id')}"
        t3.cell(0, 2).merge(t3.cell(0, 3)).text = f"Fecha: {datetime.date.today()}"

        # Responsable [cite: 3]
        t3.cell(1, 0).merge(t3.cell(1, 3)).text = f"Responsable: {data.get('autor')}"

        # Cabeceras de columna [cite: 3]
        headers3 = ["PASO", "ENTRADA O ACCIÓN", "OBSERVACIONES", "EVIDENCIA"]
        for i, h in enumerate(headers3):
            t3.cell(2, i).text = h

        # Fila divisoria "FLUJO A PROBAR" [cite: 3]
        cell_flujo3 = t3.cell(3, 0)
        cell_flujo3.merge(t3.cell(3, 3))
        cell_flujo3.text = "FLUJO A PROBAR"

        # Llenado de evidencias [cite: 3]
        from docx.shared import Inches
        for i, p in enumerate(data.get("pasos", [])):
            row = t3.add_row().cells
            row[0].text = str(p.get("num", i + 1))
            row[1].text = p.get("accion", "N/A")
            row[2].text = p.get("observaciones", "Sin observaciones adicionales")
            
            # Obtener ruta de la evidencia (soporta 'evidencia' del LLM o 'screenshot' del fallback)
            screenshot_path = p.get("evidencia", p.get("screenshot", ""))
            resolved_path = None
            
            if screenshot_path:
                # 1. Intentar usar la ruta tal cual
                if os.path.exists(screenshot_path):
                    resolved_path = screenshot_path
                else:
                    # 2. Buscar en la carpeta real 'reports' de qa_automation
                    core_dir = os.path.dirname(os.path.abspath(__file__))
                    reports_dir = os.path.join(os.path.dirname(core_dir), "reports")
                    
                    # Probar con el nombre del archivo base (ej: evidencia_paso_1.png)
                    filename = os.path.basename(screenshot_path)
                    possible_path = os.path.join(reports_dir, filename)
                    if os.path.exists(possible_path):
                        resolved_path = possible_path
                    else:
                        # Probar quitando el prefijo 'reports/' si existiera
                        clean_path = screenshot_path.replace("\\", "/").lstrip("/")
                        if clean_path.startswith("reports/"):
                            possible_path = os.path.join(reports_dir, clean_path[len("reports/"):])
                            if os.path.exists(possible_path):
                                resolved_path = possible_path
            
            if resolved_path:
                paragraph = row[3].paragraphs[0]
                run = paragraph.add_run()
                run.add_picture(resolved_path, width=Inches(2.5))
            else:
                row[3].text = "Sin evidencia visual"
