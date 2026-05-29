import React, { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  MapPin,
  User,
  FileText,
  Upload,
  X,
  Clock,
  ListTodo,
  Home,
  Heart,
  AlertTriangle,
  CheckCircle,
  Camera,
  Calendar,
  DollarSign,
  Navigation,
  Users,
  ThumbsUp,
  ThumbsDown,
  Sliders,
  ChevronRight,
  ChevronLeft,
  Package,
  Info
} from "lucide-react";
import Navbar from "../../components/Navbar";
import helpRequestService from "../../services/helpRequestService";
import { toast, Toaster } from "react-hot-toast";
import "./AssignedVerifications.css";

const VULNERABLE_GROUPS = [
  { key: "children", label: "Niños / Menores de edad", icon: "👶" },
  { key: "elderly", label: "Adultos Mayores", icon: "👴" },
  { key: "disabled", label: "Personas con Discapacidad", icon: "♿" },
  { key: "chronically_ill", label: "Enfermos Crónicos", icon: "🏥" },
  { key: "pregnant", label: "Mujeres Embarazadas", icon: "🤰" },
  { key: "single_parent", label: "Familia Monoparental", icon: "👪" },
];

const FORM_SECTIONS = [
  { id: 0, label: "Beneficiario", icon: User },
  { id: 1, label: "Condiciones", icon: Home },
  { id: 2, label: "Evaluación", icon: ShieldCheck },
  { id: 3, label: "Evidencia", icon: Camera },
];

