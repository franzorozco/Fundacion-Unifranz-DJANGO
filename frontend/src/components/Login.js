import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { loginUser, registerUser, getCurrentUser } from "../services/authService";
import { API_URL } from "../services/api";
import "./Login.css";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  User,
  Mail,
  Lock,
  CheckCircle,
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

  // ─── REGISTER STATE ────────────────────────────────────
  const [regUsername, setRegUsername] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");
  const [showRegPwd, setShowRegPwd] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);

  // ─── UI STATE ──────────────────────────────────────────
  const [isRegister, setIsRegister] = useState(false);
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // ─── VALIDATIONS (live) ────────────────────────────────
  const emailValid = (e) => /\S+@\S+\.\S+/.test(e);
  const passwordStrength = (p) => {
    if (p.length === 0) return null;
    if (p.length < 6) return "weak";
    if (p.length < 10) return "medium";
    return "strong";
  };
  const strength = passwordStrength(isRegister ? regPassword : loginPassword);

  // ─── SOCIAL LOGIN ──────────────────────────────────────
  const handleSocialLogin = (provider) => {
    window.location.href = `${API_URL}/accounts/${provider}/login/?process=login`;
  };

  // ─── TOGGLE ────────────────────────────────────────────
  const toggleForm = () => {
    setIsRegister(!isRegister);
    setServerError("");
    setSuccessMsg("");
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

  // ─── REGISTER SUBMIT ───────────────────────────────────
  const handleRegister = async (e) => {
    e.preventDefault();
    setServerError("");
    setSuccessMsg("");

    if (!regUsername || !regEmail || !regPassword || !regConfirm) {
      setServerError("Completa todos los campos");
      return;
    }
    if (!emailValid(regEmail)) {
      setServerError("Ingresa un correo electrónico válido");
      return;
    }
    if (regPassword.length < 6) {
      setServerError("La contraseña debe tener al menos 6 caracteres");
      return;
    }
    if (regPassword !== regConfirm) {
      setServerError("Las contraseñas no coinciden");
      return;
    }

    setLoading(true);
    const data = await registerUser({
      username: regUsername,
      email: regEmail,
      password: regPassword,
    });
    setLoading(false);

    if (data.error) {
      setServerError(data.error);
    } else {
      setSuccessMsg("¡Cuenta creada! Ahora inicia sesión.");
      setTimeout(() => {
        setIsRegister(false);
        setSuccessMsg("");
        setLoginEmail(regEmail);
      }, 2000);
    }
  };

  return (
    <div className={`login-wrapper ${isRegister ? "active" : ""}`}>

      {/* ═══ PANEL IZQUIERDO ═══ */}
      <div className="login-left">
        <div className="overlay">
          <div className="overlay-logo">UF</div>
          <h1>{isRegister ? "¡Bienvenido!" : "¿Sin cuenta?"}</h1>
          <p>
            {isRegister
              ? "Inicia sesión para acceder a tu panel de gestión"
              : "Crea tu cuenta gratis y empieza a generar impacto"}
          </p>
          <button className="switch-btn" onClick={toggleForm}>
            {isRegister ? "Iniciar sesión" : "Crear cuenta"}
          </button>
        </div>
      </div>

      {/* ═══ PANEL DERECHO ═══ */}
      <div className="login-right">
        <button className="back-home" onClick={() => navigate("/")}>
          <ArrowLeft size={17} />
          Volver al inicio
        </button>

        <div className="form-container">

          {/* ── FORM LOGIN ── */}
          <form
            className={`form login-form ${isRegister ? "hidden" : ""}`}
            onSubmit={handleLogin}
            noValidate
          >
            <h2>Iniciar sesión</h2>
            <p className="login-subtitle">Accede a tu panel de gestión</p>

            {/* Social */}
            <div className="social-login">
              <button type="button" className="social-btn google" onClick={() => handleSocialLogin("google")}>
                <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/google/google-original.svg" alt="" />
                Continuar con Google
              </button>
              <button type="button" className="social-btn facebook" onClick={() => handleSocialLogin("facebook")}>
                <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/facebook/facebook-original.svg" alt="" />
                Continuar con Facebook
              </button>
            </div>

            <div className="divider"><span>o con tu cuenta</span></div>

            {/* Error */}
            <AnimatePresence>
              {serverError && !isRegister && (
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

            {/* Email */}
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

            {/* Password */}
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
              {loading ? <Loader size={18} className="spin" /> : "Entrar"}
            </button>

            <p className="form-footer">
              ¿Sin cuenta?{" "}
              <button type="button" className="link-btn" onClick={toggleForm}>
                Regístrate gratis
              </button>
            </p>
          </form>

          {/* ── FORM REGISTER ── */}
          <form
            className={`form register-form ${isRegister ? "show" : ""}`}
            onSubmit={handleRegister}
            noValidate
          >
            <h2>Crear cuenta</h2>
            <p className="login-subtitle">Únete a la comunidad Unifranz</p>

            {/* Alerts */}
            <AnimatePresence>
              {serverError && isRegister && (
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
              {successMsg && (
                <motion.div
                  className="alert alert-success"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                >
                  <CheckCircle size={15} />
                  {successMsg}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Username */}
            <div className="input-group">
              <User size={16} className="input-icon" />
              <input
                type="text"
                placeholder="Nombre de usuario"
                value={regUsername}
                onChange={(e) => { setRegUsername(e.target.value); setServerError(""); }}
                autoComplete="username"
              />
              {regUsername.length >= 3 && (
                <CheckCircle size={15} className="input-check" />
              )}
            </div>

            {/* Email */}
            <div className="input-group">
              <Mail size={16} className="input-icon" />
              <input
                type="email"
                placeholder="Correo electrónico"
                value={regEmail}
                onChange={(e) => { setRegEmail(e.target.value); setServerError(""); }}
                autoComplete="email"
              />
              {regEmail && emailValid(regEmail) && (
                <CheckCircle size={15} className="input-check" />
              )}
            </div>

            {/* Password */}
            <div className="input-group">
              <Lock size={16} className="input-icon" />
              <input
                type={showRegPwd ? "text" : "password"}
                placeholder="Contraseña (mín. 6 caracteres)"
                value={regPassword}
                onChange={(e) => { setRegPassword(e.target.value); setServerError(""); }}
                autoComplete="new-password"
              />
              <button type="button" className="eye-btn" onClick={() => setShowRegPwd(!showRegPwd)}>
                {showRegPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {/* Strength bar */}
            {regPassword && (
              <div className="strength-bar">
                <div className={`strength-fill ${strength}`} />
                <span className={`strength-label ${strength}`}>
                  {strength === "weak" ? "Contraseña débil" : strength === "medium" ? "Contraseña media" : "Contraseña fuerte"}
                </span>
              </div>
            )}

            {/* Confirm password */}
            <div className="input-group">
              <Lock size={16} className="input-icon" />
              <input
                type={showRegConfirm ? "text" : "password"}
                placeholder="Confirmar contraseña"
                value={regConfirm}
                onChange={(e) => { setRegConfirm(e.target.value); setServerError(""); }}
                autoComplete="new-password"
              />
              <button type="button" className="eye-btn" onClick={() => setShowRegConfirm(!showRegConfirm)}>
                {showRegConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
              {regConfirm && regPassword === regConfirm && (
                <CheckCircle size={15} className="input-check" style={{ right: "40px" }} />
              )}
            </div>

            <button type="submit" className="submit-btn register-submit" disabled={loading}>
              {loading ? <Loader size={18} className="spin" /> : "Crear cuenta gratis"}
            </button>

            <p className="form-footer">
              ¿Ya tienes cuenta?{" "}
              <button type="button" className="link-btn" onClick={toggleForm}>
                Iniciar sesión
              </button>
            </p>
          </form>

        </div>
      </div>
    </div>
  );
}

export default Login;