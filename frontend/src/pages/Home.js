import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Rocket, LayoutDashboard, Heart, Users, Star, ArrowRight, ChevronDown, Globe, Shield, Zap, HandHelping } from "lucide-react";
import "./home.css";
import Navbar from "../components/Navbar";
import { motion, AnimatePresence } from "framer-motion";
import InteractiveBackground from "../components/InteractiveBackground";

const images = [
  "https://images.unsplash.com/photo-1593113630400-ea4288922497?w=800&q=80",
  "https://images.unsplash.com/photo-1559027615-cd4628902d4a?w=800&q=80",
  "https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?w=800&q=80"
];

// Componente Contador animado
const Counter = ({ value, suffix = "" }) => {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let start = 0;
    const end = value;
    const interval = setInterval(() => {
      start += Math.ceil(end / 50);
      if (start >= end) { start = end; clearInterval(interval); }
      setCount(start);
    }, 25);
    return () => clearInterval(interval);
  }, [value]);

  return (
    <motion.span
      initial={{ scale: 0.5, opacity: 0 }}
      whileInView={{ scale: 1, opacity: 1 }}
      viewport={{ once: true }}
      className="counter-value"
    >
      +{count}{suffix}
    </motion.span>
  );
};

// Hero Image con paralaje
function HeroImage() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setIndex((prev) => (prev + 1) % images.length);
    }, 4500);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="hero-image">
      <AnimatePresence mode="wait">
        <motion.img
          key={index}
          src={images[index]}
          alt="Voluntariado Unifranz"
          initial={{ opacity: 0, scale: 1.08 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.9, ease: "easeInOut" }}
          className="hero-img"
        />
      </AnimatePresence>
      {/* Badge flotante */}
      <motion.div
        className="hero-badge"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1, duration: 0.6 }}
      >
        <Heart size={14} fill="#ef4444" color="#ef4444" />
        <span>+500 vidas impactadas</span>
      </motion.div>
      {/* Indicadores de slide */}
      <div className="slide-dots">
        {images.map((_, i) => (
          <button
            key={i}
            className={`slide-dot ${i === index ? "active" : ""}`}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>
    </div>
  );
}

// Tarjeta de característica
const FeatureCard = ({ icon, title, description, color, delay }) => (
  <motion.div
    className="feature-card"
    initial={{ opacity: 0, y: 40 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true }}
    transition={{ duration: 0.6, delay }}
    whileHover={{ y: -8 }}
  >
    <div className="feature-icon" style={{ background: color }}>
      {icon}
    </div>
    <h3>{title}</h3>
    <p>{description}</p>
  </motion.div>
);

// Paso del proceso
const StepCard = ({ number, title, description, delay }) => (
  <motion.div
    className="step-card"
    initial={{ opacity: 0, x: -30 }}
    whileInView={{ opacity: 1, x: 0 }}
    viewport={{ once: true }}
    transition={{ duration: 0.6, delay }}
  >
    <div className="step-number">{number}</div>
    <div className="step-content">
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  </motion.div>
);

function Home() {
  const [isLogged, setIsLogged] = useState(false);

  useEffect(() => {
    const checkAuth = () => setIsLogged(!!localStorage.getItem("token"));
    checkAuth();
    window.addEventListener("storage", checkAuth);
    return () => window.removeEventListener("storage", checkAuth);
  }, []);

  useEffect(() => {
    if (window.location.hash) {
      const id = window.location.hash.substring(1);
      const element = document.getElementById(id);
      if (element) {
        setTimeout(() => {
          element.scrollIntoView({ behavior: "smooth" });
        }, 250);
      }
    }
  }, []);

  return (
    <div className="home">
      <InteractiveBackground />
      <Navbar />

      {/* ═══════════════════ HERO ═══════════════════ */}
      <section className="hero" id="inicio">
        <div className="hero-content">
          <motion.div
            className="hero-eyebrow"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <span className="eyebrow-dot" />
            Fundación Unifranz · Bolivia
          </motion.div>

          <motion.h1
            className="hero-title"
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.1 }}
          >
            Conectamos{" "}
            <span className="title-highlight">personas</span>
            {" "}que quieren{" "}
            <span className="title-highlight-pink">ayudar</span>
          </motion.h1>

          <motion.p
            className="hero-description"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.2 }}
          >
            Plataforma digital para gestión de donaciones y voluntariado que apoya
            a comunidades vulnerables. Dona, participa y genera impacto real en Bolivia.
          </motion.p>

          <motion.div
            className="hero-buttons"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.3 }}
          >
            {isLogged ? (
              <Link to="/dashboard" className="btn-primary">
                <LayoutDashboard size={18} />
                Ir a mi panel
              </Link>
            ) : (
              <Link to="/login" className="btn-primary">
                <Rocket size={18} />
                Empezar ahora
              </Link>
            )}
            <a href="#como-funciona" className="btn-secondary">
              Cómo funciona
              <ChevronDown size={16} />
            </a>
            <Link to="/request-help" className="btn-outline-help">
              <HandHelping size={18} />
              Solicitar Ayuda
            </Link>
          </motion.div>

          {/* Mini stats */}
          <motion.div
            className="hero-stats"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.7 }}
          >
            {[
              { val: "500", label: "Donaciones" },
              { val: "200", label: "Voluntarios" },
              { val: "50", label: "Comunidades" },
            ].map((s, i) => (
              <div key={i} className="mini-stat">
                <strong>+{s.val}</strong>
                <span>{s.label}</span>
              </div>
            ))}
          </motion.div>
        </div>

        <HeroImage />
      </section>

      {/* ═══════════════════ FEATURES ═══════════════════ */}
      <section className="features" id="nosotros">
        <motion.div
          className="section-header"
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <span className="section-tag">¿Qué hacemos?</span>
          <h2>Todo lo que necesitas para <br /><span className="highlight-teal">generar impacto</span></h2>
          <p>Una plataforma integral que conecta donantes, voluntarios y comunidades que necesitan apoyo.</p>
        </motion.div>

        <div className="features-grid">
          <FeatureCard
            icon={<Heart size={26} color="white" />}
            title="Donaciones Seguras"
            description="Sistema transparente para canalizar donaciones monetarias y materiales hacia quienes más lo necesitan."
            color="linear-gradient(135deg, #ef4444, #dc2626)"
            delay={0}
          />
          <FeatureCard
            icon={<Users size={26} color="white" />}
            title="Red de Voluntarios"
            description="Conectamos personas dispuestas a donar su tiempo y habilidades con causas que realmente importan."
            color="linear-gradient(135deg, #14b8a6, #0f9f90)"
            delay={0.1}
          />
          <FeatureCard
            icon={<Globe size={26} color="white" />}
            title="Campañas Sociales"
            description="Herramientas para crear y gestionar campañas de ayuda con metas claras y seguimiento en tiempo real."
            color="linear-gradient(135deg, #3b82f6, #1d4ed8)"
            delay={0.2}
          />
          <FeatureCard
            icon={<Shield size={26} color="white" />}
            title="Transparencia Total"
            description="Cada donación y actividad es registrada y trazable. Reportes ejecutivos disponibles en PDF."
            color="linear-gradient(135deg, #8b5cf6, #6d28d9)"
            delay={0.3}
          />
          <FeatureCard
            icon={<Zap size={26} color="white" />}
            title="Gestión Eficiente"
            description="Panel de administración completo para coordinar actividades, usuarios, roles y métricas en un solo lugar."
            color="linear-gradient(135deg, #f59e0b, #d97706)"
            delay={0.4}
          />
          <FeatureCard
            icon={<Star size={26} color="white" />}
            title="Impacto Medible"
            description="Visualiza el impacto real de cada contribución con estadísticas detalladas y análisis de resultados."
            color="linear-gradient(135deg, #ec4899, #db2777)"
            delay={0.5}
          />
        </div>
      </section>

      {/* ═══════════════════ CÓMO FUNCIONA ═══════════════════ */}
      <section className="how-section" id="como-funciona">
        <div className="how-inner">
          <motion.div
            className="how-text"
            initial={{ opacity: 0, x: -40 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
          >
            <span className="section-tag">Proceso simple</span>
            <h2>Tres pasos para <span className="highlight-teal">hacer la diferencia</span></h2>
            <p>Diseñamos el proceso más sencillo para que puedas contribuir desde el primer día, sin complicaciones.</p>

            <div className="steps-list">
              <StepCard
                number="01"
                title="Regístrate gratis"
                description="Crea tu cuenta en minutos con tu email o red social. Sin tarifas, sin compromisos."
                delay={0.1}
              />
              <StepCard
                number="02"
                title="Elige cómo ayudar"
                description="Dona recursos, aplica como voluntario o crea una campaña para una causa que te importe."
                delay={0.2}
              />
              <StepCard
                number="03"
                title="Genera impacto real"
                description="Observa cómo tu contribución transforma vidas. Recibe reportes del progreso en tiempo real."
                delay={0.3}
              />
            </div>
          </motion.div>

          <motion.div
            className="how-visual"
            initial={{ opacity: 0, x: 40 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
          >
            <div className="how-card">
              <div className="how-card-header">
                <div className="how-avatar">UF</div>
                <div>
                  <strong>Fundación Unifranz</strong>
                  <span>Bolivia · Activo</span>
                </div>
                <span className="live-badge">● En vivo</span>
              </div>
              <div className="how-progress-list">
                {[
                  { label: "Campaña Alimentaria", pct: 78, color: "#14b8a6" },
                  { label: "Útiles Escolares", pct: 92, color: "#3b82f6" },
                  { label: "Refugio Temporal", pct: 45, color: "#ec4899" },
                ].map((item, i) => (
                  <div key={i} className="progress-item">
                    <div className="progress-label">
                      <span>{item.label}</span>
                      <strong>{item.pct}%</strong>
                    </div>
                    <div className="progress-bar-bg">
                      <motion.div
                        className="progress-bar-fill"
                        style={{ background: item.color }}
                        initial={{ width: 0 }}
                        whileInView={{ width: `${item.pct}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 1, delay: i * 0.2 }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="how-card-footer">
                <span>🎯 3 campañas activas esta semana</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ═══════════════════ IMPACTO ═══════════════════ */}
      <section className="impact-section" id="impacto">
        <motion.div
          className="section-header light"
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <span className="section-tag light">Nuestros números</span>
          <h2>El impacto que hemos <span className="highlight-white">generado juntos</span></h2>
        </motion.div>

        <div className="impact-grid">
          {[
            { value: 500, label: "Donaciones realizadas", icon: <Heart size={28} color="#ef4444" fill="#ef4444" /> },
            { value: 200, label: "Voluntarios activos", icon: <Users size={28} color="#14b8a6" /> },
            { value: 50, label: "Comunidades apoyadas", icon: <Globe size={28} color="#3b82f6" /> },
            { value: 1200, label: "Familias beneficiadas", icon: <Star size={28} color="#f59e0b" /> },
          ].map((stat, i) => (
            <motion.div
              key={i}
              className="impact-card"
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              whileHover={{ scale: 1.04 }}
            >
              <div className="impact-icon">{stat.icon}</div>
              <Counter value={stat.value} />
              <p>{stat.label}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ═══════════════════ CTA ═══════════════════ */}
      <section className="cta-section">
        <motion.div
          className="cta-inner"
          initial={{ opacity: 0, scale: 0.95 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
        >
          <span className="section-tag">Únete hoy</span>
          <h2>Sé parte del cambio que<br />Bolivia necesita</h2>
          <p>Más de 200 voluntarios ya están generando impacto. Tu lugar está aquí.</p>
          <div className="cta-buttons">
            {isLogged ? (
              <Link to="/dashboard" className="btn-primary-lg">
                <LayoutDashboard size={20} />
                Ir a mi panel
              </Link>
            ) : (
              <Link to="/login" className="btn-primary-lg">
                <Rocket size={20} />
                Crear cuenta gratis
              </Link>
            )}
            <Link to="/explore-campaigns" className="btn-outline-lg">
              Ver campañas
              <ArrowRight size={18} />
            </Link>
            <Link to="/request-help" className="btn-secondary-lg" style={{ background: '#0d9488', color: 'white', border: 'none' }}>
              <HandHelping size={20} />
              Solicitar Ayuda
            </Link>
          </div>
        </motion.div>
      </section>

      {/* ═══════════════════ FOOTER ═══════════════════ */}
      <footer className="footer-section" id="contacto">
        <div className="footer-inner">
          <div className="footer-brand">
            <div className="footer-logo">UF</div>
            <h3>Fundación Unifranz</h3>
            <p>Conectando personas, transformando vidas en Bolivia desde 2024.</p>
            <div className="footer-socials">
              {["FB", "TW", "IG", "LI"].map(s => (
                <span key={s} className="social-badge">{s}</span>
              ))}
            </div>
          </div>

          <div className="footer-col">
            <h4>Plataforma</h4>
            <ul>
              <li><a href="/">Inicio</a></li>
              <li><a href="/explore-campaigns">Campañas</a></li>
              <li><a href="/volunteers">Voluntarios</a></li>
              <li><a href="/login">Ingresar</a></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Organización</h4>
            <ul>
              <li><a href="#nosotros">Sobre nosotros</a></li>
              <li><a href="#impacto">Impacto</a></li>
              <li><a href="#como-funciona">Cómo funciona</a></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Contacto</h4>
            <ul>
              <li><a href="mailto:contacto@fundacion.org">contacto@fundacion.org</a></li>
              <li><span>La Paz, Bolivia</span></li>
              <li><span>Lun–Vie · 9am–6pm</span></li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© 2024 Fundación Unifranz · Todos los derechos reservados.</p>
          <p>Hecho con <Heart size={12} fill="#ef4444" color="#ef4444" /> para Bolivia</p>
        </div>
      </footer>
    </div>
  );
}

export default Home;