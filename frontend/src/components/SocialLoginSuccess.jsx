import React, { useEffect } from "react";
import { API_URL } from "../services/api";
import { useNavigate } from "react-router-dom";
import { getCurrentUser } from "../services/authService";

function SocialLoginSuccess() {
  const navigate = useNavigate();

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
        alert("Error durante el inicio de sesión: " + err.message);
        navigate("/login");
      });
  }, [navigate]);

  return <p>Iniciando sesión...</p>;
}

export default SocialLoginSuccess;