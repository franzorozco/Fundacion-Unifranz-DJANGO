import React, { useState, useRef, useEffect } from "react";
import {
  Bot,
  X,
  Send,
  Sparkles,
  ChevronDown,
  Loader2,
  BarChart2,
  Package,
  ClipboardList,
  Users,
  Megaphone,
  Truck,
} from "lucide-react";
import { sendChatMessage } from "../../services/chatbotService";
import "./AdminChatbot.css";

// Quick-action chips shown at start
const QUICK_ACTIONS = [
  { label: "📊 Resumen general",        msg: "estadísticas generales" },
  { label: "💰 Donaciones pendientes",  msg: "donaciones pendientes" },
  { label: "🚚 Recojos pendientes",     msg: "recojos pendientes" },
  { label: "🔴 Tareas urgentes",        msg: "tareas urgentes" },
  { label: "🙋 Solicitudes voluntarios",msg: "solicitudes de voluntariado" },
  { label: "👥 Usuarios registrados",   msg: "usuarios registrados" },
];

function renderMarkdown(text) {
  // Basic **bold** and line-break support
  return text
    .split("\n")
    .map((line, i) => {
      const parts = line.split(/\*\*(.*?)\*\*/g);
      return (
        <span key={i}>
          {parts.map((part, j) =>
            j % 2 === 1 ? <strong key={j}>{part}</strong> : part
          )}
          <br />
        </span>
      );
    });
}

export default function AdminChatbot() {
  const [open, setOpen]       = useState(false);
  const [messages, setMessages] = useState([
    {
      role: "bot",
      text: "👋 ¡Hola! Soy tu **Asistente Administrativo** 🤖\n\nPuedo darte información en tiempo real sobre donaciones, tareas, campañas y más.\n\nEscribe tu pregunta o elige una acción rápida:",
    },
  ]);
  const [input, setInput]     = useState("");
  const [loading, setLoading] = useState(false);
  const [unread, setUnread]   = useState(0);

  const bottomRef  = useRef(null);
  const inputRef   = useRef(null);

  useEffect(() => {
    if (open) {
      setUnread(0);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = async (text) => {
    const msg = (text || input).trim();
    if (!msg || loading) return;

    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: msg }]);
    setLoading(true);

    try {
      const data = await sendChatMessage(msg);
      const botText = data.text || "No pude procesar tu solicitud.";
      setMessages((prev) => [...prev, { role: "bot", text: botText, data: data.data }]);
      if (!open) setUnread((n) => n + 1);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "bot",
          text: "⚠️ Error al conectar con el servidor. Asegúrate de haber iniciado sesión como administrador.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <>
      {/* ── FLOATING BUTTON ── */}
      <button
        className={`acb-fab ${open ? "acb-fab-hide" : ""}`}
        onClick={() => setOpen(true)}
        title="Asistente Administrativo IA"
      >
        <Bot size={26} />
        {unread > 0 && <span className="acb-unread">{unread}</span>}
      </button>

      {/* ── CHAT WINDOW ── */}
      <div className={`acb-window ${open ? "acb-window-open" : ""}`}>
        {/* Header */}
        <div className="acb-header">
          <div className="acb-header-left">
            <div className="acb-avatar">
              <Bot size={20} />
            </div>
            <div>
              <p className="acb-header-title">Asistente Administrativo</p>
              <p className="acb-header-sub">
                <span className="acb-dot" /> IA activa · datos en tiempo real
              </p>
            </div>
          </div>
          <div className="acb-header-right">
            <button
              className="acb-header-btn"
              title="Limpiar conversación"
              onClick={() =>
                setMessages([{
                  role: "bot",
                  text: "👋 ¡Hola de nuevo! ¿En qué puedo ayudarte?\n\nEscribe tu pregunta o elige una acción rápida:",
                }])
              }
            >
              <Sparkles size={15} />
            </button>
            <button className="acb-header-btn" onClick={() => setOpen(false)}>
              <ChevronDown size={18} />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="acb-messages">
          {messages.map((m, i) => (
            <div key={i} className={`acb-msg ${m.role === "user" ? "acb-user" : "acb-bot"}`}>
              {m.role === "bot" && (
                <div className="acb-bot-avatar"><Bot size={14} /></div>
              )}
              <div className={`acb-bubble ${m.role === "user" ? "acb-bubble-user" : "acb-bubble-bot"}`}>
                {renderMarkdown(m.text)}

                {/* Optional data summary cards */}
                {m.data && (
                  <div className="acb-data-cards">
                    {m.data.tasks_open !== undefined && (
                      <div className="acb-data-card">
                        <ClipboardList size={14} />
                        <span>{m.data.tasks_open} tareas</span>
                      </div>
                    )}
                    {m.data.donations_pending !== undefined && (
                      <div className="acb-data-card">
                        <Package size={14} />
                        <span>{m.data.donations_pending} donaciones</span>
                      </div>
                    )}
                    {m.data.users_total !== undefined && (
                      <div className="acb-data-card">
                        <Users size={14} />
                        <span>{m.data.users_total} usuarios</span>
                      </div>
                    )}
                    {m.data.campaigns_active !== undefined && (
                      <div className="acb-data-card">
                        <Megaphone size={14} />
                        <span>{m.data.campaigns_active} campañas</span>
                      </div>
                    )}
                    {m.data.pickup_pending !== undefined && m.data.pickup_pending > 0 && (
                      <div className="acb-data-card acb-card-warn">
                        <Truck size={14} />
                        <span>{m.data.pickup_pending} recojos</span>
                      </div>
                    )}
                    {m.data.money_raised !== undefined && (
                      <div className="acb-data-card acb-card-money">
                        <BarChart2 size={14} />
                        <span>{Number(m.data.money_raised).toLocaleString()} Bs</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* Loading indicator */}
          {loading && (
            <div className="acb-msg acb-bot">
              <div className="acb-bot-avatar"><Bot size={14} /></div>
              <div className="acb-bubble acb-bubble-bot acb-thinking">
                <Loader2 size={14} className="acb-spinner" />
                <span>Consultando datos...</span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Quick Actions */}
        {messages.length <= 2 && !loading && (
          <div className="acb-quick-actions">
            {QUICK_ACTIONS.map((q) => (
              <button key={q.msg} className="acb-chip" onClick={() => send(q.msg)}>
                {q.label}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <div className="acb-input-row">
          <textarea
            ref={inputRef}
            className="acb-input"
            placeholder="Escribe una pregunta..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKey}
            rows={1}
          />
          <button
            className={`acb-send ${input.trim() ? "acb-send-active" : ""}`}
            onClick={() => send()}
            disabled={!input.trim() || loading}
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </>
  );
}
