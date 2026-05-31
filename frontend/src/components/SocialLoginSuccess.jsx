import React, { useEffect, useState } from "react";
import { API_URL } from "../services/api";
import { useNavigate } from "react-router-dom";
import { getCurrentUser } from "../services/authService";
import { AlertCircle, Loader } from "lucide-react";

function SocialLoginSuccess() {
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState(null);

  useEffect(() => {
    fetch(`${API_URL}/api/auth/user/`, {
      method: "GET",
      credentials: "include",
    })
      .then(res => {
        if (!res.ok) throw new Error("No autenticado");
        return fetch(`${API_URL}/social-login-success/`, {
          credentials: "include",
        });
      })
      .then(res => res.json())
      .then(data => {
        if (data.access) {
          localStorage.setItem("token", data.access);

          getCurrentUser(data.access).then(userMe => {
            if (userMe) {
              localStorage.setItem("userRole", userMe.role?.name || "");
              localStorage.setItem("userPermissions", JSON.stringify(userMe.permissions || []));
              
              window.dispatchEvent(new Event("storage"));
              
              if (userMe.permissions?.includes("view_admin_dashboard")) {
                navigate("/dashboard");
              } else {
                navigate("/profile");
              }
            } else {
              window.dispatchEvent(new Event("storage"));
              navigate("/profile");
            }
          });
        } else {
          throw new Error("Token no recibido");
        }
      })
      .catch(err => {
        console.error("Error durante el inicio de sesión:", err.message);
        setErrorMsg(err.message);
      });
  }, [navigate]);

  if (errorMsg) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", justifyContent: "center", alignItems: "center", background: "#f8fafc" }}>
        <div style={{ background: "white", padding: "40px", borderRadius: "16px", boxShadow: "0 4px 20px rgba(0,0,0,0.05)", textAlign: "center", maxWidth: "400px", width: "90%" }}>
          <AlertCircle size={64} style={{ color: "#ef4444", margin: "0 auto 20px auto" }} />
          <h2 style={{ color: "#ef4444", margin: 0 }}>Error de Autenticación</h2>
          <p style={{ color: "#64748b", marginTop: "10px", lineHeight: "1.5" }}>Error durante el inicio de sesión: {errorMsg}</p>
          <button className="primary-btn" onClick={() => navigate("/login")} style={{ marginTop: "24px", width: "100%", justifyContent: "center", background: "var(--primary)" }}>
            Volver a intentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", background: "#f8fafc" }}>
      <Loader size={48} className="spin" style={{ color: "var(--primary)", marginBottom: "20px" }} />
      <p style={{ color: "#64748b", fontSize: "1.1rem" }}>Iniciando sesión...</p>
    </div>
  );
}

export default SocialLoginSuccess;