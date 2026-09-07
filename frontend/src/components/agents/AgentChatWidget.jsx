import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Bot, Send, X, Sparkles, HelpCircle } from "lucide-react";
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
import { sendMessage } from "../../services/agentService";
import "./AgentChatWidget.css";

// Sub-componente para renderizar gráficos de Recharts
const AgentChart = ({ chart }) => {
  const { type, title, labels, series } = chart;
  if (!labels || !series || labels.length === 0) return null;

  // Formatear datos para Recharts
  const data = labels.map((label, index) => ({
    name: label,
    valor: series[index] || 0
  }));

  // Colores para gráficos circulares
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

// Utilidad para parsear markdown simple (negritas y cursivas)
const formatMarkdown = (text) => {
  if (!text) return null;
  
  // Dividimos primero por saltos de línea
  const lines = text.split("\n");
  
  return lines.map((line, lineIndex) => {
    // Si la línea está vacía, retornar un br
    if (line.trim() === "") return <br key={`br-${lineIndex}`} />;
    
    // Parsear viñetas
    let isListItem = false;
    let content = line;
    if (line.trim().startsWith("•") || line.trim().startsWith("- ") || line.trim().startsWith("* ")) {
      isListItem = true;
      content = line.replace(/^[•\-*]\s*/, "");
    }

    // Dividimos por tokens de Markdown
    // Este regex busca texto entre ** (negrita) o texto entre * (cursiva)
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
        <div key={`line-${lineIndex}`} style={{ display: 'flex', marginBottom: '4px' }}>
          <span style={{ marginRight: '8px', color: 'var(--primary)' }}>•</span>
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
  const [sessionId, setSessionId] = useState(null); // ID de conversación dinámico de Django
  
  const navigate = useNavigate();
  const messagesEndRef = useRef(null);

  // Mensaje de bienvenida inicial
  useEffect(() => {
    if (messages.length === 0) {
      setMessages([
        {
          id: "welcome",
          sender: "agent",
          text: "¡Hola! Soy el Asistente Multi-Agente de la Fundación Unifranz. Analizo los datos del sistema en tiempo real y puedo sugerirte recomendaciones operativas.\n\nPrueba preguntándome:\n• *¿Cuántos voluntarios están registrados actualmente?*\n• *¿Cómo van nuestras donaciones y el avance de las campañas?*\n• *¿Hay solicitudes de ayuda pendientes de atención?*\n• *Recomienda voluntarios para la tarea con ID 1*",
          canal: "general_agent",
          meta: {}
        }
      ]);
    }
  }, [messages]);

  // Hacer scroll automático hacia abajo cuando llega un mensaje
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const handleSend = async (textToSend) => {
    const queryText = textToSend || inputValue;
    if (!queryText.trim()) return;

    // Guardar el mensaje del usuario
    const userMessage = {
      id: Date.now().toString(),
      sender: "user",
      text: queryText
    };
    
    setMessages((prev) => [...prev, userMessage]);
    if (!textToSend) setInputValue("");
    setIsLoading(true);

    try {
      // Pasar el sessionId de Django en lugar de una cadena fija
      const data = await sendMessage(queryText, sessionId);
      
      // Guardar el nuevo ID de conversación para mantener la continuidad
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
    } catch (err) {
      console.error(err);
      
      const errorMessage = {
        id: (Date.now() + 1).toString(),
        sender: "agent",
        text: "Lo siento, ocurrió un error de comunicación con el servidor. Por favor verifica que el backend esté encendido.",
        canal: "general_agent",
        meta: {}
      };
      
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const getAgentLabel = (canal) => {
    switch (canal) {
      case "donations_agent":
        return "Especialista en Donaciones";
      case "volunteer_agent":
        return "Especialista en Voluntariado";
      case "campaigns_agent":
        return "Especialista en Campañas";
      case "aid_requests_agent":
        return "Especialista en Solicitudes";
      default:
        return "Asistente General";
    }
  };

  return (
    <>
      {/* Botón flotante para abrir/cerrar */}
      <button 
        className="agent-chat-floating-btn" 
        onClick={() => setIsOpen(!isOpen)}
        title="Pregunta al Asistente IA"
      >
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

      {/* Ventana de chat con Animaciones */}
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
                  <h3>Asistente Unifranz</h3>
                  <p>Sistema Multi-Agente Inteligente</p>
                </div>
              </div>
              <button className="agent-chat-close-btn" onClick={() => setIsOpen(false)}>
                <X size={18} />
              </button>
            </div>

            {/* Mensajes */}
            <div className="agent-chat-messages-area">
              {messages.map((msg) => (
                <div 
                  key={msg.id} 
                  className={`agent-message-wrapper ${msg.sender}`}
                >
                  <div className="agent-message-bubble">
                    {/* Renderizado con parseo de Markdown básico */}
                    <div>
                      {formatMarkdown(msg.text)}
                    </div>
                    
                    {/* Renderizado de gráficos si vienen en la respuesta del agente */}
                    {msg.meta?.charts && msg.meta.charts.map((chart, idx) => (
                      <AgentChart key={idx} chart={chart} />
                    ))}

                    {/* Chips de Recomendaciones y Enlaces Rápidos */}
                    {msg.meta?.recommended_actions && msg.meta.recommended_actions.length > 0 && (
                      <div className="agent-chat-chips-container">
                        {msg.meta.recommended_actions.map((act, idx) => (
                          <button
                            key={idx}
                            className="agent-action-chip"
                            onClick={() => {
                              if (act.action_route) {
                                navigate(act.action_route);
                                setIsOpen(false); // Cerrar chat al navegar
                              }
                            }}
                          >
                            <Sparkles size={11} style={{ marginRight: 4, display: "inline" }} />
                            {act.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Preguntas de seguimiento */}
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
                  </div>
                  
                  {/* Tag del especialista que respondió */}
                  {msg.sender === "agent" && msg.canal && (
                    <span className={`agent-specialist-tag tag-${msg.canal.replace("_agent", "")}`}>
                      {getAgentLabel(msg.canal)}
                    </span>
                  )}
                </div>
              ))}
              
              {/* Burbuja de Escritura cuando está cargando */}
              {isLoading && (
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

            {/* Input de Texto */}
            <form 
              className="agent-chat-input-form"
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
            >
              <textarea
                className="agent-chat-input-field"
                placeholder="Escribe tu consulta aquí..."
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
