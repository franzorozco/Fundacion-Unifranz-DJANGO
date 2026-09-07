import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { 
  HandHelping, 
  UserCheck, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  ClipboardList, 
  Users, 
  ArrowRight,
  TrendingUp
} from "lucide-react";
import Sidebar from "../../components/Sidebar";
import helpRequestService from "../../services/helpRequestService";
import api, { API_URL } from "../../services/api";
import { toast, Toaster } from "react-hot-toast";
import "./HelpRequestsVerification.css";

function HelpRequestsVerification() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [supervisors, setSupervisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  
  // Modal state
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedSupervisors, setSelectedSupervisors] = useState([]);
  const [assigning, setAssigning] = useState(false);

  useEffect(() => {
    // Validate permissions
    let perms = [];
    try {
      perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
    } catch (e) {
      perms = [];
    }
    if (!perms.includes("manage_help_requests")) {
      toast.error("No tienes permisos para ver esta sección");
      navigate("/profile");
      return;
    }

    loadRequests();
    loadSupervisors();
  }, [navigate]);

  const loadRequests = async () => {
    setLoading(true);
    try {
      const data = await helpRequestService.getAllRequests();
      setRequests(data || []);
    } catch (err) {
      console.error(err);
      toast.error("Error al cargar las solicitudes de ayuda");
    } finally {
      setLoading(false);
    }
  };

  const loadSupervisors = async () => {
    try {
      const res = await api.get("/users/?permission=verify_help_request");
      setSupervisors(res.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const openAssignModal = (request) => {
    setSelectedRequest(request);
    setSelectedSupervisors(
      request.verification_assignments
        .filter(a => a.status === "pending")
        .map(a => a.verifier)
    );
    setShowAssignModal(true);
  };

  const handleSupervisorToggle = (id) => {
    setSelectedSupervisors(prev => 
      prev.includes(id) ? prev.filter(vId => vId !== id) : [...prev, id]
    );
  };

  const handleAssign = async () => {
    if (selectedSupervisors.length === 0) {
      toast.error("Por favor selecciona al menos un supervisor");
      return;
    }

    setAssigning(true);
    try {
      await helpRequestService.assignVerifiers(selectedRequest.id, selectedSupervisors);
      toast.success("Supervisores asignados correctamente");
      setShowAssignModal(false);
      loadRequests();
    } catch (err) {
      console.error(err);
      toast.error("Error al asignar supervisores");
    } finally {
      setAssigning(false);
    }
  };

  // Promote requests to other modules
  const handlePromote = (type, req) => {
    const promotionData = {
      title: `Ayuda: ${req.title}`,
      description: req.description,
      ciudad: req.ciudad,
      direccion: req.direccion,
      lat: req.lat,
      lng: req.lng,
      items: req.items || [],
      request_id: req.id
    };

    if (type === "campaign") {
      navigate("/campaigns", { state: promotionData });
    } else if (type === "task") {
      navigate("/Tasks", { state: promotionData });
    } else {
      toast.info("Función de promoción rápida iniciada");
    }
  };

  const filteredRequests = requests.filter(r => {
    if (filter === "all") return true;
    return r.status === filter;
  });

  const getStatusBadgeClass = (status) => {
    switch (status) {
      case "pending": return "status-pending";
      case "assigned": return "status-assigned";
      case "verified": return "status-verified";
      case "rejected": return "status-rejected";
      case "completed": return "status-completed";
      default: return "";
    }
  };

  return (
    <div className="layout">
      <Sidebar />
      <Toaster position="top-right" />

      <div className="content">
        <header className="verification-admin-header">
          <div className="header-title">
            <HandHelping size={32} />
            <div>
              <h1>Gestión de Solicitudes de Ayuda</h1>
              <p>Monitorea solicitudes entrantes, asigna supervisores y promueve casos aprobados a campañas o tareas.</p>
            </div>
          </div>
        </header>

        {/* FILTERS */}
        <div className="filters-bar">
          <button className={`filter-btn ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>Todas</button>
          <button className={`filter-btn ${filter === "pending" ? "active" : ""}`} onClick={() => setFilter("pending")}>Pendientes</button>
          <button className={`filter-btn ${filter === "assigned" ? "active" : ""}`} onClick={() => setFilter("assigned")}>Asignadas</button>
          <button className={`filter-btn ${filter === "verified" ? "active" : ""}`} onClick={() => setFilter("verified")}>Verificadas</button>
          <button className={`filter-btn ${filter === "rejected" ? "active" : ""}`} onClick={() => setFilter("rejected")}>Rechazadas</button>
        </div>

        {loading ? (
          <div className="loading-state">
            <Clock className="spinner" size={40} />
            <p>Cargando solicitudes...</p>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="empty-state">
            <ClipboardList size={48} />
            <p>No se encontraron solicitudes con este filtro.</p>
          </div>
        ) : (
          <div className="requests-list">
            {filteredRequests.map(req => (
              <div key={req.id} className="request-admin-card">
                <div className="card-top">
                  <div className="card-meta">
                    <span className="type-badge">{req.request_type_display}</span>
                    <span className={`status-badge ${getStatusBadgeClass(req.status)}`}>{req.status_display}</span>
                  </div>
                  <span className="date-span">{new Date(req.created_at).toLocaleDateString()}</span>
                </div>

                <div className="card-content">
                  <h2>{req.title}</h2>
                  <p className="desc">{req.description}</p>
                  
                  <div className="details-box">
                    <p><strong>Solicitante:</strong> {req.user_details?.username} ({req.user_details?.email})</p>
                    <p><strong>Contacto:</strong> {req.contact_name} - {req.contact_phone}</p>
                    <p><strong>Ubicación:</strong> {req.ciudad}, {req.direccion}</p>
                  </div>

                  {req.items && req.items.length > 0 && (
                    <div className="items-box">
                      <strong>Víveres Solicitados:</strong>
                      <ul>
                        {req.items.map(item => (
                          <li key={item.id}>• {item.item_name} (x{item.quantity} {item.unit})</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {req.verification_assignments && req.verification_assignments.length > 0 && (
                    <div className="verifier-list-box">
                      <strong>Supervisores Asignados:</strong>
                      <div className="verifier-tags">
                        {req.verification_assignments.map(a => (
                          <span key={a.id} className={`verifier-tag ${a.status}`}>
                            <Users size={12} /> {a.verifier_details?.username} ({a.verifier_details?.email})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {req.verification_report && (
                    <div className="report-box">
                      <h3><CheckCircle2 size={16} /> Reporte del Supervisor</h3>
                      <p><strong>Supervisor:</strong> {req.verification_report.verifier_details?.username}</p>
                      <p><strong>Quién recibe:</strong> {req.verification_report.who_receives}</p>
                      <p><strong>Dónde es:</strong> {req.verification_report.where_is_it}</p>
                      <p><strong>Motivación:</strong> {req.verification_report.why_donate}</p>
                      {req.verification_report.notes && <p><strong>Notas:</strong> {req.verification_report.notes}</p>}
                      <p><strong>Recomendación:</strong> <span className={`recommendation ${req.verification_report.recommendation}`}>{req.verification_report.recommendation === "approve" ? "Aprobar" : req.verification_report.recommendation === "reject" ? "Rechazar" : "Ajustar necesidades"}</span></p>

                      {req.verification_report.photos && req.verification_report.photos.length > 0 && (
                        <div className="report-photos">
                          {req.verification_report.photos.map(p => (
                            <img key={p.id} src={`${API_URL}${p.image}`} alt="respaldo" />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="card-actions">
                  {req.status === "pending" && (
                    <button className="btn-assign" onClick={() => openAssignModal(req)}>
                      <UserCheck size={18} /> Asignar Supervisores
                    </button>
                  )}
                  {req.status === "assigned" && (
                    <button className="btn-assign outline" onClick={() => openAssignModal(req)}>
                      <UserCheck size={18} /> Re-asignar Supervisores
                    </button>
                  )}
                  {(req.status === "verified" || req.status === "completed") && (
                    <div className="promote-actions">
                      <span className="action-label"><TrendingUp size={16} /> Promocionar solicitud a:</span>
                      <button className="btn-promote animate" onClick={() => handlePromote("campaign", req)}>
                        Crear Campaña <ArrowRight size={14} />
                      </button>
                      <button className="btn-promote animate" onClick={() => handlePromote("task", req)}>
                        Crear Tarea <ArrowRight size={14} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ASSIGN SUPERVISORS MODAL */}
      {showAssignModal && (
        <div className="modal-overlay">
          <div className="modal-content-assign">
            <header className="modal-header">
              <h2>Asignar Supervisores</h2>
              <button className="close-modal-btn" onClick={() => setShowAssignModal(false)}><XCircle size={20} /></button>
            </header>
            
            <p className="modal-subtitle">Selecciona uno o más supervisores para realizar la verificación en terreno del caso: <strong>{selectedRequest?.title}</strong></p>
            
            <div className="supervisors-checklist">
              {supervisors.length === 0 ? (
                <p className="no-verifiers-msg">No hay usuarios registrados con el rol de Supervisor.</p>
              ) : (
                supervisors.map(sv => (
                  <label key={sv.id} className={`supervisor-item-label ${selectedSupervisors.includes(sv.id) ? "checked" : ""}`}>
                    <input
                      type="checkbox"
                      checked={selectedSupervisors.includes(sv.id)}
                      onChange={() => handleSupervisorToggle(sv.id)}
                    />
                    <div className="supervisor-info">
                      <strong>{sv.first_name || sv.username} {sv.last_name}</strong>
                      <span>{sv.email}</span>
                    </div>
                  </label>
                ))
              )}
            </div>

            <div className="modal-footer">
              <button className="btn-modal-cancel" onClick={() => setShowAssignModal(false)}>Cancelar</button>
              <button className="btn-modal-submit" onClick={handleAssign} disabled={assigning || supervisors.length === 0}>
                {assigning ? "Guardando..." : "Confirmar Asignación"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default HelpRequestsVerification;
