import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { loginUser, getCurrentUser } from "../services/authService";
import { API_URL } from "../services/api";
import "./Login.css";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Mail,
  Lock,
  AlertCircle,
  Loader
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

function Login() {
  const navigate = useNavigate();

  // ─── LOGIN STATE ───────────────────────────────────────
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPwd, setShowLoginPwd] = useState(false);

  // ─── UI STATE ──────────────────────────────────────────
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState("");

  const emailValid = (e) => /\S+@\S+\.\S+/.test(e);

  // ─── SOCIAL LOGIN ──────────────────────────────────────
  const handleSocialLogin = (provider) => {
    window.location.href = `${API_URL}/accounts/${provider}/login/?process=login`;
  };

  // ─── LOGIN SUBMIT ──────────────────────────────────────
  const handleLogin = async (e) => {
    e.preventDefault();
    setServerError("");

    if (!loginEmail || !loginPassword) {
      setServerError("Completa todos los campos");
      return;
    }
    if (!emailValid(loginEmail)) {
      setServerError("Ingresa un correo electrónico válido");
      return;
    }

    setLoading(true);
    const data = await loginUser(loginEmail, loginPassword);

    if (data.access) {
      localStorage.setItem("token", data.access);
      
      // Fetch user data right after login to store role and permissions
      const userMe = await getCurrentUser(data.access);
      if (userMe) {
        localStorage.setItem("userRole", userMe.role?.name || "");
        localStorage.setItem("userPermissions", JSON.stringify(userMe.permissions || []));
      } else {
        localStorage.setItem("userRole", "");
        localStorage.setItem("userPermissions", "[]"); // Fallback
      }

      setLoading(false);
      window.dispatchEvent(new Event("storage"));
      
      // Route based on permissions
      const userPermissions = userMe?.permissions || [];
      if (userPermissions.includes("view_admin_dashboard")) {
        navigate("/dashboard");
      } else {
        navigate("/profile");
      }
    } else {
      setLoading(false);
      setServerError(data.error || "Credenciales incorrectas");
    }
  };

  return (
    <div className="login-wrapper">
      {/* ═══ PANEL IZQUIERDO (DISEÑO) ═══ */}
      <div className="login-left">
        <div className="login-overlay">
          <div className="overlay-logo">UF</div>
          <h1>¡Bienvenido de nuevo!</h1>
          <p>
            Inicia sesión para continuar colaborando y apoyando las campañas de la Fundación Unifranz.
          </p>
          <div className="overlay-footer-text">¿No tienes cuenta todavía?</div>
          <button className="switch-btn" onClick={() => navigate("/register")}>
            Registrar cuenta
          </button>
        </div>
      </div>

      {/* ═══ PANEL DERECHO (FORMULARIO) ═══ */}
      <div className="login-right">
        <button className="back-home" onClick={() => navigate("/")}>
          <ArrowLeft size={17} />
          Volver al inicio
        </button>

        <div className="form-container">
          <form className="form login-form" onSubmit={handleLogin} noValidate>
            <h2>Iniciar sesión</h2>
            <p className="login-subtitle">Accede a tu panel de gestión</p>

            {/* Social Auth */}
            <div className="social-login">
              <button type="button" className="social-btn google" onClick={() => handleSocialLogin("google")}>
                <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/google/google-original.svg" alt="Google" />
                Continuar con Google
              </button>
              <button type="button" className="social-btn facebook" onClick={() => handleSocialLogin("facebook")}>
                <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/facebook/facebook-original.svg" alt="Facebook" />
                Continuar con Facebook
              </button>
            </div>

            <div className="divider"><span>o con tu cuenta</span></div>

            {/* Error alerts */}
            <AnimatePresence>
              {serverError && (
                <motion.div
                  className="alert alert-error"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                >
                  <AlertCircle size={15} />
                  {serverError}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Email input */}
            <div className="input-group">
              <Mail size={16} className="input-icon" />
              <input
                type="email"
                placeholder="Correo electrónico"
                value={loginEmail}
                onChange={(e) => { setLoginEmail(e.target.value); setServerError(""); }}
                autoComplete="email"
              />
            </div>

            {/* Password input */}
            <div className="input-group">
              <Lock size={16} className="input-icon" />
              <input
                type={showLoginPwd ? "text" : "password"}
                placeholder="Contraseña"
                value={loginPassword}
                onChange={(e) => { setLoginPassword(e.target.value); setServerError(""); }}
                autoComplete="current-password"
              />
              <button type="button" className="eye-btn" onClick={() => setShowLoginPwd(!showLoginPwd)}>
                {showLoginPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            <button type="submit" className="submit-btn" disabled={loading}>
              {loading ? <Loader size={18} className="spin" /> : "Ingresar"}
            </button>

            <p className="form-footer">
              ¿Sin cuenta?{" "}
              <button type="button" className="link-btn" onClick={() => navigate("/register")}>
                Regístrate gratis
              </button>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}

export default Login;