function AssignedVerifications({ isEmbed = false }) {
  const navigate = useNavigate();
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);

  // Report Form state
  const [selectedReq, setSelectedReq] = useState(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [formStep, setFormStep] = useState(0);

  // Section 1 - Beneficiary info
  const [whoReceives, setWhoReceives] = useState("");
  const [whereIsIt, setWhereIsIt] = useState("");
  const [visitDate, setVisitDate] = useState(new Date().toISOString().split("T")[0]);
  const [visitTime, setVisitTime] = useState(new Date().toTimeString().slice(0, 5));
  const [geoLocation, setGeoLocation] = useState("");

  // Section 2 - Home conditions
  const [householdSize, setHouseholdSize] = useState("");
  const [vulnerableGroups, setVulnerableGroups] = useState([]);
  const [livingConditions, setLivingConditions] = useState("");
  const [availableResources, setAvailableResources] = useState("");

  // Section 3 - Evaluation
  const [whyDonate, setWhyDonate] = useState("");
  const [isGenuine, setIsGenuine] = useState(true);
  const [urgencyLevel, setUrgencyLevel] = useState("medium");
  const [recommendation, setRecommendation] = useState("approve");
  const [estimatedValue, setEstimatedValue] = useState("");
  const [notes, setNotes] = useState("");

  // Section 4 - Photos
  const [photos, setPhotos] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState(null);
  const dropRef = useRef(null);

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isEmbed) {
      let perms = [];
      try {
        perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
      } catch (e) {
        perms = [];
      }
      if (!perms.includes("verify_help_request")) {
        toast.error("No tienes permisos para acceder a este módulo");
        navigate("/profile");
        return;
      }
    }
    loadAssignments();
  }, [navigate, isEmbed]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadAssignments = async () => {
    setLoading(true);
    try {
      const data = await helpRequestService.getMyRequests();
      const assigned = data.filter((r) => r.status === "assigned");
      setAssignments(assigned);
    } catch (err) {
      console.error(err);
      toast.error("Error al cargar las asignaciones de verificación");
    } finally {
      setLoading(false);
    }
  };

  const openReportModal = (req) => {
    setSelectedReq(req);
    setFormStep(0);
    setWhoReceives("");
    setWhereIsIt(`${req.ciudad}, ${req.direccion}`);
    setVisitDate(new Date().toISOString().split("T")[0]);
    setVisitTime(new Date().toTimeString().slice(0, 5));
    setGeoLocation("");
    setHouseholdSize("");
    setVulnerableGroups([]);
    setLivingConditions("");
    setAvailableResources("");
    setWhyDonate("");
    setIsGenuine(true);
    setUrgencyLevel("medium");
    setRecommendation("approve");
    setEstimatedValue("");
    setNotes("");
    setPhotos([]);
    setShowReportModal(true);
    // Lock page scroll when modal is open
    document.body.style.overflow = "hidden";
  };

  const closeReportModal = () => {
    setShowReportModal(false);
    // Restore page scroll
    document.body.style.overflow = "";
  };

  const toggleVulnerableGroup = (key) => {
    setVulnerableGroups((prev) =>
      prev.includes(key) ? prev.filter((g) => g !== key) : [...prev, key]
    );
  };

  // Drag & Drop handlers
  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = () => setIsDragging(false);
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
    setPhotos((prev) => [...prev, ...files]);
  };

  const handlePhotoChange = (e) => {
    const files = Array.from(e.target.files);
    setPhotos((prev) => [...prev, ...files]);
  };

  const removePhoto = (index) => {
    setPhotos((prev) => prev.filter((_, i) => i !== index));
  };

  const canGoNext = () => {
    if (formStep === 0) return whoReceives.trim() && whereIsIt.trim();
    if (formStep === 1) return true; // all optional
    if (formStep === 2) return whyDonate.trim();
    return true;
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    if (!whoReceives.trim() || !whereIsIt.trim() || !whyDonate.trim()) {
      toast.error("Todos los campos obligatorios (*) son requeridos");
      return;
    }

    setSubmitting(true);
    const formData = new FormData();
    formData.append("who_receives", whoReceives);
    formData.append("where_is_it", whereIsIt);
    formData.append("why_donate", whyDonate);
    formData.append("is_verified_genuine", isGenuine.toString());
    formData.append("recommendation", recommendation);
    formData.append("notes", notes);
    formData.append("urgency_level", urgencyLevel);
    if (householdSize) formData.append("household_size", householdSize);
    formData.append("vulnerable_groups", JSON.stringify(vulnerableGroups));
    formData.append("living_conditions", livingConditions);
    formData.append("available_resources", availableResources);
    if (estimatedValue) formData.append("estimated_donation_value", estimatedValue);
    formData.append("visit_date", visitDate);
    formData.append("visit_time", visitTime);
    formData.append("geo_location", geoLocation);

    photos.forEach((file) => {
      formData.append("photos", file);
    });

    try {
      await helpRequestService.submitVerificationReport(selectedReq.id, formData);
      toast.success("¡Reporte de verificación enviado con éxito!");
      closeReportModal();
      loadAssignments();
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.error || "Error al enviar el reporte");
    } finally {
      setSubmitting(false);
    }
  };

  const urgencyColors = {
    low: { bg: "#dcfce7", text: "#166534", label: "Baja" },
    medium: { bg: "#fef9c3", text: "#854d0e", label: "Media" },
    high: { bg: "#ffedd5", text: "#9a3412", label: "Alta" },
    critical: { bg: "#fee2e2", text: "#991b1b", label: "Crítica" },
  };

  const recommendationOptions = [
    { value: "approve", label: "Aprobar Solicitud", icon: ThumbsUp, color: "#16a34a" },
    { value: "adjust", label: "Aprobar con Ajustes", icon: Sliders, color: "#d97706" },
    { value: "reject", label: "Rechazar Solicitud", icon: ThumbsDown, color: "#dc2626" },
  ];

  return (
    <div className={isEmbed ? "verifier-embed" : "verifier-page"}>
      {!isEmbed && <Navbar />}
      {!isEmbed && <Toaster position="top-right" />}

      <div className={isEmbed ? "verifier-embed-container" : "verifier-container"}>
        {!isEmbed && (
          <header className="verifier-header">
            <ShieldCheck size={36} className="header-icon" />
            <div>
              <h1>Mis Visitas de Verificación</h1>
              <p>Listado de solicitudes de ayuda asignadas para inspección en terreno.</p>
            </div>
          </header>
        )}

        {loading ? (
          <div className="loading-box">
            <div className="spin-ring" />
            <p>Cargando asignaciones...</p>
          </div>
        ) : assignments.length === 0 ? (
          <div className="empty-box">
            <ListTodo size={52} />
            <h3>No tienes visitas de verificación pendientes</h3>
            <p>Cuando el coordinador te asigne un caso, aparecerá aquí.</p>
          </div>
        ) : (
          <div className="assignments-grid">
            {assignments.map((req) => (
              <div key={req.id} className="assignment-card">
                <div className="card-header">
                  <span className="type-badge">
                    <Package size={12} /> {req.request_type_display}
                  </span>
                  <span className="status-badge assigned">Por Verificar</span>
                </div>

                <div className="card-body">
                  <h2>{req.title}</h2>
                  <p className="description">{req.description}</p>

                  <div className="info-block">
                    <p>
                      <User size={15} />
                      <strong>Contacto:</strong> {req.contact_name} — {req.contact_phone}
                    </p>
                    <p>
                      <MapPin size={15} />
                      <strong>Ubicación:</strong> {req.ciudad}, {req.direccion}
                    </p>
                    <p>
                      <Clock size={15} />
                      <strong>Registrado:</strong>{" "}
                      {new Date(req.created_at).toLocaleDateString("es-ES", {
                        day: "2-digit", month: "long", year: "numeric",
                      })}
                    </p>
                  </div>

                  {req.items && req.items.length > 0 && (
                    <div className="items-needed">
                      <strong>
                        <Package size={13} /> Artículos Solicitados
                      </strong>
                      <ul>
                        {req.items.map((item) => (
                          <li key={item.id}>
                            {item.item_name}{" "}
                            <span className="item-qty">×{item.quantity} {item.unit}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="card-footer">
                  <button
                    className="btn-start-report"
                    onClick={() => openReportModal(req)}
                  >
                    <FileText size={17} /> Realizar Reporte de Visita
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── MODAL DE REPORTE ───────────────────────────── */}
      {showReportModal && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) closeReportModal(); }}>
          <div className="modal-content-report">
            {/* Header */}
            <div className="modal-top-bar">
              <div className="modal-top-left">
                <ShieldCheck size={22} className="modal-top-icon" />
                <div>
                  <h2>Reporte de Verificación</h2>
                  <p className="modal-case-subtitle">Caso: <strong>{selectedReq?.title}</strong></p>
                </div>
              </div>
              <button className="close-btn" onClick={closeReportModal}>
                <X size={20} />
              </button>
            </div>

            {/* Step progress bar */}
            <div className="step-progress-bar">
              {FORM_SECTIONS.map((s, idx) => {
                const Icon = s.icon;
                return (
                  <React.Fragment key={s.id}>
                    <div
                      className={`step-node ${formStep === idx ? "active" : ""} ${formStep > idx ? "done" : ""}`}
                      onClick={() => formStep > idx && setFormStep(idx)}
                    >
                      {formStep > idx ? <CheckCircle size={14} /> : <Icon size={14} />}
                      <span>{s.label}</span>
                    </div>
                    {idx < FORM_SECTIONS.length - 1 && (
                      <div className={`step-connector ${formStep > idx ? "done" : ""}`} />
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <form onSubmit={handleSubmitReport}>
              <div className="modal-body-scroll">

                {/* ── STEP 0: Beneficiario ── */}
                {formStep === 0 && (
                  <div className="form-section animate-step-in">
                    <div className="section-heading">
                      <User size={18} />
                      <h3>Información del Beneficiario</h3>
                    </div>

                    <div className="form-group">
                      <label>¿Quién recibe la ayuda? <span className="required">*</span></label>
                      <textarea
                        rows="3"
                        placeholder="Nombre completo, relación con la solicitud, número de personas en el hogar que dependen directamente..."
                        value={whoReceives}
                        onChange={(e) => setWhoReceives(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-row-2">
                      <div className="form-group">
                        <label><Calendar size={14} /> Fecha de Visita <span className="required">*</span></label>
                        <input
                          type="date"
                          value={visitDate}
                          onChange={(e) => setVisitDate(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label><Clock size={14} /> Hora de Visita</label>
                        <input
                          type="time"
                          value={visitTime}
                          onChange={(e) => setVisitTime(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label>¿Dónde se encuentra exactamente? <span className="required">*</span></label>
                      <textarea
                        rows="2"
                        placeholder="Descripción física del lugar, referencia para llegar, zona o barrio..."
                        value={whereIsIt}
                        onChange={(e) => setWhereIsIt(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label><Navigation size={14} /> Coordenadas GPS / Referencia de Ubicación</label>
                      <input
                        type="text"
                        placeholder="Ej: -17.3935, -66.1570 o 'Frente al mercado central, Zona Sud'"
                        value={geoLocation}
                        onChange={(e) => setGeoLocation(e.target.value)}
                      />
                      <span className="field-hint"><Info size={11} /> Opcional. Ayuda a otros verificadores a encontrar el lugar.</span>
                    </div>
                  </div>
                )}

                {/* ── STEP 1: Condiciones del Hogar ── */}
                {formStep === 1 && (
                  <div className="form-section animate-step-in">
                    <div className="section-heading">
                      <Home size={18} />
                      <h3>Condiciones del Hogar</h3>
                    </div>

                    <div className="form-row-2">
                      <div className="form-group">
                        <label><Users size={14} /> Personas en el hogar</label>
                        <input
                          type="number"
                          min="1"
                          max="50"
                          placeholder="Ej: 5"
                          value={householdSize}
                          onChange={(e) => setHouseholdSize(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label><DollarSign size={14} /> Valor estimado de ayuda (Bs.)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Ej: 350.00"
                          value={estimatedValue}
                          onChange={(e) => setEstimatedValue(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label><Heart size={14} /> Grupos Vulnerables Identificados</label>
                      <div className="vulnerable-groups-grid">
                        {VULNERABLE_GROUPS.map((g) => (
                          <button
                            key={g.key}
                            type="button"
                            className={`vg-chip ${vulnerableGroups.includes(g.key) ? "selected" : ""}`}
                            onClick={() => toggleVulnerableGroup(g.key)}
                          >
                            <span>{g.icon}</span>
                            {g.label}
                            {vulnerableGroups.includes(g.key) && <CheckCircle size={13} className="vg-check" />}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Condiciones de vida observadas</label>
                      <textarea
                        rows="3"
                        placeholder="Descripción del estado de la vivienda, servicios básicos, higiene, alimentación..."
                        value={livingConditions}
                        onChange={(e) => setLivingConditions(e.target.value)}
                      />
                    </div>

                    <div className="form-group">
                      <label>Recursos disponibles en el hogar</label>
                      <textarea
                        rows="2"
                        placeholder="¿Con qué cuenta ya el beneficiario? Ej: televisor, teléfono, electrodomésticos, vehículo..."
                        value={availableResources}
                        onChange={(e) => setAvailableResources(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {/* ── STEP 2: Evaluación ── */}
                {formStep === 2 && (
                  <div className="form-section animate-step-in">
                    <div className="section-heading">
                      <ShieldCheck size={18} />
                      <h3>Evaluación y Recomendación</h3>
                    </div>

                    <div className="form-group">
                      <label>Justificación de la necesidad <span className="required">*</span></label>
                      <textarea
                        rows="4"
                        placeholder="¿Por qué la fundación debe intervenir? Describa la situación que observó durante la visita..."
                        value={whyDonate}
                        onChange={(e) => setWhyDonate(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label><AlertTriangle size={14} /> Nivel de Urgencia Percibido</label>
                      <div className="urgency-selector">
                        {Object.entries(urgencyColors).map(([key, val]) => (
                          <button
                            key={key}
                            type="button"
                            className={`urgency-btn ${urgencyLevel === key ? "selected" : ""}`}
                            style={urgencyLevel === key ? { background: val.bg, color: val.text, borderColor: val.text } : {}}
                            onClick={() => setUrgencyLevel(key)}
                          >
                            {val.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Recomendación Final <span className="required">*</span></label>
                      <div className="recommendation-cards">
                        {recommendationOptions.map((opt) => {
                          const Icon = opt.icon;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              className={`rec-card ${recommendation === opt.value ? "selected" : ""}`}
                              style={recommendation === opt.value ? { borderColor: opt.color, background: opt.color + "10" } : {}}
                              onClick={() => setRecommendation(opt.value)}
                            >
                              <Icon size={20} style={{ color: opt.color }} />
                              <span style={recommendation === opt.value ? { color: opt.color } : {}}>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="genuine-toggle-row">
                      <label className="toggle-label">
                        <div className={`toggle-switch ${isGenuine ? "on" : "off"}`} onClick={() => setIsGenuine(!isGenuine)}>
                          <div className="toggle-knob" />
                        </div>
                        <span>El caso es <strong>real y legítimo</strong></span>
                      </label>
                    </div>

                    <div className="form-group">
                      <label>Notas / Comentarios Internos</label>
                      <textarea
                        rows="3"
                        placeholder="Observaciones adicionales, riesgos de seguridad, condiciones del entorno, recomendaciones para el coordinador..."
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                {/* ── STEP 3: Fotos ── */}
                {formStep === 3 && (
                  <div className="form-section animate-step-in">
                    <div className="section-heading">
                      <Camera size={18} />
                      <h3>Evidencia Fotográfica</h3>
                    </div>

                    <div
                      ref={dropRef}
                      className={`photo-dropzone-v2 ${isDragging ? "dragging" : ""}`}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                    >
                      <input
                        type="file"
                        id="photos"
                        multiple
                        accept="image/*"
                        onChange={handlePhotoChange}
                        style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }}
                      />
                      <div className="dropzone-inner">
                        <div className="dropzone-icon-wrapper">
                          <Upload size={28} />
                        </div>
                        <p className="dropzone-title">Arrastra tus fotos aquí</p>
                        <p className="dropzone-subtitle">o haz clic para seleccionar archivos</p>
                        <span className="dropzone-hint">PNG, JPG, WEBP — Sin límite de fotos</span>
                      </div>
                    </div>

                    {photos.length > 0 && (
                      <>
                        <div className="photo-count-badge">
                          <Camera size={14} /> {photos.length} foto{photos.length !== 1 ? "s" : ""} seleccionada{photos.length !== 1 ? "s" : ""}
                        </div>
                        <div className="photos-preview-grid">
                          {photos.map((file, idx) => (
                            <div
                              key={idx}
                              className="preview-thumb-lg"
                              onClick={() => setLightboxPhoto(URL.createObjectURL(file))}
                            >
                              <img src={URL.createObjectURL(file)} alt={`preview-${idx}`} />
                              <div className="thumb-overlay">
                                <Camera size={16} />
                              </div>
                              <button
                                type="button"
                                className="remove-photo-btn"
                                onClick={(e) => { e.stopPropagation(); removePhoto(idx); }}
                              >
                                <X size={11} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </>
                    )}

                    {photos.length === 0 && (
                      <div className="photo-tip-box">
                        <Info size={15} />
                        <p>Se recomienda incluir al menos <strong>2-3 fotos</strong> del lugar, condiciones del hogar y de las personas beneficiarias para respaldar el reporte.</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Footer navigation */}
              <div className="modal-footer-nav">
                <div className="nav-left">
                  {formStep > 0 && (
                    <button type="button" className="btn-nav-prev" onClick={() => setFormStep((s) => s - 1)}>
                      <ChevronLeft size={16} /> Anterior
                    </button>
                  )}
                </div>

                <div className="step-dots">
                  {FORM_SECTIONS.map((_, idx) => (
                    <span key={idx} className={`step-dot ${formStep === idx ? "active" : formStep > idx ? "done" : ""}`} />
                  ))}
                </div>

                <div className="nav-right">
                  {formStep < FORM_SECTIONS.length - 1 ? (
                    <button
                      type="button"
                      className="btn-nav-next"
                      disabled={!canGoNext()}
                      onClick={() => setFormStep((s) => s + 1)}
                    >
                      Siguiente <ChevronRight size={16} />
                    </button>
                  ) : (
                    <button type="submit" className="btn-submit-final" disabled={submitting}>
                      {submitting ? (
                        <><div className="mini-spinner" /> Enviando...</>
                      ) : (
                        <><CheckCircle size={16} /> Enviar Reporte</>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightboxPhoto && (
        <div className="lightbox-overlay" onClick={() => setLightboxPhoto(null)}>
          <button className="lightbox-close" onClick={() => setLightboxPhoto(null)}>
            <X size={22} />
          </button>
          <img src={lightboxPhoto} alt="preview ampliada" className="lightbox-img" />
        </div>
      )}
    </div>
  );
}

export default AssignedVerifications;
