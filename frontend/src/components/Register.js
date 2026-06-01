import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { registerUser } from "../services/authService";
import "./Register.css";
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

function Register() {
  const navigate = useNavigate();

  // ─── REGISTER STATE ────────────────────────────────────
  const [regUsername, setRegUsername] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");
  const [showRegPwd, setShowRegPwd] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);

  // ─── UI STATE ──────────────────────────────────────────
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
  const strength = passwordStrength(regPassword);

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
      setSuccessMsg("¡Cuenta creada con éxito! Ahora inicia sesión.");
      setTimeout(() => {
        navigate("/login");
      }, 2000);
    }
  };

  return (
    <div className="register-wrapper">
      {/* ═══ PANEL IZQUIERDO (DISEÑO) ═══ */}
      <div className="register-left">
        <div className="register-overlay">
          <div className="overlay-logo">UF</div>
          <h1>¡Crea tu cuenta!</h1>
          <p>
            Únete como voluntario o participante y forma parte de las actividades transformadoras de la Fundación Unifranz.
          </p>
          <div className="overlay-footer-text">¿Ya tienes una cuenta creada?</div>
          <button className="switch-btn" onClick={() => navigate("/login")}>
            Iniciar sesión
          </button>
        </div>
      </div>

      {/* ═══ PANEL DERECHO (FORMULARIO) ═══ */}
      <div className="register-right">
        <button className="back-home" onClick={() => navigate("/")}>
          <ArrowLeft size={17} />
          Volver al inicio
        </button>

        <div className="form-container">
          <form className="form register-form" onSubmit={handleRegister} noValidate>
            <h2>Crear cuenta</h2>
            <p className="login-subtitle">Únete a la comunidad Unifranz</p>

            {/* Alerts */}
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

            {/* Username input */}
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

            {/* Email input */}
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

            {/* Password input */}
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

            {/* Confirm password input */}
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
              <button type="button" className="link-btn" onClick={() => navigate("/login")}>
                Iniciar sesión
              </button>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}

export default Register;
