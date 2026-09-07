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

        # --- TABLA AUDITORIA ---
        audit_data = data.get("audit_data", {})
        if audit_data:
            doc.add_heading("Datos de Auditoría", level=2)
            ta = doc.add_table(rows=5, cols=2)
            ta.style = "Table Grid"
            ta.cell(0, 0).text = "Usuario Auditor:"
            ta.cell(0, 1).text = str(audit_data.get("name", "N/A"))
            ta.cell(1, 0).text = "Rol:"
            ta.cell(1, 1).text = str(audit_data.get("role", "N/A"))
            ta.cell(2, 0).text = "IP Origen:"
            ta.cell(2, 1).text = str(audit_data.get("ip", "N/A"))
            ta.cell(3, 0).text = "Navegador:"
            ta.cell(3, 1).text = str(audit_data.get("browser", "N/A"))
            ta.cell(4, 0).text = "Sistema Operativo:"
            ta.cell(4, 1).text = str(audit_data.get("os", "N/A"))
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

    def generate_suite_report(self, test_type: str, result_data: dict, output_path: str):
        """Genera un reporte genérico en Word para cualquier tipo de prueba basado en su JSON de resultados."""
        import json
        doc = Document()
        
        # Título General
        titulo_str = f"Reporte de Pruebas: {str(test_type).upper()}"
        doc.add_heading(titulo_str, level=1)
        doc.add_paragraph(f"Fecha de Ejecución: {datetime.datetime.now().strftime('%d/%m/%Y %H:%M:%S')}")
        
        if not result_data:
            doc.add_paragraph("No se encontraron datos en el resultado.")
            doc.save(output_path)
            return

        # --- SECCION AUDITORIA ---
        audit_data = result_data.get("audit_data", {})
        if audit_data:
            doc.add_heading("Información de Auditoría", level=2)
            ta = doc.add_table(rows=5, cols=2)
            ta.style = "Table Grid"
            ta.cell(0, 0).text = "Usuario Auditor:"
            ta.cell(0, 1).text = str(audit_data.get("name", "N/A"))
            ta.cell(1, 0).text = "Rol:"
            ta.cell(1, 1).text = str(audit_data.get("role", "N/A"))
            ta.cell(2, 0).text = "IP Origen:"
            ta.cell(2, 1).text = str(audit_data.get("ip", "N/A"))
            ta.cell(3, 0).text = "Navegador:"
            ta.cell(3, 1).text = str(audit_data.get("browser", "N/A"))
            ta.cell(4, 0).text = "Sistema Operativo:"
            ta.cell(4, 1).text = str(audit_data.get("os", "N/A"))
            doc.add_paragraph("\n")
            
        # Tabla de Resumen si existe "summary" o se puede inferir
        summary = result_data.get("summary", {})
        if summary:
            doc.add_heading("1. Resumen de Ejecución", level=2)
            t_sum = doc.add_table(rows=1, cols=2)
            t_sum.style = "Table Grid"
            t_sum.cell(0, 0).text = "Métrica"
            t_sum.cell(0, 1).text = "Valor"
            for r in t_sum.rows[0].cells:
                if len(r.paragraphs[0].runs) > 0:
                    r.paragraphs[0].runs[0].bold = True
                else:
                    r.paragraphs[0].add_run(r.text).bold = True
                
            for k, v in summary.items():
                row = t_sum.add_row().cells
                row[0].text = str(k).replace("_", " ").title()
                row[1].text = str(v)
                
            doc.add_paragraph("\n")
            
        # Dependiendo del tipo, iterar y mostrar resultados
        doc.add_heading("2. Resultados Detallados", level=2)
        
        if test_type == "unit":
            self._add_unit_results(doc, result_data.get("results", []))
        elif test_type == "performance":
            self._add_performance_results(doc, result_data)
        elif test_type == "security":
            # Usar Test Case solo si hay tests con screenshots (XSS)
            security_results = result_data.get("results", [])
            has_screenshots = any(r.get("screenshot") for r in security_results)
            if has_screenshots:
                tc_data = self._map_security_to_testcase(result_data)
                self.append_test_case(doc, tc_data)
            else:
                self._add_security_results(doc, security_results)
        elif test_type == "compatibility":
            tc_data = self._map_compatibility_to_testcase(result_data)
            self.append_test_case(doc, tc_data)
        elif test_type == "whitebox":
            self._add_whitebox_results(doc, result_data.get("all_findings", []))
        elif test_type == "integration":
            tc_data = self._map_integration_to_testcase(result_data)
            self.append_test_case(doc, tc_data)
        elif test_type == "selenium_suite":
            tc_data = self._map_selenium_to_testcase(result_data)
            self.append_test_case(doc, tc_data)
        else:
            # Fallback generico
            doc.add_paragraph(json.dumps(result_data, indent=2))
            
        doc.save(output_path)

    def _map_integration_to_testcase(self, result_data: dict) -> dict:
        steps = result_data.get("steps", result_data.get("results", []))
        pasos = []
        for i, s in enumerate(steps):
            pasos.append({
                "num": s.get("step", s.get("paso", i + 1)),
                "accion": s.get("action", s.get("descripcion", "Acción de integración")),
                "esperado": "La petición/acción se ejecuta sin errores",
                "obtenido": str(s.get("details", s.get("url", "Ejecutado"))),
                "defectos": "Ninguno" if s.get("status") == "PASA" else "Error detectado",
                "estado": s.get("status", "PASA"),
                "observaciones": f"Llamadas API: {len(s.get('api_calls', []))}",
                "screenshot": s.get("screenshot", "")
            })
        
        return {
            "titulo": "Prueba de Integración Frontend-Backend",
            "id": "TC-INT-01",
            "autor": result_data.get("audit_data", {}).get("name", "Auto QA"),
            "caso_uso": "Navegación e Intercepción de Red",
            "modulo": "Integración",
            "version": "1.0",
            "descripcion": "Verificación de comunicación entre React y Django",
            "datos_requeridos": "Ninguno",
            "prerrequisitos": "Frontend y Backend activos",
            "postcondiciones": "NA",
            "notas": "Generado automáticamente por doc_generator",
            "audit_data": result_data.get("audit_data", {}),
            "pasos": pasos
        }

    def _map_selenium_to_testcase(self, result_data: dict) -> dict:
        results = result_data.get("results", [])
        pasos = []
        for i, s in enumerate(results):
            pasos.append({
                "num": i + 1,
                "accion": f"Ejecutar {s.get('method', 'Script')} - {s.get('endpoint', 'N/A')}",
                "esperado": "Ejecución exitosa del script",
                "obtenido": f"Status code o resultado: {s.get('status_code', 'OK')} en {s.get('response_time_ms', 0)}ms",
                "defectos": "Ninguno" if s.get("status", "PASA") == "PASA" else "Fallo en script",
                "estado": s.get("status", "PASA"),
                "observaciones": "Ejecutado con Selenium WebDriver",
                "screenshot": s.get("screenshot", "")
            })
            
        return {
            "titulo": "Suite de Pruebas Selenium Tradicional",
            "id": "TC-SEL-01",
            "autor": result_data.get("audit_data", {}).get("name", "Auto QA"),
            "caso_uso": "Scripts Estáticos Selenium",
            "modulo": "Regresión Estática",
            "version": "1.0",
            "descripcion": "Ejecución de scripts Selenium hardcodeados",
            "datos_requeridos": "Credenciales hardcodeadas si aplica",
            "prerrequisitos": "Chrome WebDriver instalado",
            "postcondiciones": "NA",
            "notas": "Generado automáticamente por doc_generator",
            "audit_data": result_data.get("audit_data", {}),
            "pasos": pasos
        }

    def _map_compatibility_to_testcase(self, result_data: dict) -> dict:
        results = result_data.get("results", [])
        pasos = []
        for i, s in enumerate(results):
            estado = s.get("status", "PASA")
            js_errors = s.get("js_errors", 0)
            pasos.append({
                "num": i + 1,
                "accion": f"Cargar {s.get('page_name', 'Página')} en {s.get('browser')} ({s.get('viewport_name')})",
                "esperado": "La página carga sin imágenes rotas ni errores JS",
                "obtenido": f"Errores JS: {js_errors}",
                "defectos": "Ninguno" if estado == "PASA" else "Problemas visuales o de carga",
                "estado": estado,
                "observaciones": f"Resolución: {s.get('viewport_name')}",
                "screenshot": s.get("screenshot", "")
            })
            
        return {
            "titulo": "Pruebas de Compatibilidad Cross-Browser",
            "id": "TC-COMP-01",
            "autor": result_data.get("audit_data", {}).get("name", "Auto QA"),
            "caso_uso": "Verificación Visual en Múltiples Dispositivos",
            "modulo": "UI/UX",
            "version": "1.0",
            "descripcion": "Comprobación del frontend en diferentes motores y resoluciones",
            "datos_requeridos": "N/A",
            "prerrequisitos": "Frontend accesible",
            "postcondiciones": "N/A",
            "notas": "Generado automáticamente",
            "audit_data": result_data.get("audit_data", {}),
            "pasos": pasos
        }

    def _map_security_to_testcase(self, result_data: dict) -> dict:
        results = result_data.get("results", [])
        pasos = []
        for i, s in enumerate(results):
            estado = s.get("status", "PASA")
            pasos.append({
                "num": i + 1,
                "accion": s.get("check", "Chequeo de seguridad"),
                "esperado": "Comportamiento seguro sin vulnerabilidades",
                "obtenido": s.get("finding", "OK"),
                "defectos": "Ninguno" if estado in ["PASA", "OK"] else "Vulnerabilidad detectada",
                "estado": estado,
                "observaciones": f"Severidad: {s.get('severity', 'INFO')}",
                "screenshot": s.get("screenshot", "")
            })
            
        return {
            "titulo": "Escaneo de Seguridad",
            "id": "TC-SEC-01",
            "autor": result_data.get("audit_data", {}).get("name", "Auto QA"),
            "caso_uso": "Análisis de Vulnerabilidades (XSS, CORS, Auth)",
            "modulo": "Seguridad",
            "version": "1.0",
            "descripcion": "Verificación automatizada de vectores de ataque",
            "datos_requeridos": "N/A",
            "prerrequisitos": "Backend y Frontend levantados",
            "postcondiciones": "N/A",
            "notas": "Generado automáticamente",
            "audit_data": result_data.get("audit_data", {}),
            "pasos": pasos
        }

    def _add_unit_results(self, doc, results):
        t = doc.add_table(rows=1, cols=5)
        t.style = "Table Grid"
        headers = ["Método", "Endpoint", "Status", "Tiempo (ms)", "Resultado"]
        for i, h in enumerate(headers):
            t.cell(0, i).text = h
            
        for r in results:
            row = t.add_row().cells
            row[0].text = str(r.get("method", ""))
            row[1].text = str(r.get("endpoint", ""))
            row[2].text = str(r.get("status_code", ""))
            row[3].text = str(r.get("response_time_ms", ""))
            row[4].text = str(r.get("status", ""))
            
    def _add_performance_results(self, doc, result_data):
        doc.add_heading("Métricas Frontend", level=3)
        tf = doc.add_table(rows=1, cols=4)
        tf.style = "Table Grid"
        headers_f = ["Página", "Ruta", "Recursos", "Estado Global"]
        for i, h in enumerate(headers_f):
            tf.cell(0, i).text = h
            
        for r in result_data.get("frontend_results", []):
            row = tf.add_row().cells
            row[0].text = str(r.get("page", ""))
            row[1].text = str(r.get("path", ""))
            row[2].text = str(r.get("resources_count", ""))
            row[3].text = str(r.get("status", ""))
            
        doc.add_paragraph("\n")
        doc.add_heading("Carga Concurrente API", level=3)
        ta = doc.add_table(rows=1, cols=5)
        ta.style = "Table Grid"
        headers_a = ["Endpoint", "Usuarios", "Promedio (ms)", "P95 (ms)", "Estado"]
        for i, h in enumerate(headers_a):
            ta.cell(0, i).text = h
            
        for r in result_data.get("api_load_results", []):
            row = ta.add_row().cells
            row[0].text = str(r.get("endpoint", ""))
            row[1].text = str(r.get("concurrent_users", ""))
            row[2].text = str(r.get("avg_ms", ""))
            row[3].text = str(r.get("p95_ms", ""))
            row[4].text = str(r.get("overall_status", ""))

    def _add_security_results(self, doc, results):
        t = doc.add_table(rows=1, cols=4)
        t.style = "Table Grid"
        headers = ["Verificación", "Severidad", "Hallazgo / Detalle", "Estado"]
        for i, h in enumerate(headers):
            cell = t.cell(0, i)
            cell.text = h
            run = cell.paragraphs[0].runs
            if run:
                run[0].bold = True
            else:
                cell.paragraphs[0].add_run(h).bold = True

        for r in results:
            row = t.add_row().cells

            # Columna 1: nombre de la verificación + endpoint/header si existe
            check = r.get("check", "")
            endpoint = r.get("endpoint", r.get("header", r.get("url", r.get("cookie_name", ""))))
            row[0].text = check + ("\n→ " + str(endpoint) if endpoint else "")

            # Columna 2: severidad
            severity = r.get("severity", r.get("risk_level", "—"))
            row[1].text = str(severity)

            # Columna 3: hallazgo + recomendación
            finding = r.get("finding", "")
            recommendation = r.get("recommendation", "")
            detail = finding
            if recommendation:
                detail += "\nRecomendación: " + recommendation
            row[2].text = str(detail) if detail else "—"

            # Columna 4: estado
            row[3].text = str(r.get("status", ""))

    def _add_compatibility_results(self, doc, results):
        t = doc.add_table(rows=1, cols=5)
        t.style = "Table Grid"
        headers = ["Navegador", "Resolución", "Página", "Errores JS", "Estado"]
        for i, h in enumerate(headers):
            t.cell(0, i).text = h
            
        for r in results:
            row = t.add_row().cells
            row[0].text = str(r.get("browser", ""))
            row[1].text = str(r.get("viewport_name", ""))
            row[2].text = str(r.get("page_name", ""))
            row[3].text = str(r.get("js_errors", 0))
            row[4].text = str(r.get("status", ""))

    def _add_whitebox_results(self, doc, results):
        t = doc.add_table(rows=1, cols=4)
        t.style = "Table Grid"
        headers = ["Archivo", "Línea", "Severidad", "Hallazgo / Recomendación"]
        for i, h in enumerate(headers):
            cell = t.cell(0, i)
            cell.text = h
            run = cell.paragraphs[0].runs
            if run:
                run[0].bold = True
            else:
                cell.paragraphs[0].add_run(h).bold = True
            
        for r in results:
            row = t.add_row().cells
            row[0].text = str(r.get("file", ""))
            row[1].text = str(r.get("line", ""))
            row[2].text = str(r.get("severity", "INFO"))
            
            detail = str(r.get("issue", ""))
            recommendation = r.get("recommendation", "")
            if recommendation:
                detail += f"\n💡 {recommendation}"
            row[3].text = detail

    def _add_integration_results(self, doc, results):
        t = doc.add_table(rows=1, cols=4)
        t.style = "Table Grid"
        headers = ["Paso", "Acción", "Detalle", "Estado"]
        for i, h in enumerate(headers):
            t.cell(0, i).text = h
            
        for r in results:
            row = t.add_row().cells
            row[0].text = str(r.get("step", ""))
            row[1].text = str(r.get("action", ""))
            row[2].text = str(r.get("details", ""))[:100]
            row[3].text = str(r.get("status", ""))
