import React, { useState } from "react";
import { Sparkles, X, Loader2 } from "lucide-react";
import { API_URL } from "../../services/api";
import "./CopilotModal.css";

/**
 * Modal genérico del Agente Copilot
 * @param isOpen {boolean}
 * @param onClose {function}
 * @param contextType {string} "campaign", "task", "announcement", "event", "donation_extraction"
 * @param onGenerate {function} Recibe el JSON generado por el agente
 */
export default function CopilotModal({ isOpen, onClose, contextType, onGenerate }) {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setLoading(true);
    setError(null);

    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_URL}/api/agents/copilot/generate/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ context_type: contextType, prompt }),
      });

      const data = await res.json();
      if (res.ok) {
        onGenerate(data);
        setPrompt("");
        onClose();
      } else {
        setError(data.error || "Error al generar contenido.");
      }
    } catch (e) {
      setError("Error de conexión con el Agente Copilot.");
    } finally {
      setLoading(false);
    }
  };

  const getPlaceholder = () => {
    switch (contextType) {
      case "campaign": return "Ej. Campaña para recolectar útiles escolares en La Paz...";
      case "task": return "Ej. Necesitamos 5 voluntarios para clasificar ropa el sábado por la mañana...";
      case "announcement": return "Ej. Avisar que el evento de mañana se suspende por lluvia y se pasa al domingo...";
      case "event": return "Ej. Taller de capacitación en primeros auxilios el sábado a las 10am...";
      case "donation_extraction": return "Ej. Tengo 3 poleras de niño, 1 caja de juguetes y 5 kilos de arroz...";
      default: return "Describe lo que necesitas generar...";
    }
  };

  return (
    <div className="copilot-modal-overlay">
      <div className="copilot-modal-card">
        <div className="copilot-modal-header">
          <h3 className="copilot-header-title">
            <Sparkles size={24} /> Copilot AI
          </h3>
          <button className="copilot-close-btn" onClick={onClose} disabled={loading}>
            <X size={20} />
          </button>
        </div>

        <div className="copilot-modal-body">
          <label className="copilot-label">¿Qué te gustaría generar?</label>
          <textarea
            className="copilot-textarea"
            placeholder={getPlaceholder()}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={loading}
            autoFocus
          />
          {error && <p style={{ color: "#ef4444", marginTop: "8px", fontSize: "0.9rem" }}>{error}</p>}
        </div>

        <div className="copilot-modal-footer">
          <button className="copilot-btn-cancel" onClick={onClose} disabled={loading}>
            Cancelar
          </button>
          <button
            className="copilot-btn-generate"
            onClick={handleGenerate}
            disabled={loading || !prompt.trim()}
          >
            {loading ? (
              <>
                <Loader2 size={18} className="copilot-spinner" /> Generando...
              </>
            ) : (
              <>
                <Sparkles size={18} /> Generar
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
