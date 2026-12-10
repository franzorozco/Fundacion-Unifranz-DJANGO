import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

/**
 * Genera y descarga un Reporte Ejecutivo Profesional en PDF
 * a partir del objeto estructurado devuelto por `POST /api/agents/reports/executive/`.
 */
export function exportExecutiveReportPDF(report) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const narrative = report?.narrative || {};
  const kpis = report?.kpis || {};
  const tables = report?.tables || {};

  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 14;

  // Encabezado Institucional
  doc.setFillColor(79, 70, 229); // Indigo 600
  doc.rect(0, 0, pageWidth, 28, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(narrative.title || "Informe Ejecutivo — Fundación Unifranz", 14, 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const generatedStr = report?.generated_at
    ? new Date(report.generated_at).toLocaleString("es-BO")
    : new Date().toLocaleString("es-BO");
  doc.text(
    `Generado por IA (${report?.generated_by || "sistema"}) · ${generatedStr} · Alcance: ${report?.scope || "general"}`,
    14,
    21
  );

  y = 36;
  doc.setTextColor(15, 23, 42);

  // Resumen Ejecutivo IA
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("1. Resumen Ejecutivo", 14, y);
  y += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  const summaryLines = doc.splitTextToSize(narrative.executive_summary || "Sin resumen.", pageWidth - 28);
  doc.text(summaryLines, 14, y);
  y += summaryLines.length * 4.6 + 4;

  // Tabla de KPIs Clave
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("2. Indicadores Clave en Tiempo Real", 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: "grid",
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    head: [["Indicador", "Valor", "Indicador", "Valor"]],
    body: [
      [
        "Recaudado (Recibido)",
        `$${Number(kpis.total_received_money || 0).toFixed(2)}`,
        "Donaciones Pendientes",
        `$${Number(kpis.total_pending_money || 0).toFixed(2)}`,
      ],
      [
        "Campañas Activas",
        `${kpis.active_campaigns_count || 0} (${kpis.avg_campaign_progress_pct || 0}% prom.)`,
        "Voluntarios Disponibles",
        `${kpis.available_volunteers || 0} / ${kpis.total_volunteers || 0} (${kpis.total_volunteer_hours || 0}h)`,
      ],
      [
        "Tareas Abiertas / Urgentes",
        `${kpis.open_tasks_count || 0} / ${kpis.urgent_tasks_count || 0}`,
        "Solicitudes Pendientes",
        `${kpis.pending_help_requests || 0} de ${kpis.total_help_requests || 0}`,
      ],
      [
        "Alertas Proactivas Activas",
        `${kpis.unresolved_alerts || 0}`,
        "Acciones Pendientes / Trazas",
        `${kpis.pending_actions || 0} pend. / ${kpis.mas_executions || 0} trazas`,
      ],
    ],
  });

  y = (doc.lastAutoTable?.finalY || y) + 7;

  // Logros y Riesgos
  const highlights = narrative.key_highlights || [];
  const risks = narrative.risks_and_alerts || [];
  if (highlights.length > 0 || risks.length > 0) {
    autoTable(doc, {
      startY: y,
      theme: "striped",
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      head: [["Hallazgos Positivos", "Riesgos y Cuellos de Botella"]],
      body: Array.from({ length: Math.max(highlights.length, risks.length) }).map((_, i) => [
        highlights[i] ? `• ${highlights[i]}` : "",
        risks[i] ? `• ${risks[i]}` : "",
      ]),
    });
    y = (doc.lastAutoTable?.finalY || y) + 7;
  }

  // Recomendaciones Estratégicas
  const recs = narrative.strategic_recommendations || [];
  if (recs.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("3. Plan de Acción Recomendado por la IA", 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      theme: "grid",
      headStyles: { fillColor: [30, 64, 175], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      head: [["Prioridad", "Módulo / Área", "Acción Estratégica"]],
      body: recs.map((r) => [r.priority || "Media", r.area || "General", r.action || ""]),
    });
    y = (doc.lastAutoTable?.finalY || y) + 7;
  }

  // Tabla de Campañas Activas
  const campaigns = tables.campaigns || [];
  if (campaigns.length > 0) {
    autoTable(doc, {
      startY: y,
      theme: "striped",
      headStyles: { fillColor: [109, 40, 217], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      head: [["ID", "Campaña", "Ciudad", "Recaudado", "Meta", "Avance", "Cierre"]],
      body: campaigns.map((c) => [
        `#${c.id}`,
        c.title,
        c.city,
        `$${c.collected_amount.toFixed(2)}`,
        `$${c.goal_amount.toFixed(2)}`,
        `${c.progress_pct}%`,
        c.end_date,
      ]),
    });
    y = (doc.lastAutoTable?.finalY || y) + 7;
  }

  // Tabla de Solicitudes Pendientes
  const pendingReqs = tables.pending_help_requests || [];
  if (pendingReqs.length > 0) {
    autoTable(doc, {
      startY: y,
      theme: "striped",
      headStyles: { fillColor: [194, 65, 12], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      head: [["ID", "Solicitud Pendiente", "Beneficiario", "Ciudad", "Tipo", "Fecha"]],
      body: pendingReqs.map((hr) => [
        `#${hr.id}`,
        hr.title,
        hr.contact_name,
        hr.ciudad,
        hr.request_type,
        hr.created_at,
      ]),
    });
  }

  // Pie de página con numeración
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Fundación Unifranz · Sistema Multi-Agente Inteligente · Página ${i} de ${totalPages}`,
      14,
      doc.internal.pageSize.getHeight() - 8
    );
  }

  const fileDate = new Date().toISOString().slice(0, 10);
  doc.save(`Informe_Ejecutivo_IA_${fileDate}.pdf`);
}
