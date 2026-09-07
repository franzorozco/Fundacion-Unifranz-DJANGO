import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "../Sidebar";
import "./RequestsVolunteers.css";
import "../Users.css"; // Heredamos los estilos generales premium y layout offset
import {
  getVolunteerApplications,
  reviewVolunteerApplication,
  scheduleInterview
} from "../../services/volunteerService";
import {
  motion,
  AnimatePresence
} from "framer-motion";
import VolunteerRequestsReportPreviewModal from "../ReportPreviewModal/VolunteerRequestsReportPreviewModal";
import {
  CheckCircle,
  XCircle,
  Clock,
  Eye,
  User,
  FileText,
  X,
  CalendarPlus,
  ClipboardCheck,
  AlertCircle,
  Search,
  FileDown
} from "lucide-react";

function RequestsVolunteers() {
  const navigate = useNavigate();
  const [applications, setApplications] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedApplication, setSelectedApplication] =
    useState(null);

  const [reportModalOpen, setReportModalOpen] = useState(false);

  const [showScheduleModal, setShowScheduleModal] =
    useState(false);

  const [scheduleData, setScheduleData] =
    useState({
      scheduled_date: "",
      scheduled_time: "",
      location: "",
      notes: ""
    });

  const [notification, setNotification] =
    useState({
      show: false,
      type: "success",
      message: ""
    });

  // =====================================================
  // STATUS
  // =====================================================
  const statusLabels = {
    pending: "Pendiente",
    under_review: "En revisión",
    interview_scheduled:
      "Entrevista programada",
    approved: "Aprobado",
    rejected: "Rechazado"
  };

  const statusClass = {
    pending: "pending",
    under_review: "warning",
    interview_scheduled: "pending",
    approved: "accepted",
    rejected: "rejected"
  };

  const statusIcons = {
    pending: <Clock size={14} />,
    under_review: <Eye size={14} />,
    interview_scheduled:
      <Clock size={14} />,
    approved: <CheckCircle size={14} />,
    rejected: <XCircle size={14} />
  };

  // =====================================================
  // LOAD
  // =====================================================
  const loadData = async () => {
    try {
      const res =
        await getVolunteerApplications();
      setApplications(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const showNotification = (
    type,
    message
  ) => {

    setNotification({
      show: true,
      type,
      message
    });

    setTimeout(() => {

      setNotification({
        show: false,
        type: "success",
        message: ""
      });

    }, 3000);
  };

  // =====================================================
  // ACTIONS
  // =====================================================


  const handleReview = async (id) => {

    try {

      await reviewVolunteerApplication(id);

      await loadData();

      setSelectedApplication(null);

      showNotification(
        "success",
        "Solicitud marcada en revisión"
      );

    } catch (err) {

      console.error(err);

      showNotification(
        "error",
        "Error al actualizar solicitud"
      );
    }
  };

  // =====================================================
  // FILTER
  // =====================================================
  const filtered = applications.filter((a) => {
    const fullText = `
      ${a.nombre}
      ${a.apellido}
      ${a.username}
      ${a.user_email}
      ${a.ci}
    `.toLowerCase();

    return fullText.includes(
      search.toLowerCase()
    );
  });

  return (
    <div className="layout">
      <Sidebar />
      <div className="users-container">
        {/* HEADER */}
      <div className="users-header">

        <div>
          <h1>
            Solicitudes de Voluntariado
          </h1>

          <p className="subtitle">
            Administración de postulaciones y verificaciones de candidatos
          </p>
        </div>

        <div style={{display: "flex", gap: "10px"}}>
          <button className="secondary-btn" style={{display: "flex", alignItems: "center", gap: "8px", background: "#ecfdf5", color: "#10b981", border: "1px solid #10b981", padding: "10px 16px", borderRadius: "10px", fontWeight: "600", cursor: "pointer"}} onClick={() => setReportModalOpen(true)}>
            <FileDown size={16} />
            Generar Reporte
          </button>
          <button
            className="primary-btn"
            onClick={() =>
              navigate("/volunteer-interviews")
            }
          >
            <CalendarPlus size={16} />
              Ver entrevistas agendadas
          </button>
        </div>

      </div>
        {/* TOOLBAR */}
        <div className="toolbar-container">
          <div className="filters-row">
            <div className="search-box-wrapper">
              <Search size={18} />
              <input
                placeholder="Buscar por nombre, email o CI..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <span className="results-indicator">
            {filtered.length} resultados
          </span>
        </div>

        {/* TABLE */}
        <div className="users-table-container">
          <table className="users-table">
            <thead>
              <tr>
                <th style={{ width: "80px" }}>ID</th>
                <th>Postulante</th>
                <th>Ciudad</th>
                <th>Disponibilidad</th>
                <th>Estado</th>
                <th style={{ width: "240px" }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>#{a.id}</strong>
                  </td>
                  <td>
                    <div className="donor-profile-col">
                      <div className="donor-avatar" style={{ background: "linear-gradient(135deg, #3b82f6, #1d4ed8)" }}>
                        {(a.nombre?.[0] || a.user_email?.[0] || "V").toUpperCase()}
                      </div>
                      <div className="donor-details">
                        <span className="donor-name">{a.nombre} {a.apellido}</span>
                        <span className="donor-email">{a.user_email}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    {a.ciudad || "No especificada"}
                  </td>

                  <td>
                    <span className="destination-badge">
                      {a.disponibilidad}
                    </span>
                  </td>

                  <td>
                    <span className={`status ${statusClass[a.status]}`}>
                      {statusIcons[a.status]}
                      <span style={{ marginLeft: 4 }}>
                        {statusLabels[a.status]}
                      </span>
                    </span>
                  </td>
                  <td>
                    <div className="table-actions">
                      <button
                        className="small-btn"
                        onClick={() =>
                          setSelectedApplication(a)
                        }
                      >
                        <Eye size={14} />
                        Revisar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* EMPTY */}
        {
          applications.length === 0 && (
            <div className="empty-state">

              <h3>
                No hay solicitudes
              </h3>

            </div>
          )
        }
      </div>

      {/* ================================================= */}
      {/* MODAL */}
      {/* ================================================= */}
      {
        selectedApplication && (
          <div className="modal-overlay">
            <div className="modal-content">

              {/* CLOSE */}
              <button
                className="modal-close"
                onClick={() =>
                  setSelectedApplication(null)
                }
              >
                <X size={20} />
              </button>

              <h2 className="modal-title">
                Solicitud de voluntariado
              </h2>
              <p className="modal-subtitle">
                Información completa del postulante
              </p>
              {/* FOTO */}

              {
                selectedApplication.foto_actual && (
                  <img
                    src={
                      selectedApplication.foto_actual
                    }
                    alt=""
                    className="volunteer-photo"
                  />
                )
              }

              {/* INFO */}

              <div className="modal-grid">
                <div className="modal-card">
                  <strong>Nombre:</strong>
                  <p>
                    {selectedApplication.nombre}
                    {" "}
                    {selectedApplication.apellido}
                  </p>
                </div>

                <div className="modal-card">
                  <strong>Email:</strong>
                  <p>
                    {
                      selectedApplication.user_email
                    }
                  </p>
                </div>

                <div className="modal-card">
                  <strong>CI:</strong>
                  <p>
                    {selectedApplication.ci}
                  </p>
                </div>

                <div className="modal-card">
                  <strong>Teléfono:</strong>
                  <p>
                    {
                      selectedApplication.telefono
                    }
                  </p>
                </div>

                <div className="modal-card">
                  <strong>Ciudad:</strong>
                  <p>
                    {
                      selectedApplication.ciudad
                    }
                  </p>
                </div>

                <div className="modal-card">
                  <strong>Ocupación:</strong>
                  <p>
                    {
                      selectedApplication.ocupacion
                    }
                  </p>
                </div>

                <div className="modal-card">
                  <strong>Disponibilidad:</strong>
                  <p>
                    {
                      selectedApplication.disponibilidad
                    }
                  </p>
                </div>

                <div className="modal-card">
                  <strong>Estado:</strong>
                  <span
                    className={`
                      status-badge
                      ${statusClass[
                        selectedApplication.status
                      ]}
                    `}
                  >
                    {
                      statusLabels[
                        selectedApplication.status
                      ]
                    }
                  </span>
                </div>
              </div>

              {/* MOTIVACION */}
              <div className="modal-section">
                <h3>
                  Motivación
                </h3>
                <p>
                  {
                    selectedApplication.motivacion
                  }
                </p>
              </div>

              {/* EXPERIENCIA */}
              <div className="modal-section">
                <h3>
                  Experiencia
                </h3>
                <p>
                  {
                    selectedApplication.experiencia
                  }
                </p>
              </div>

              {/* DOCUMENTO */}
              {
                selectedApplication.carnet_identidad && (
                  <a
                    href={
                      selectedApplication.carnet_identidad
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="document-btn"
                  >
                    <FileText size={18} />
                    Ver carnet identidad
                  </a>
                )
              }

              {/* ACTIONS */}
              <div className="modal-actions">

                {
                  selectedApplication.status ===
                  "pending" && (

                    <button
                      className="review-btn"
                      onClick={() =>
                        handleReview(
                          selectedApplication.id
                        )
                      }
                    >
                      <ClipboardCheck size={16} />
                      Marcar en revisión
                    </button>
                  )
                }

                {
                  selectedApplication.status !==
                  "interview_scheduled" &&

                  selectedApplication.status !==
                  "approved" &&

                  selectedApplication.status !==
                  "rejected" && (

                    <button
                      className="schedule-btn"
                      onClick={() =>
                        setShowScheduleModal(true)
                      }
                    >
                        <CalendarPlus size={16} />
                        Agendar entrevista
                    </button>
                  )
                }

              </div>
            </div>
          </div>
        )
      }


      {/* ================================================ */}
      {/* MODAL AGENDAR ENTREVISTA */}
      {/* ================================================ */}

      {
        showScheduleModal && (
          <div className="modal-overlay">
            <div
              className="schedule-modal"
            >

              {/* CLOSE */}
              <button
                className="modal-close"
                onClick={() =>
                  setShowScheduleModal(false)
                }
              >
                <X size={20} />
              </button>

              <h2 className="modal-title">
                Agendar entrevista
              </h2>

              <p className="modal-subtitle">
                Programa una fecha para la
                entrevista presencial del
                voluntario.
              </p>

              {/* INFO USER */}
              <div className="schedule-user-info">

                <strong>
                  {
                    selectedApplication.nombre
                  }{" "}
                  {
                    selectedApplication.apellido
                  }
                </strong>

                <span>
                  {
                    selectedApplication.user_email
                  }
                </span>

              </div>

              {/* FORM */}
              <div className="schedule-form">

                {/* FECHA */}
                <div className="schedule-field">

                  <label>
                    Fecha
                  </label>

                  <input
                    type="date"
                    value={
                      scheduleData.scheduled_date
                    }
                    onChange={(e) =>
                      setScheduleData({
                        ...scheduleData,
                        scheduled_date:
                          e.target.value
                      })
                    }
                  />

                </div>

                {/* HORA */}
                <div className="schedule-field">

                  <label>
                    Hora
                  </label>

                  <input
                    type="time"
                    value={
                      scheduleData.scheduled_time
                    }
                    onChange={(e) =>
                      setScheduleData({
                        ...scheduleData,
                        scheduled_time:
                          e.target.value
                      })
                    }
                  />

                </div>

                {/* LUGAR */}
                <div className="schedule-field">

                  <label>
                    Lugar
                  </label>

                  <input
                    type="text"
                    placeholder="
                    Dirección de la fundación
                    "
                    value={
                      scheduleData.location
                    }
                    onChange={(e) =>
                      setScheduleData({
                        ...scheduleData,
                        location:
                          e.target.value
                      })
                    }
                  />

                </div>

                {/* NOTAS */}
                <div className="schedule-field">

                  <label>
                    Indicaciones
                  </label>

                  <textarea
                    rows={4}
                    placeholder="
                    Ej: traer carnet original
                    "
                    value={
                      scheduleData.notes
                    }
                    onChange={(e) =>
                      setScheduleData({
                        ...scheduleData,
                        notes:
                          e.target.value
                      })
                    }
                  />

                </div>

              </div>

              {/* ACTIONS */}
              <div className="modal-actions">

                <button
                  className="reject-btn"
                  onClick={() =>
                    setShowScheduleModal(false)
                  }
                >
                <XCircle size={16} />
                Cancelar
                </button>

                <button
                  className="schedule-btn"
                  onClick={async () => {

                    try {

                      if (
                        !scheduleData.scheduled_date ||
                        !scheduleData.scheduled_time ||
                        !scheduleData.location
                      ) {
                        showNotification(
                          "error",
                          "Completa todos los campos"
                        );

                        return;
                      }

                      await scheduleInterview(
                        selectedApplication.id,
                        {

                          interview_date:
                            scheduleData.scheduled_date,

                          interview_time:
                            scheduleData.scheduled_time,

                          location:
                            scheduleData.location,

                          notes:
                            scheduleData.notes
                        }
                      );

                      showNotification(
                        "success",
                        "Entrevista agendada correctamente"
                      );

                      setShowScheduleModal(false);

                      setSelectedApplication(null);

                      setScheduleData({
                        scheduled_date: "",
                        scheduled_time: "",
                        location: "",
                        notes: ""
                      });

                      loadData();

                    } catch (err) {

                      console.error(err);

                      showNotification(
                        "error",
                        "Error al agendar entrevista"
                      );
                    }
                  }}
                >
                <CheckCircle size={16} />
                Guardar cita
                </button>

              </div>

            </div>
          </div>
        )
      }
      <AnimatePresence>
      {
        notification.show && (

          <motion.div
            className={`
              notification-toast
              ${notification.type}
            `}
            initial={{
              opacity: 0,
              y: -30,
              scale: 0.9
            }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1
            }}
            exit={{
              opacity: 0,
              y: -20,
              scale: 0.9
            }}
          >

            {
              notification.type === "success"
                ? <CheckCircle size={18} />
                : <AlertCircle size={18} />
            }

            <span>
              {notification.message}
            </span>

          </motion.div>
        )
      }
      </AnimatePresence>

      {reportModalOpen && (
        <VolunteerRequestsReportPreviewModal 
          onClose={() => setReportModalOpen(false)}
          data={{ applications }}
        />
      )}

    </div>
  );
}

export default RequestsVolunteers;