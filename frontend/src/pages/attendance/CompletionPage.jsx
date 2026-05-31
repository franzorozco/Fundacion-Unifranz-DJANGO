import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { API_URL } from "../../services/api";
import { CheckCircle, AlertCircle, Loader, Award } from "lucide-react";

export default function CompletionPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState("loading"); // loading, success, error
  const [message, setMessage] = useState("Registrando tu salida y finalizando tarea...");

  useEffect(() => {
    const userToken = localStorage.getItem("token");
    if (!userToken) {
      setStatus("error");
      setMessage("Debes iniciar sesión primero para registrar tu asistencia.");
      return;
    }

    const recordCompletion = async () => {
      try {
        const res = await fetch(`${API_URL}/api/activities/complete/${token}/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${userToken}`,
          },
        });
        
        const text = await res.text();
        let data = {};
        try {
          data = JSON.parse(text);
        } catch (e) {
          throw new Error(`Server no retornó JSON. Estado: ${res.status}. Respuesta: ${text.slice(0, 50)}...`);
        }
        
        if (res.ok) {
          setStatus("success");
          setMessage(data.message || "¡Finalización confirmada exitosamente!");
        } else {
          setStatus("error");
          setMessage(data.error || data.detail || "Error al registrar finalización.");
        }
      } catch (err) {
        setStatus("error");
        setMessage(`Excepción: ${err.message}`);
      }
    };

    recordCompletion();
  }, [token, navigate]);

  return (
    <div style={{ minHeight: "100vh", display: "flex", justifyContent: "center", alignItems: "center", background: "#f8fafc" }}>
      <div style={{ background: "white", padding: "40px", borderRadius: "16px", boxShadow: "0 4px 20px rgba(0,0,0,0.05)", textAlign: "center", maxWidth: "400px", width: "90%" }}>
        {status === "loading" && (
          <>
            <Loader size={48} className="spin" style={{ color: "var(--primary)", margin: "0 auto 20px auto" }} />
            <h2 style={{ color: "#334155", margin: 0 }}>Procesando Asistencia...</h2>
            <p style={{ color: "#64748b", marginTop: "10px" }}>Por favor espera un momento.</p>
          </>
        )}

        {status === "success" && (
          <>
            <Award size={64} style={{ color: "#3b82f6", margin: "0 auto 20px auto" }} />
            <h2 style={{ color: "#1e40af", margin: 0 }}>¡Tarea Completada!</h2>
            <p style={{ color: "#64748b", marginTop: "10px", lineHeight: "1.5" }}>{message}</p>
            <button className="primary-btn" onClick={() => navigate("/my-active-tasks")} style={{ marginTop: "24px", width: "100%", justifyContent: "center" }}>
              Ir a mis tareas
            </button>
          </>
        )}

        {status === "error" && (
          <>
            <AlertCircle size={64} style={{ color: "#ef4444", margin: "0 auto 20px auto" }} />
            <h2 style={{ color: "#ef4444", margin: 0 }}>Acceso Requerido</h2>
            <p style={{ color: "#64748b", marginTop: "10px", lineHeight: "1.5" }}>{message}</p>
            {!localStorage.getItem("token") ? (
              <button className="primary-btn" onClick={() => navigate("/login")} style={{ marginTop: "24px", width: "100%", justifyContent: "center", background: "var(--primary)" }}>
                Iniciar Sesión
              </button>
            ) : (
              <button className="primary-btn" onClick={() => navigate("/explore-campaigns")} style={{ marginTop: "24px", width: "100%", justifyContent: "center", background: "#ef4444" }}>
                Explorar Campañas
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
