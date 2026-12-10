import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bot,
  Send,
  X,
  Sparkles,
  HelpCircle,
  Bell,
  CheckCircle2,
  XCircle,
  Wrench,
  RefreshCw,
  Loader2,
  StopCircle,
  History,
  PlusSquare,
  FileDown,
  BookOpen,
  Trash2,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  Legend
} from "recharts";
import {
  sendMessage,
  sendMessageStream,
  confirmAgentAction,
  rejectAgentAction,
  getProactiveAlerts,
  resolveProactiveAlert,
  triggerProactiveScan,
  listConversations,
  getConversationDetail,
  deleteConversation,
  generateExecutiveReport,
} from "../../services/agentService";
import { exportExecutiveReportPDF } from "../../utils/agentPdfExporter";
import "./AgentChatWidget.css";

// Sub-componente para renderizar gráficos de Recharts
const AgentChart = ({ chart }) => {
  const { type, title, labels, series } = chart;
  if (!labels || !series || labels.length === 0) return null;

  const data = labels.map((label, index) => ({
    name: label,
    valor: series[index] || 0
  }));

  const COLORS = ["#10b981", "#3b82f6", "#a855f7", "#f97316", "#ef4444", "#06b6d4"];

  return (
    <div className="agent-chat-chart-card">
      {title && <h5 className="agent-chat-chart-title">{title}</h5>}
      <div style={{ width: "100%", height: 160 }}>
        <ResponsiveContainer width="100%" height="100%">
          {type === "bar" ? (
            <BarChart data={data} margin={{ top: 5, right: 5, left: -25, bottom: 5 }}>
              <XAxis dataKey="name" tick={{ fontSize: 9 }} stroke="#9ca3af" />
              <YAxis tick={{ fontSize: 9 }} stroke="#9ca3af" />
              <Tooltip contentStyle={{ fontSize: 10, borderRadius: 8 }} />
              <Bar dataKey="valor" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          ) : type === "line" ? (
            <LineChart data={data} margin={{ top: 5, right: 5, left: -25, bottom: 5 }}>
              <XAxis dataKey="name" tick={{ fontSize: 9 }} stroke="#9ca3af" />
              <YAxis tick={{ fontSize: 9 }} stroke="#9ca3af" />
              <Tooltip contentStyle={{ fontSize: 10, borderRadius: 8 }} />
              <Line type="monotone" dataKey="valor" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          ) : (
            <PieChart>
              <Pie
                data={data}
                cx="50%"
                cy="50%"
                innerRadius={type === "doughnut" ? 28 : 0}
                outerRadius={48}
                paddingAngle={2}
                dataKey="valor"
              >
                {data.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ fontSize: 10, borderRadius: 8 }} />
              <Legend iconSize={6} wrapperStyle={{ fontSize: 8, marginTop: 4 }} />
            </PieChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
};

// Tarjeta de Acción Propuesta Human-in-the-Loop (Nivel 4)
const ActionProposalCard = ({ proposal, onResolved }) => {
  const [status, setStatus] = useState(proposal.status || "pending");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  const handleDecision = async (decision) => {
    setBusy(true);
    setFeedback("");
    try {
      const res =
        decision === "confirm"
          ? await confirmAgentAction(proposal.id)
          : await rejectAgentAction(proposal.id);
      const newStatus = res.proposal?.status || (decision === "confirm" ? "executed" : "rejected");
      setStatus(newStatus);
      setFeedback(res.message || (decision === "confirm" ? "Acción ejecutada." : "Acción rechazada."));
      if (onResolved) onResolved(proposal.id, newStatus, res.message);
    } catch (err) {
      const msg = err?.response?.data?.error || "No se pudo procesar la acción.";
      setFeedback(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`agent-proposal-card status-${status}`}>
      <div className="agent-proposal-header">
        <span className="agent-proposal-badge">{proposal.action_type_label || "Acción propuesta"}</span>
        <span className="agent-proposal-status">
          {status === "pending" && "Pendiente"}
          {status === "executed" && "Ejecutada"}
          {status === "rejected" && "Rechazada"}
          {status === "failed" && "Fallida"}
        </span>
      </div>
      <div className="agent-proposal-title">{proposal.title}</div>
      {proposal.description && <div className="agent-proposal-desc">{proposal.description}</div>}

      {status === "pending" ? (
        <div className="agent-proposal-buttons">
          <button
            className="agent-proposal-btn confirm"
            disabled={busy}
            onClick={() => handleDecision("confirm")}
          >
            <CheckCircle2 size={13} /> {busy ? "Ejecutando..." : "Confirmar y Ejecutar"}
          </button>
          <button
            className="agent-proposal-btn reject"
            disabled={busy}
            onClick={() => handleDecision("reject")}
          >
            <XCircle size={13} /> Rechazar
          </button>
        </div>
      ) : null}

      {feedback && <div className="agent-proposal-feedback">{feedback}</div>}
    </div>
  );
};

// Utilidad para parsear markdown simple (negritas y cursivas)
const formatMarkdown = (text) => {
  if (!text) return null;
  const lines = text.split("\n");

  return lines.map((line, lineIndex) => {
    if (line.trim() === "") return <br key={`br-${lineIndex}`} />;

    let isListItem = false;
    let content = line;
    if (line.trim().startsWith("•") || line.trim().startsWith("- ") || line.trim().startsWith("* ")) {
      isListItem = true;
      content = line.replace(/^[•\-*]\s*/, "");
    }

    const parts = content.split(/(\*\*.*?\*\*|\*.*?\*)/g);

    const formattedLine = parts.map((part, partIndex) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={`bold-${lineIndex}-${partIndex}`}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith("*") && part.endsWith("*")) {
        return <em key={`italic-${lineIndex}-${partIndex}`}>{part.slice(1, -1)}</em>;
      }
      return <span key={`text-${lineIndex}-${partIndex}`}>{part}</span>;
    });

    if (isListItem) {
      return (
        <div key={`line-${lineIndex}`} style={{ display: "flex", marginBottom: "4px" }}>
          <span style={{ marginRight: "8px", color: "var(--primary)" }}>•</span>
          <span>{formattedLine}</span>
        </div>
      );
    }

    return (
      <span key={`line-${lineIndex}`}>
        {formattedLine}
        <br />
      </span>
    );
  });
};

export const AgentChatWidget = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [sessionId, setSessionId] = useState(null);

  // Estado Nivel 5: Alertas Proactivas
  const [alerts, setAlerts] = useState([]);
  const [showAlerts, setShowAlerts] = useState(false);
  const [scanningAlerts, setScanningAlerts] = useState(false);

  // Estado Streaming SSE en tiempo real
  const [liveStream, setLiveStream] = useState(null);
  const abortControllerRef = useRef(null);

  // Estado Historial de Conversaciones + Citas Expandidas + Reporte PDF
  const [conversations, setConversations] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [expandedCitationKey, setExpandedCitationKey] = useState(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);

  const navigate = useNavigate();
  const messagesEndRef = useRef(null);

  const WELCOME_MESSAGE = {
    id: "welcome",
    sender: "agent",
    text: "¡Hola! Soy el **Agente Inteligente ReAct** de la Fundación Unifranz. Consulto la base de datos en tiempo real, cruzo múltiples módulos y puedo proponerte acciones ejecutables con tu confirmación.\n\nPrueba pedirme:\n• *¿Qué campañas están rezagadas y qué donaciones disponibles tenemos?*\n• *Busca voluntarios disponibles en La Paz y propón invitar al mejor a la tarea #1*\n• *¿Cuál es el plazo de aprobación para solicitudes críticas según las políticas?*\n• *Crea una tarea urgente para recolectar abrigos en El Alto*",
    canal: "general_agent",
    meta: {}
  };

  const fetchConversations = useCallback(async () => {
    try {
      const data = await listConversations();
      setConversations(data.conversations || []);
    } catch {
      // Silencioso si no tiene permiso
    }
  }, []);

  const fetchAlerts = useCallback(async () => {
    try {
      const data = await getProactiveAlerts(false);
      setAlerts(data.alerts || []);
    } catch {
      // Silencioso si el usuario no tiene permiso de agente IA
    }
  }, []);

  useEffect(() => {
    if (messages.length === 0) {
      setMessages([
        {
          id: "welcome",
          sender: "agent",
          text: "¡Hola! Soy el **Agente Inteligente ReAct** de la Fundación Unifranz. Consulto la base de datos en tiempo real, cruzo múltiples módulos y puedo proponerte acciones ejecutables con tu confirmación.\n\nPrueba pedirme:\n• *¿Qué campañas están rezagadas y qué donaciones disponibles tenemos?*\n• *Busca voluntarios disponibles en La Paz y propón invitar al mejor a la tarea #1*\n• *Muéstrame las alertas proactivas críticas*\n• *Crea una tarea urgente para recolectar abrigos en El Alto*",
          canal: "general_agent",
          meta: {}
        }
      ]);
    }
  }, [messages.length]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  useEffect(() => {
    if (isOpen) {
      fetchAlerts();
      fetchConversations();
    }
  }, [isOpen, fetchAlerts, fetchConversations]);

  const handleNewChat = () => {
    setSessionId("new");
    setMessages([WELCOME_MESSAGE]);
    setShowHistory(false);
    setShowAlerts(false);
  };

  const handleSelectConversation = async (convId) => {
    try {
      const detail = await getConversationDetail(convId);
      setSessionId(detail.id);
      const loadedMsgs = (detail.messages || []).map((m) => ({
        id: String(m.id),
        sender: m.sender,
        text: m.text,
        canal: m.canal || "general_agent",
        meta: m.meta || {},
      }));
      setMessages(loadedMsgs.length > 0 ? loadedMsgs : [WELCOME_MESSAGE]);
      setShowHistory(false);
    } catch {
      // ignorar error
    }
  };

  const handleDeleteConversation = async (e, convId) => {
    e.stopPropagation();
    try {
      await deleteConversation(convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (sessionId === convId) {
        handleNewChat();
      }
    } catch {
      // ignorar error
    }
  };

  const handleExportPdfReport = async () => {
    if (generatingPdf) return;
    setGeneratingPdf(true);
    try {
      const report = await generateExecutiveReport("general");
      exportExecutiveReportPDF(report);
    } catch {
      // ignorar error
    } finally {
      setGeneratingPdf(false);
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading, liveStream]);

  const handleStopStream = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLiveStream(null);
    setIsLoading(false);
  };

  const handleScanAlerts = async () => {
    setScanningAlerts(true);
    try {
      await triggerProactiveScan();
      await fetchAlerts();
    } catch {
      // ignorar error
    } finally {
      setScanningAlerts(false);
    }
  };

  const handleResolveAlert = async (alertId) => {
    try {
      await resolveProactiveAlert(alertId);
      setAlerts((prev) => prev.filter((a) => a.id !== alertId));
    } catch {
      // ignorar error
    }
  };

  const handleSend = async (textToSend) => {
    const queryText = textToSend || inputValue;
    if (!queryText.trim() || isLoading) return;

    const userMessage = {
      id: Date.now().toString(),
      sender: "user",
      text: queryText
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!textToSend) setInputValue("");
    setIsLoading(true);
    setShowAlerts(false);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let receivedStreamEvent = false;

    setLiveStream({
      stage: "connecting",
      statusText: "Conectando con el Supervisor Planificador...",
      reasoning: "",
      plan: [],
      steps: [],
    });

    const handleStreamEvent = (eventName, payload) => {
      receivedStreamEvent = true;

      if (eventName === "session" && payload?.session_id) {
        setSessionId(payload.session_id);
        return;
      }

      if (eventName === "status") {
        setLiveStream((prev) => {
          if (!prev) return prev;
          const nextSteps = prev.steps.map((s) =>
            s.type === "supervisor" && payload.stage !== "supervisor"
              ? { ...s, status: "done" }
              : s
          );
          if (payload.stage === "supervisor") {
            nextSteps.push({
              id: "supervisor",
              type: "supervisor",
              label: "Supervisor Planificador",
              detail: payload.message || "Analizando consulta...",
              status: "running",
              tools: [],
            });
          } else if (payload.stage === "synthesizer") {
            nextSteps.push({
              id: "synthesizer",
              type: "synthesizer",
              label: "Sintetizador / Crítico",
              detail: payload.message || "Integrando hallazgos...",
              status: "running",
              tools: [],
            });
          }
          return {
            ...prev,
            stage: payload.stage,
            statusText: payload.message || prev.statusText,
            steps: nextSteps,
          };
        });
        return;
      }

      if (eventName === "plan") {
        setLiveStream((prev) => {
          if (!prev) return prev;
          const nextSteps = prev.steps.map((s) =>
            s.id === "supervisor"
              ? {
                  ...s,
                  status: "done",
                  detail: `Plan: ${(payload.agents || []).map(getShortAgentName).join(" → ")}`,
                }
              : s
          );
          return {
            ...prev,
            reasoning: payload.reasoning || "",
            plan: payload.plan || [],
            steps: nextSteps,
          };
        });
        return;
      }

      if (eventName === "agent_start") {
        setLiveStream((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            stage: payload.agent,
            statusText: `Ejecutando ${getShortAgentName(payload.agent)} (${payload.step}/${payload.total_steps})...`,
            steps: [
              ...prev.steps,
              {
                id: `${payload.agent}-${payload.step}`,
                agent: payload.agent,
                type: "specialist",
                label: `Sub-Agente: ${getShortAgentName(payload.agent)}`,
                detail: payload.task || "",
                status: "running",
                tools: [],
              },
            ],
          };
        });
        return;
      }

      if (eventName === "tool_start") {
        setLiveStream((prev) => {
          if (!prev) return prev;
          const nextSteps = prev.steps.map((s) => {
            if (s.type === "specialist" && s.agent === payload.agent && s.status === "running") {
              const exists = s.tools.some((t) => t.name === payload.tool && t.status === "running");
              if (exists) return s;
              return {
                ...s,
                tools: [...s.tools, { name: payload.tool, status: "running" }],
              };
            }
            return s;
          });
          return {
            ...prev,
            statusText: `Consultando herramienta ${payload.tool}...`,
            steps: nextSteps,
          };
        });
        return;
      }

      if (eventName === "tool_end") {
        const doneNames = new Set(payload.tools || []);
        setLiveStream((prev) => {
          if (!prev) return prev;
          const nextSteps = prev.steps.map((s) => {
            if (s.type === "specialist" && s.agent === payload.agent && s.status === "running") {
              return {
                ...s,
                tools: s.tools.map((t) =>
                  doneNames.has(t.name) ? { ...t, status: "done" } : t
                ),
              };
            }
            return s;
          });
          return { ...prev, steps: nextSteps };
        });
        return;
      }

      if (eventName === "agent_end") {
        setLiveStream((prev) => {
          if (!prev) return prev;
          const nextSteps = prev.steps.map((s) => {
            if (s.type === "specialist" && s.agent === payload.agent && s.status === "running") {
              return {
                ...s,
                status: "done",
                duration_ms: payload.duration_ms,
                tools: s.tools.map((t) => ({ ...t, status: "done" })),
              };
            }
            return s;
          });
          return { ...prev, steps: nextSteps };
        });
      }
    };

    try {
      let data = null;
      try {
        data = await sendMessageStream(queryText, sessionId, {
          onEvent: handleStreamEvent,
          signal: controller.signal,
        });
      } catch (streamErr) {
        if (controller.signal.aborted) {
          return;
        }
        if (!receivedStreamEvent) {
          data = await sendMessage(queryText, sessionId);
        } else {
          throw streamErr;
        }
      }

      if (!data) {
        throw new Error("No se recibió respuesta final del agente.");
      }

      if (data.session_id) {
        setSessionId(data.session_id);
      }

      const agentMessage = {
        id: (Date.now() + 1).toString(),
        sender: "agent",
        text: data.respuesta,
        canal: data.canal || "general_agent",
        meta: data.meta || {}
      };

      setMessages((prev) => [...prev, agentMessage]);
      fetchAlerts();
      fetchConversations();
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error(err);
      const serverErr = err?.response?.data?.error || err?.response?.data?.detail || err?.message;
      const errorMessage = {
        id: (Date.now() + 1).toString(),
        sender: "agent",
        text:
          serverErr ||
          "Lo siento, ocurrió un error de comunicación con el servidor. Verifica tus permisos o que el backend esté activo.",
        canal: "general_agent",
        meta: {}
      };

      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      abortControllerRef.current = null;
      setLiveStream(null);
      setIsLoading(false);
    }
  };

  const getAgentLabel = (canal) => {
    switch (canal) {
      case "multi_agent":
        return "Equipo Multi-Agente";
      case "donations_agent":
        return "Especialista en Donaciones";
      case "volunteer_agent":
        return "Especialista en Voluntariado";
      case "campaigns_agent":
        return "Especialista en Campañas";
      case "aid_requests_agent":
        return "Especialista en Solicitudes";
      default:
        return "Agente ReAct Unifranz";
    }
  };

  const getShortAgentName = (agentId) => {
    switch (agentId) {
      case "donations_agent":
        return "Donaciones";
      case "volunteer_agent":
        return "Voluntarios";
      case "campaigns_agent":
        return "Campañas";
      case "aid_requests_agent":
        return "Solicitudes";
      case "general_agent":
        return "General";
      default:
        return agentId;
    }
  };

  return (
    <>
      <button
        className="agent-chat-floating-btn"
        onClick={() => setIsOpen(!isOpen)}
        title="Pregunta al Agente Inteligente IA"
      >
        {alerts.length > 0 && !isOpen && (
          <span className="agent-alert-badge">{alerts.length > 9 ? "9+" : alerts.length}</span>
        )}
        <AnimatePresence mode="wait">
          {isOpen ? (
            <motion.div
              key="close"
              initial={{ rotate: -90, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: 90, opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <X size={26} />
            </motion.div>
          ) : (
            <motion.div
              key="open"
              initial={{ rotate: 90, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: -90, opacity: 0 }}
              transition={{ duration: 0.2 }}
              style={{ display: "flex", gap: 4, alignItems: "center" }}
            >
              <Bot size={26} />
            </motion.div>
          )}
        </AnimatePresence>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="agent-chat-container"
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
          >
            {/* Header del Chat */}
            <div className="agent-chat-header">
              <div className="agent-header-info">
                <div className="agent-avatar-ring">
                  <Bot size={22} />
                  <span className="agent-online-dot"></span>
                </div>
                <div className="agent-title-text">
                  <h3>Agente Unifranz</h3>
                  <p>Multi-Agente Jerárquico ReAct</p>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  className="agent-chat-close-btn"
                  onClick={handleNewChat}
                  title="Nueva conversación"
                >
                  <PlusSquare size={17} />
                </button>
                <button
                  className="agent-chat-close-btn"
                  onClick={() => {
                    setShowHistory(!showHistory);
                    setShowAlerts(false);
                  }}
                  title="Historial de conversaciones"
                >
                  <History size={17} />
                </button>
                <button
                  className="agent-chat-close-btn"
                  onClick={handleExportPdfReport}
                  disabled={generatingPdf}
                  title="Descargar Informe Ejecutivo PDF con IA"
                >
                  <FileDown size={17} className={generatingPdf ? "live-spin" : ""} />
                </button>
                <button
                  className="agent-chat-close-btn"
                  onClick={() => {
                    setShowAlerts(!showAlerts);
                    setShowHistory(false);
                  }}
                  title="Alertas proactivas del agente"
                  style={{ position: "relative" }}
                >
                  <Bell size={17} />
                  {alerts.length > 0 && (
                    <span className="agent-header-alert-dot">{alerts.length}</span>
                  )}
                </button>
                <button className="agent-chat-close-btn" onClick={() => setIsOpen(false)}>
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Panel Desplegable de Historial de Conversaciones */}
            {showHistory && (
              <div className="agent-alerts-drawer">
                <div className="agent-alerts-drawer-header">
                  <span>Conversaciones ({conversations.length})</span>
                  <button className="agent-scan-btn" onClick={handleNewChat}>
                    <PlusSquare size={12} /> Nueva
                  </button>
                </div>
                {conversations.length === 0 ? (
                  <p className="agent-alerts-empty">Aún no tienes conversaciones guardadas.</p>
                ) : (
                  <div className="agent-history-list">
                    {conversations.map((conv) => (
                      <div
                        key={conv.id}
                        className={`agent-history-item ${sessionId === conv.id ? "active" : ""}`}
                        onClick={() => handleSelectConversation(conv.id)}
                      >
                        <div className="agent-history-info">
                          <strong>{conv.title}</strong>
                          <span>
                            {conv.message_count} msg(s)
                            {conv.has_summary ? " · Memoria larga" : ""}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="agent-history-del-btn"
                          title="Eliminar conversación"
                          onClick={(e) => handleDeleteConversation(e, conv.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Panel Desplegable de Alertas Proactivas (Nivel 5) */}
            {showAlerts && (
              <div className="agent-alerts-drawer">
                <div className="agent-alerts-drawer-header">
                  <span>Alertas Proactivas ({alerts.length})</span>
                  <button
                    className="agent-scan-btn"
                    onClick={handleScanAlerts}
                    disabled={scanningAlerts}
                  >
                    <RefreshCw size={12} className={scanningAlerts ? "spin" : ""} />
                    {scanningAlerts ? "Escaneando..." : "Escanear"}
                  </button>
                </div>
                {alerts.length === 0 ? (
                  <p className="agent-alerts-empty">No hay alertas pendientes en este momento.</p>
                ) : (
                  <div className="agent-alerts-list">
                    {alerts.map((alert) => (
                      <div key={alert.id} className={`agent-alert-item sev-${alert.severity}`}>
                        <div className="agent-alert-top">
                          <strong>{alert.title}</strong>
                          <button
                            className="agent-alert-resolve-btn"
                            onClick={() => handleResolveAlert(alert.id)}
                          >
                            Resolver
                          </button>
                        </div>
                        <p>{alert.summary}</p>
                        {alert.recommended_action_proposal &&
                          alert.recommended_action_proposal.status === "pending" && (
                            <ActionProposalCard
                              proposal={alert.recommended_action_proposal}
                              onResolved={() => fetchAlerts()}
                            />
                          )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Mensajes */}
            <div className="agent-chat-messages-area">
              {messages.map((msg) => (
                <div key={msg.id} className={`agent-message-wrapper ${msg.sender}`}>
                  <div className="agent-message-bubble">
                    <div>{formatMarkdown(msg.text)}</div>

                    {/* Gráficos dinámicos */}
                    {msg.meta?.charts &&
                      msg.meta.charts.map((chart, idx) => <AgentChart key={idx} chart={chart} />)}

                    {/* Propuestas de Acción Human-in-the-Loop (Nivel 4) */}
                    {msg.meta?.pending_actions && msg.meta.pending_actions.length > 0 && (
                      <div className="agent-proposals-list">
                        {msg.meta.pending_actions.map((prop) => (
                          <ActionProposalCard key={prop.id} proposal={prop} />
                        ))}
                      </div>
                    )}

                    {/* Chips de Navegación */}
                    {msg.meta?.recommended_actions && msg.meta.recommended_actions.length > 0 && (
                      <div className="agent-chat-chips-container">
                        {msg.meta.recommended_actions.map((act, idx) => (
                          <button
                            key={idx}
                            className="agent-action-chip"
                            onClick={() => {
                              if (act.action_route) {
                                navigate(act.action_route);
                                setIsOpen(false);
                              }
                            }}
                          >
                            <Sparkles size={11} style={{ marginRight: 4, display: "inline" }} />
                            {act.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Pregunta de seguimiento */}
                    {msg.meta?.follow_up_question && (
                      <div className="agent-chat-chips-container" style={{ marginTop: 12 }}>
                        <button
                          className="agent-followup-chip"
                          onClick={() => handleSend(msg.meta.follow_up_question)}
                        >
                          <HelpCircle size={10} style={{ marginRight: 4, display: "inline" }} />
                          {msg.meta.follow_up_question}
                        </button>
                      </div>
                    )}

                    {/* Flujo Multi-Agente Jerárquico y Trazabilidad */}
                    {msg.meta?.agents_involved && msg.meta.agents_involved.length > 0 && (
                      <div className="agent-mas-trail">
                        <span className="agent-mas-pill role-sup">Supervisor</span>
                        {msg.meta.agents_involved.map((ag, idx) => (
                          <React.Fragment key={`${ag}-${idx}`}>
                            <span className="agent-mas-arrow">→</span>
                            <span className="agent-mas-pill role-spec">{getShortAgentName(ag)}</span>
                          </React.Fragment>
                        ))}
                        <span className="agent-mas-arrow">→</span>
                        <span className="agent-mas-pill role-synth">Sintetizador</span>
                        {msg.meta.total_latency_ms > 0 && (
                          <span className="agent-mas-latency">{msg.meta.total_latency_ms} ms</span>
                        )}
                      </div>
                    )}

                    {/* Citas Verificables RAG */}
                    {msg.meta?.citations && msg.meta.citations.length > 0 && (
                      <div className="agent-citations-box">
                        <div className="agent-citations-title">
                          <BookOpen size={11} /> Fuentes Institucionales Verificadas ({msg.meta.citations.length})
                        </div>
                        <div className="agent-citations-list">
                          {msg.meta.citations.map((cit, cIdx) => {
                            const citKey = `${msg.id}-${cit.doc_id || cIdx}`;
                            const isExpanded = expandedCitationKey === citKey;
                            return (
                              <div key={citKey} className="agent-citation-item">
                                <button
                                  type="button"
                                  className="agent-citation-pill"
                                  onClick={() =>
                                    setExpandedCitationKey(isExpanded ? null : citKey)
                                  }
                                >
                                  <span>{cit.source}: {cit.title}</span>
                                  <span className="cit-score">{cit.method?.toUpperCase()}</span>
                                </button>
                                {isExpanded && (
                                  <div className="agent-citation-snippet">{cit.snippet}</div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Trazabilidad de herramientas ReAct usadas */}
                    {msg.meta?.tools_used && msg.meta.tools_used.length > 0 && (
                      <div className="agent-tools-trace">
                        <Wrench size={10} />
                        <span>
                          {msg.meta.tools_used.length} herramienta(s): {msg.meta.tools_used.join(", ")}
                        </span>
                      </div>
                    )}
                  </div>

                  {msg.sender === "agent" && msg.canal && (
                    <span className={`agent-specialist-tag tag-${msg.canal.replace("_agent", "")}`}>
                      {getAgentLabel(msg.canal)}
                    </span>
                  )}
                </div>
              ))}

              {isLoading && liveStream && (
                <div className="agent-message-wrapper agent">
                  <div className="agent-live-stream-card">
                    <div className="live-stream-header">
                      <div className="live-stream-status">
                        <Loader2 size={14} className="live-spin" />
                        <span>{liveStream.statusText}</span>
                      </div>
                      <button
                        type="button"
                        className="live-stop-btn"
                        onClick={handleStopStream}
                        title="Detener generación"
                      >
                        <StopCircle size={13} /> Detener
                      </button>
                    </div>

                    {liveStream.reasoning && (
                      <div className="live-reasoning-note">{liveStream.reasoning}</div>
                    )}

                    <div className="live-steps-list">
                      {liveStream.steps.map((step) => (
                        <div key={step.id} className={`live-step-row status-${step.status}`}>
                          <div className="live-step-main">
                            {step.status === "done" ? (
                              <CheckCircle2 size={13} className="live-icon-done" />
                            ) : (
                              <Loader2 size={13} className="live-spin live-icon-run" />
                            )}
                            <strong>{step.label}</strong>
                            {step.duration_ms > 0 && (
                              <span className="live-step-ms">{step.duration_ms} ms</span>
                            )}
                          </div>
                          {step.detail && <div className="live-step-detail">{step.detail}</div>}
                          {step.tools && step.tools.length > 0 && (
                            <div className="live-tools-row">
                              {step.tools.map((tool, idx) => (
                                <span key={`${tool.name}-${idx}`} className={`live-tool-chip ${tool.status}`}>
                                  <Wrench size={10} /> {tool.name}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {isLoading && !liveStream && (
                <div className="agent-message-wrapper agent">
                  <div className="agent-typing-bubble">
                    <span className="agent-typing-dot"></span>
                    <span className="agent-typing-dot"></span>
                    <span className="agent-typing-dot"></span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <form
              className="agent-chat-input-form"
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
            >
              <textarea
                className="agent-chat-input-field"
                placeholder="Consulta datos o pide ejecutar una acción..."
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                rows={1}
              />
              <button
                type="submit"
                className="agent-chat-send-btn"
                disabled={isLoading || !inputValue.trim()}
              >
                <Send size={18} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default AgentChatWidget;
