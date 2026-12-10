import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "../Sidebar";
import {
  getAgentOpsOverview,
  getAgentTraces,
  getPendingActions,
  confirmAgentAction,
  rejectAgentAction,
  getProactiveAlerts,
  resolveProactiveAlert,
  triggerProactiveScan,
  generateExecutiveReport,
} from "../../services/agentService";
import { exportExecutiveReportPDF } from "../../utils/agentPdfExporter";
import {
  Activity,
  Bot,
  ShieldCheck,
  Bell,
  GitBranch,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Wrench,
  Database,
  Brain,
  AlertTriangle,
  Eye,
  X,
  ArrowRight,
  Cpu,
  Layers,
  FileDown,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import "./AgentOpsDashboard.css";

const AGENT_SHORT_LABELS = {
  donations_agent: "Donaciones",
  volunteer_agent: "Voluntariado",
  campaigns_agent: "Campañas",
  aid_requests_agent: "Solicitudes",
  general_agent: "General / RAG",
};

const ACTION_PIE_COLORS = {
  pending: "#f59e0b",
  executed: "#10b981",
  rejected: "#64748b",
  failed: "#ef4444",
};

function formatDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("es-BO", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export default function AgentOpsDashboard() {
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState("overview"); // overview | actions | alerts | traces
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [toast, setToast] = useState({ text: "", type: "" });

  // Datos principales
  const [overview, setOverview] = useState(null);
  const [actions, setActions] = useState([]);
  const [actionFilter, setActionFilter] = useState("all");
  const [expandedPayloadId, setExpandedPayloadId] = useState(null);
  const [actionBusyId, setActionBusyId] = useState(null);

  const [alerts, setAlerts] = useState([]);
  const [includeResolvedAlerts, setIncludeResolvedAlerts] = useState(false);

  const [traces, setTraces] = useState([]);
  const [traceFilters, setTraceFilters] = useState({
    search: "",
    agent: "",
    multi_only: false,
    success: "",
  });
  const [selectedTrace, setSelectedTrace] = useState(null);

  const showToast = (text, type = "success") => {
    setToast({ text, type });
    setTimeout(() => setToast({ text: "", type: "" }), 4500);
  };

  const loadOverviewAndAlerts = useCallback(async () => {
    const [ovData, alData, actData] = await Promise.all([
      getAgentOpsOverview(),
      getProactiveAlerts(includeResolvedAlerts),
      getPendingActions(actionFilter),
    ]);
    setOverview(ovData);
    setAlerts(alData.alerts || []);
    setActions(actData.actions || []);
  }, [includeResolvedAlerts, actionFilter]);

  const loadTraces = useCallback(async () => {
    const trData = await getAgentTraces({
      search: traceFilters.search,
      agent: traceFilters.agent,
      multi_only: traceFilters.multi_only,
      success: traceFilters.success,
      limit: 40,
    });
    setTraces(trData.traces || []);
  }, [traceFilters]);

  const loadAll = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    try {
      await Promise.all([loadOverviewAndAlerts(), loadTraces()]);
    } catch (err) {
      console.error("Error cargando AgentOps:", err);
      showToast("No se pudieron cargar las métricas de AgentOps.", "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadOverviewAndAlerts, loadTraces]);

  useEffect(() => {
    loadAll(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loading) {
      getPendingActions(actionFilter)
        .then((d) => setActions(d.actions || []))
        .catch(() => {});
    }
  }, [actionFilter, loading]);

  useEffect(() => {
    if (!loading) {
      getProactiveAlerts(includeResolvedAlerts)
        .then((d) => setAlerts(d.alerts || []))
        .catch(() => {});
    }
  }, [includeResolvedAlerts, loading]);

  useEffect(() => {
    if (!loading) {
      loadTraces().catch(() => {});
    }
  }, [traceFilters, loading, loadTraces]);

  const handleActionDecision = async (proposalId, decision) => {
    setActionBusyId(proposalId);
    try {
      const res =
        decision === "confirm"
          ? await confirmAgentAction(proposalId)
          : await rejectAgentAction(proposalId);
      showToast(
        res.message || (decision === "confirm" ? "Acción ejecutada correctamente." : "Acción rechazada."),
        "success"
      );
      await loadOverviewAndAlerts();
    } catch (err) {
      const msg = err?.response?.data?.error || "Error al procesar la propuesta.";
      showToast(msg, "error");
    } finally {
      setActionBusyId(null);
    }
  };

  const handleResolveAlert = async (alertId) => {
    try {
      await resolveProactiveAlert(alertId);
      showToast("Alerta marcada como resuelta.", "success");
      await loadOverviewAndAlerts();
    } catch {
      showToast("No se pudo resolver la alerta.", "error");
    }
  };

  const handleRunScan = async () => {
    setScanning(true);
    try {
      const res = await triggerProactiveScan();
      const count = res.new_alerts_created ?? 0;
      showToast(
        count > 0
          ? `Escáner completado: ${count} nueva(s) alerta(s) proactiva(s) detectada(s).`
          : "Escáner completado: no se detectaron nuevas anomalías.",
        "success"
      );
      await loadOverviewAndAlerts();
    } catch {
      showToast("Error ejecutando el escáner proactivo.", "error");
    } finally {
      setScanning(false);
    }
  };

  const handleDownloadExecutivePdf = async () => {
    setExportingPdf(true);
    try {
      const report = await generateExecutiveReport("general");
      exportExecutiveReportPDF(report);
      showToast("Informe Ejecutivo PDF generado y descargado.", "success");
    } catch {
      showToast("No se pudo generar el Informe Ejecutivo PDF.", "error");
    } finally {
      setExportingPdf(false);
    }
  };

  const kpis = overview?.kpis || {};
  const providerHealth = overview?.provider_health || {};
  const usageByAgent = overview?.usage_by_agent || [];
  const topTools = overview?.top_tools || [];
  const dailyActivity = overview?.daily_activity || [];
  const actionsPieData = (overview?.actions_by_status || []).filter((d) => d.count > 0);

  return (
    <div className="layout">
      <Sidebar />

      <div className="content">
        {/* HEADER */}
        <header className="agentops-header">
          <div className="agentops-title-block">
            <div className="agentops-badges-row">
              <span className="agentops-env-badge">
                <Cpu size={13} /> MAS Jerárquico v4
              </span>
              <span className={`agentops-health-pill ${providerHealth.groq_configured ? "ok" : "warn"}`}>
                Groq: {providerHealth.groq_configured ? "Activo (Principal)" : "Sin Key"}
              </span>
              <span className={`agentops-health-pill ${providerHealth.gemini_configured ? "ok" : "warn"}`}>
                Gemini: {providerHealth.gemini_configured ? "Listo (Fallback)" : "Sin Key"}
              </span>
            </div>
            <h1>Centro de Control Multi-Agente (AgentOps)</h1>
            <p className="agentops-subtitle">
              Observabilidad, trazabilidad de sub-agentes ReAct, auditoría Human-in-the-Loop y alertas proactivas
            </p>
          </div>

          <div className="agentops-header-actions">
            <button
              className="agentops-btn secondary"
              onClick={handleDownloadExecutivePdf}
              disabled={exportingPdf}
            >
              <FileDown size={16} />
              {exportingPdf ? "Generando PDF..." : "Informe PDF IA"}
            </button>
            <button
              className="agentops-btn secondary"
              onClick={handleRunScan}
              disabled={scanning}
            >
              <Bell size={16} />
              {scanning ? "Escaneando..." : "Escanear Anomalías"}
            </button>
            <button
              className="agentops-btn secondary"
              onClick={() => loadAll(false)}
              disabled={refreshing}
            >
              <RefreshCw size={16} className={refreshing ? "agentops-spin" : ""} />
              Actualizar
            </button>
            <button
              className="agentops-btn primary"
              onClick={() => navigate("/knowledge")}
            >
              <Brain size={16} />
              Base RAG
            </button>
          </div>
        </header>

        {toast.text && (
          <div className={`agentops-toast ${toast.type}`}>
            {toast.text}
          </div>
        )}

        {/* KPI CARDS */}
        <section className="agentops-kpi-grid">
          <div className="agentops-kpi-card">
            <div className="agentops-kpi-icon indigo">
              <Activity size={20} />
            </div>
            <div className="agentops-kpi-body">
              <span className="agentops-kpi-label">Ejecuciones MAS</span>
              <strong className="agentops-kpi-value">{kpis.total_executions ?? 0}</strong>
              <span className="agentops-kpi-sub">
                Éxito: {kpis.success_rate ?? 100}% ({kpis.failed_executions ?? 0} fallos)
              </span>
            </div>
          </div>

          <div className="agentops-kpi-card">
            <div className="agentops-kpi-icon cyan">
              <Clock size={20} />
            </div>
            <div className="agentops-kpi-body">
              <span className="agentops-kpi-label">Latencia & Colaboración</span>
              <strong className="agentops-kpi-value">{kpis.avg_latency_ms ?? 0} ms</strong>
              <span className="agentops-kpi-sub">
                Multi-agente: {kpis.multi_agent_rate ?? 0}% ({kpis.multi_agent_executions ?? 0} casos)
              </span>
            </div>
          </div>

          <div className="agentops-kpi-card">
            <div className="agentops-kpi-icon emerald">
              <ShieldCheck size={20} />
            </div>
            <div className="agentops-kpi-body">
              <span className="agentops-kpi-label">Acciones Human-in-the-Loop</span>
              <strong className="agentops-kpi-value">{kpis.pending_actions ?? 0} pend.</strong>
              <span className="agentops-kpi-sub">
                Ejecutadas: {kpis.executed_actions ?? 0} · Aprobación: {kpis.approval_rate ?? 0}%
              </span>
            </div>
          </div>

          <div className="agentops-kpi-card">
            <div className="agentops-kpi-icon amber">
              <AlertTriangle size={20} />
            </div>
            <div className="agentops-kpi-body">
              <span className="agentops-kpi-label">Alertas Proactivas (N5)</span>
              <strong className="agentops-kpi-value">{kpis.unresolved_alerts ?? 0} activas</strong>
              <span className="agentops-kpi-sub">
                Críticas: {kpis.critical_alerts ?? 0} · Resueltas: {kpis.resolved_alerts ?? 0}
              </span>
            </div>
          </div>

          <div className="agentops-kpi-card">
            <div className="agentops-kpi-icon purple">
              <Database size={20} />
            </div>
            <div className="agentops-kpi-body">
              <span className="agentops-kpi-label">Conocimiento RAG</span>
              <strong className="agentops-kpi-value">{kpis.knowledge_docs ?? 0} chunks</strong>
              <span className="agentops-kpi-sub">
                Sesiones chat: {kpis.active_conversations ?? 0}
              </span>
            </div>
          </div>
        </section>

        {/* NAVEGACIÓN POR PESTAÑAS */}
        <div className="agentops-tabs">
          <button
            className={`agentops-tab ${activeTab === "overview" ? "active" : ""}`}
            onClick={() => setActiveTab("overview")}
          >
            <Layers size={15} /> Observabilidad y Métricas
          </button>
          <button
            className={`agentops-tab ${activeTab === "actions" ? "active" : ""}`}
            onClick={() => setActiveTab("actions")}
          >
            <ShieldCheck size={15} /> Auditoría Acciones ({kpis.pending_actions ?? 0})
          </button>
          <button
            className={`agentops-tab ${activeTab === "alerts" ? "active" : ""}`}
            onClick={() => setActiveTab("alerts")}
          >
            <Bell size={15} /> Alertas Proactivas ({kpis.unresolved_alerts ?? 0})
          </button>
          <button
            className={`agentops-tab ${activeTab === "traces" ? "active" : ""}`}
            onClick={() => setActiveTab("traces")}
          >
            <GitBranch size={15} /> Trazas Multi-Agente ({traces.length})
          </button>
        </div>

        {loading ? (
          <div className="agentops-panel-card agentops-loading">
            Cargando telemetría del Sistema Multi-Agente...
          </div>
        ) : (
          <>
            {/* TAB 1: OBSERVABILIDAD Y MÉTRICAS */}
            {activeTab === "overview" && (
              <div className="agentops-overview-grid">
                {/* Gráfico de Barras: Uso por Especialista */}
                <div className="agentops-panel-card">
                  <div className="agentops-card-head">
                    <h3>Carga por Sub-Agente Especialista</h3>
                    <span>Invocaciones totales en el grafo</span>
                  </div>
                  <div className="agentops-chart-box">
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={usageByAgent} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="executions" name="Ejecuciones" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Gráfico de Área: Actividad últimos 7 días */}
                <div className="agentops-panel-card">
                  <div className="agentops-card-head">
                    <h3>Actividad Diaria (Últimos 7 días)</h3>
                    <span>Ejecuciones del sistema multi-agente</span>
                  </div>
                  <div className="agentops-chart-box">
                    <ResponsiveContainer width="100%" height={240}>
                      <AreaChart data={dailyActivity} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                        <defs>
                          <linearGradient id="agentopsAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="executions"
                          name="Ejecuciones"
                          stroke="#0891b2"
                          strokeWidth={2}
                          fill="url(#agentopsAreaGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Gráfico Donut: Acciones Human-in-the-Loop */}
                <div className="agentops-panel-card">
                  <div className="agentops-card-head">
                    <h3>Gobernanza Human-in-the-Loop</h3>
                    <span>Distribución por estado</span>
                  </div>
                  <div className="agentops-chart-box">
                    {actionsPieData.length === 0 ? (
                      <div className="agentops-empty-chart">
                        Aún no hay propuestas de acción registradas.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={240}>
                        <PieChart>
                          <Pie
                            data={actionsPieData}
                            dataKey="count"
                            nameKey="label"
                            cx="50%"
                            cy="50%"
                            innerRadius={52}
                            outerRadius={82}
                            paddingAngle={3}
                          >
                            {actionsPieData.map((entry) => (
                              <Cell
                                key={entry.status}
                                fill={ACTION_PIE_COLORS[entry.status] || "#6366f1"}
                              />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                {/* Top Herramientas ReAct */}
                <div className="agentops-panel-card">
                  <div className="agentops-card-head">
                    <h3>Top Herramientas ReAct (@tool)</h3>
                    <span>Más invocadas dinámicamente</span>
                  </div>
                  {topTools.length === 0 ? (
                    <div className="agentops-empty-chart">
                      Sin invocaciones de herramientas registradas todavía.
                    </div>
                  ) : (
                    <div className="agentops-tools-ranking">
                      {topTools.map((item) => {
                        const maxCount = topTools[0]?.count || 1;
                        const widthPct = Math.max(8, Math.round((item.count / maxCount) * 100));
                        return (
                          <div key={item.tool} className="agentops-tool-row">
                            <div className="agentops-tool-meta">
                              <span className="agentops-tool-name">
                                <Wrench size={12} /> {item.tool}
                              </span>
                              <span className="agentops-tool-count">{item.count}</span>
                            </div>
                            <div className="agentops-tool-bar-bg">
                              <div className="agentops-tool-bar-fill" style={{ width: `${widthPct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Topología y Salud del Sistema */}
                <div className="agentops-panel-card full-width">
                  <div className="agentops-card-head">
                    <h3>Topología Multi-Agente Jerárquica Activa</h3>
                    <span>Flujo en LangGraph + Proveedores LLM</span>
                  </div>
                  <div className="agentops-topology">
                    <div className="topo-node sup">
                      <Bot size={18} />
                      <strong>Supervisor Planificador</strong>
                      <span>Diseña plan 1..4 pasos</span>
                    </div>
                    <ArrowRight className="topo-arrow" size={18} />
                    <div className="topo-specialists">
                      {usageByAgent.map((ag) => (
                        <div key={ag.agent} className="topo-spec-chip">
                          <strong>{ag.label}</strong>
                          <span>{ag.executions} ejec. · {ag.avg_duration_ms} ms prom.</span>
                        </div>
                      ))}
                    </div>
                    <ArrowRight className="topo-arrow" size={18} />
                    <div className="topo-node synth">
                      <Layers size={18} />
                      <strong>Sintetizador / Crítico</strong>
                      <span>Consolida JSON + Gráficos + Acciones</span>
                    </div>
                  </div>
                  <div className="agentops-models-strip">
                    <span>
                      Proveedor principal: <strong>{(providerHealth.primary_provider || "groq").toUpperCase()}</strong>
                    </span>
                    <span>
                      Modelo Groq: <code>{providerHealth.groq_model || "openai/gpt-oss-120b"}</code>
                    </span>
                    <span>
                      Modelo Gemini (Fallback): <code>{providerHealth.gemini_model || "gemini-2.0-flash"}</code>
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: AUDITORÍA HUMAN-IN-THE-LOOP */}
            {activeTab === "actions" && (
              <div className="agentops-panel-card">
                <div className="agentops-toolbar">
                  <h3>Auditoría de Acciones Propuestas (Nivel 4)</h3>
                  <div className="agentops-filter-pills">
                    {[
                      { id: "all", label: "Todas" },
                      { id: "pending", label: "Pendientes" },
                      { id: "executed", label: "Ejecutadas" },
                      { id: "rejected", label: "Rechazadas" },
                      { id: "failed", label: "Fallidas" },
                    ].map((st) => (
                      <button
                        key={st.id}
                        className={`agentops-pill-btn ${actionFilter === st.id ? "active" : ""}`}
                        onClick={() => setActionFilter(st.id)}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {actions.length === 0 ? (
                  <p className="agentops-empty-state">No hay propuestas de acción para este filtro.</p>
                ) : (
                  <div className="agentops-audit-list">
                    {actions.map((prop) => (
                      <div key={prop.id} className={`agentops-audit-item status-${prop.status}`}>
                        <div className="agentops-audit-top">
                          <div className="agentops-audit-badges">
                            <span className="audit-id">#{prop.id}</span>
                            <span className="audit-type">{prop.action_type_label}</span>
                            <span className="audit-agent">{prop.proposed_by_agent || "react_agent"}</span>
                          </div>
                          <span className={`audit-status-badge ${prop.status}`}>
                            {prop.status_label}
                          </span>
                        </div>

                        <h4 className="agentops-audit-title">{prop.title}</h4>
                        {prop.description && <p className="agentops-audit-desc">{prop.description}</p>}

                        <div className="agentops-audit-meta">
                          <span>Solicitado por: <strong>{prop.requested_by_email || "Sistema Proactivo"}</strong></span>
                          <span>Creado: {formatDateTime(prop.created_at)}</span>
                          {prop.reviewed_by_email && (
                            <span>Revisado por: <strong>{prop.reviewed_by_email}</strong> ({formatDateTime(prop.executed_at)})</span>
                          )}
                          <span>Permiso requerido: <code>{prop.required_permission}</code></span>
                        </div>

                        {prop.execution_result && Object.keys(prop.execution_result).length > 0 && (
                          <div className="agentops-audit-result">
                            <strong>Resultado:</strong>{" "}
                            {prop.execution_result.message || prop.execution_result.error || JSON.stringify(prop.execution_result)}
                          </div>
                        )}

                        <div className="agentops-audit-footer">
                          <button
                            className="agentops-link-btn"
                            onClick={() =>
                              setExpandedPayloadId(expandedPayloadId === prop.id ? null : prop.id)
                            }
                          >
                            {expandedPayloadId === prop.id ? "Ocultar payload" : "Ver payload JSON"}
                          </button>

                          {prop.status === "pending" && prop.can_execute && (
                            <div className="agentops-audit-btns">
                              <button
                                className="agentops-action-btn confirm"
                                disabled={actionBusyId === prop.id}
                                onClick={() => handleActionDecision(prop.id, "confirm")}
                              >
                                <CheckCircle2 size={14} />
                                {actionBusyId === prop.id ? "Ejecutando..." : "Confirmar y Ejecutar"}
                              </button>
                              <button
                                className="agentops-action-btn reject"
                                disabled={actionBusyId === prop.id}
                                onClick={() => handleActionDecision(prop.id, "reject")}
                              >
                                <XCircle size={14} /> Rechazar
                              </button>
                            </div>
                          )}
                        </div>

                        {expandedPayloadId === prop.id && (
                          <pre className="agentops-json-pre">
                            {JSON.stringify(prop.payload, null, 2)}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: ALERTAS PROACTIVAS NIVEL 5 */}
            {activeTab === "alerts" && (
              <div className="agentops-panel-card">
                <div className="agentops-toolbar">
                  <h3>Alertas Proactivas del Sistema (Nivel 5)</h3>
                  <div className="agentops-toolbar-controls">
                    <label className="agentops-checkbox">
                      <input
                        type="checkbox"
                        checked={includeResolvedAlerts}
                        onChange={(e) => setIncludeResolvedAlerts(e.target.checked)}
                      />
                      Incluir resueltas
                    </label>
                    <button
                      className="agentops-btn secondary"
                      onClick={handleRunScan}
                      disabled={scanning}
                    >
                      <RefreshCw size={14} className={scanning ? "agentops-spin" : ""} />
                      {scanning ? "Escaneando..." : "Ejecutar Escáner"}
                    </button>
                  </div>
                </div>

                {alerts.length === 0 ? (
                  <p className="agentops-empty-state">No hay alertas proactivas para mostrar.</p>
                ) : (
                  <div className="agentops-audit-list">
                    {alerts.map((al) => (
                      <div key={al.id} className={`agentops-audit-item sev-${al.severity}`}>
                        <div className="agentops-audit-top">
                          <div className="agentops-audit-badges">
                            <span className={`sev-pill ${al.severity}`}>{al.severity_label}</span>
                            <span className="audit-type">{al.category_label}</span>
                            <span className="audit-id">{formatDateTime(al.created_at)}</span>
                          </div>
                          <div className="agentops-alert-actions">
                            {al.target_route && (
                              <button
                                className="agentops-link-btn"
                                onClick={() => navigate(al.target_route)}
                              >
                                Ir al módulo →
                              </button>
                            )}
                            {!al.is_resolved ? (
                              <button
                                className="agentops-pill-btn"
                                onClick={() => handleResolveAlert(al.id)}
                              >
                                Marcar resuelta
                              </button>
                            ) : (
                              <span className="audit-status-badge executed">Resuelta</span>
                            )}
                          </div>
                        </div>

                        <h4 className="agentops-audit-title">{al.title}</h4>
                        <p className="agentops-audit-desc">{al.summary}</p>

                        {al.recommended_action_proposal && (
                          <div className="agentops-linked-proposal">
                            <div>
                              <strong>Acción sugerida por el agente:</strong>{" "}
                              {al.recommended_action_proposal.title} (
                              <em>{al.recommended_action_proposal.status_label}</em>)
                            </div>
                            {al.recommended_action_proposal.status === "pending" && (
                              <div className="agentops-audit-btns">
                                <button
                                  className="agentops-action-btn confirm"
                                  disabled={actionBusyId === al.recommended_action_proposal.id}
                                  onClick={() =>
                                    handleActionDecision(al.recommended_action_proposal.id, "confirm")
                                  }
                                >
                                  <CheckCircle2 size={14} /> Confirmar Acción
                                </button>
                                <button
                                  className="agentops-action-btn reject"
                                  disabled={actionBusyId === al.recommended_action_proposal.id}
                                  onClick={() =>
                                    handleActionDecision(al.recommended_action_proposal.id, "reject")
                                  }
                                >
                                  <XCircle size={14} /> Rechazar
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: INSPECTOR DE TRAZAS MULTI-AGENTE */}
            {activeTab === "traces" && (
              <div className="agentops-panel-card">
                <div className="agentops-toolbar traces-bar">
                  <h3>Inspector de Trazas de Ejecución</h3>
                  <div className="agentops-trace-filters">
                    <div className="agentops-search-box">
                      <Search size={14} />
                      <input
                        type="text"
                        placeholder="Buscar en consulta o razonamiento..."
                        value={traceFilters.search}
                        onChange={(e) =>
                          setTraceFilters((f) => ({ ...f, search: e.target.value }))
                        }
                      />
                    </div>
                    <select
                      className="agentops-select"
                      value={traceFilters.agent}
                      onChange={(e) =>
                        setTraceFilters((f) => ({ ...f, agent: e.target.value }))
                      }
                    >
                      <option value="">Todos los especialistas</option>
                      {Object.entries(AGENT_SHORT_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                    <select
                      className="agentops-select"
                      value={traceFilters.success}
                      onChange={(e) =>
                        setTraceFilters((f) => ({ ...f, success: e.target.value }))
                      }
                    >
                      <option value="">Todos los estados</option>
                      <option value="true">Solo exitosas</option>
                      <option value="false">Solo errores</option>
                    </select>
                    <label className="agentops-checkbox">
                      <input
                        type="checkbox"
                        checked={traceFilters.multi_only}
                        onChange={(e) =>
                          setTraceFilters((f) => ({ ...f, multi_only: e.target.checked }))
                        }
                      />
                      Solo Multi-Agente
                    </label>
                  </div>
                </div>

                {traces.length === 0 ? (
                  <p className="agentops-empty-state">
                    No se encontraron trazas con los filtros seleccionados.
                  </p>
                ) : (
                  <div className="agentops-traces-table-wrap">
                    <table className="agentops-traces-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Fecha / Usuario</th>
                          <th>Consulta</th>
                          <th>Flujo Multi-Agente</th>
                          <th>Tools</th>
                          <th>Latencia</th>
                          <th>Estado</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {traces.map((tr) => (
                          <tr key={tr.id}>
                            <td>#{tr.id}</td>
                            <td>
                              <div className="trace-date">{formatDateTime(tr.created_at)}</div>
                              <div className="trace-user">{tr.user_email || "Sistema"}</div>
                            </td>
                            <td className="trace-msg-cell" title={tr.user_message}>
                              {tr.user_message.length > 65
                                ? `${tr.user_message.slice(0, 65)}...`
                                : tr.user_message}
                            </td>
                            <td>
                              <div className="trace-flow-pills">
                                {(tr.agents_involved || []).map((ag, idx) => (
                                  <span key={`${ag}-${idx}`} className="trace-agent-pill">
                                    {AGENT_SHORT_LABELS[ag] || ag}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td>{(tr.tools_used || []).length}</td>
                            <td>{tr.total_latency_ms} ms</td>
                            <td>
                              <span className={`audit-status-badge ${tr.success ? "executed" : "failed"}`}>
                                {tr.success ? "OK" : "Error"}
                              </span>
                            </td>
                            <td>
                              <button
                                className="agentops-inspect-btn"
                                onClick={() => setSelectedTrace(tr)}
                              >
                                <Eye size={14} /> Inspeccionar
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* MODAL INSPECTOR DE TRAZA */}
        {selectedTrace && (
          <div className="agentops-modal-overlay" onClick={() => setSelectedTrace(null)}>
            <div className="agentops-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="agentops-modal-head">
                <div>
                  <span className="audit-type">{selectedTrace.architecture}</span>
                  <h3>Traza de Ejecución #{selectedTrace.id}</h3>
                </div>
                <button className="agentops-close-btn" onClick={() => setSelectedTrace(null)}>
                  <X size={20} />
                </button>
              </div>

              <div className="agentops-modal-body">
                <div className="trace-detail-block">
                  <label>Consulta del Usuario ({selectedTrace.user_email || "Sistema"})</label>
                  <p className="trace-detail-box">{selectedTrace.user_message}</p>
                </div>

                <div className="trace-detail-block">
                  <label>Razonamiento del Supervisor Planificador</label>
                  <p className="trace-detail-box">
                    {selectedTrace.supervisor_reasoning || "Sin razonamiento registrado."}
                  </p>
                </div>

                {selectedTrace.supervisor_plan && selectedTrace.supervisor_plan.length > 0 && (
                  <div className="trace-detail-block">
                    <label>Plan Diseñado ({selectedTrace.supervisor_plan.length} paso(s))</label>
                    <div className="trace-plan-steps">
                      {selectedTrace.supervisor_plan.map((st, idx) => (
                        <div key={idx} className="trace-plan-step">
                          <span className="step-num">Paso {idx + 1}</span>
                          <strong>{AGENT_SHORT_LABELS[st.agent] || st.agent}</strong>
                          <span>{st.task}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedTrace.specialist_traces && selectedTrace.specialist_traces.length > 0 && (
                  <div className="trace-detail-block">
                    <label>Desglose por Sub-Agente ReAct</label>
                    <div className="trace-subagents-list">
                      {selectedTrace.specialist_traces.map((sp, idx) => (
                        <div key={idx} className="trace-subagent-card">
                          <div className="trace-subagent-top">
                            <strong>{AGENT_SHORT_LABELS[sp.agent] || sp.agent}</strong>
                            <span>
                              {sp.reasoning_steps || 1} paso(s) · {sp.duration_ms || 0} ms ·{" "}
                              {sp.provider || "groq"}
                            </span>
                          </div>
                          {sp.task && <div className="trace-subagent-task">{sp.task}</div>}
                          <div className="trace-subagent-tools">
                            Herramientas:{" "}
                            {sp.tools_used && sp.tools_used.length > 0
                              ? sp.tools_used.join(", ")
                              : "Ninguna"}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedTrace.error_message && (
                  <div className="trace-detail-block">
                    <label>Error Capturado</label>
                    <pre className="agentops-json-pre error">{selectedTrace.error_message}</pre>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
