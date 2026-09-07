import { useEffect, useState } from "react";
import Sidebar from "../Sidebar";

import "./incomingDonations.css";
import { getDonations, updateDonationStatus } from "../../services/donationService";
import { GoogleMap, LoadScript, Marker } from "@react-google-maps/api";
import PickupAssignModal from "./PickupAssignModal";
import {
  Coins,
  Clock,
  CheckCircle,
  XCircle,
  Eye,
  Check,
  X,
  Search,
  Calendar,
  DollarSign,
  Briefcase,
  User,
  HeartHandshake,
  Tag,
  ClipboardList,
  AlertCircle,
  Truck,
  Sparkles
} from "lucide-react";

function IncomigDonations() {
  const [donations, setDonations] = useState([]);
  const [search, setSearch] = useState("");
  const [orderBy, setOrderBy] = useState("id_desc");
  const [statusFilter, setStatusFilter] = useState(""); // "" (Todos), "pending", "accepted", "rejected"
  const [toast, setToast] = useState(null);

  const token = localStorage.getItem("token");
  const [selectedDonation, setSelectedDonation] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [pickupDonation, setPickupDonation] = useState(null);
  const [showPickupModal, setShowPickupModal] = useState(false);

  const [aiAnalysis, setAiAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);

  const showToastMessage = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  const openReview = (donation) => {
    setSelectedDonation(donation);
    setAiAnalysis(null);
    setShowModal(true);
  };

  const closeModal = () => {
    setSelectedDonation(null);
    setShowModal(false);
  };

  const loadDonations = async () => {
    try {
      const res = await getDonations(token);
      const data = res.data;
      setDonations(Array.isArray(data) ? data : data.results || []);
    } catch (error) {
      console.error("Error loading donations", error);
      showToastMessage("Error al conectar con el servidor", "error");
    }
  };

  const handleAnalyzeDonation = async (donationId) => {
    try {
      setAnalyzing(true);
      setAiAnalysis(null);
      const API_URL = process.env.REACT_APP_API_URL || "https://myrtle-stomach-carroll-welding.trycloudflare.com";
      const res = await fetch(`${API_URL}/api/donations/${donationId}/analyze/`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if(res.ok) {
        const data = await res.json();
        setAiAnalysis(data);
      } else {
        showToastMessage("Error al analizar con IA", "error");
      }
    } catch(e) {
      showToastMessage("Fallo de conexión", "error");
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    loadDonations();
  }, []);

  // =========================
  // FILTROS
  // =========================
  const getProcessed = () => {
    let data = [...donations];

    if (search) {
      data = data.filter(
        (d) =>
          d.donor?.username?.toLowerCase().includes(search.toLowerCase()) ||
          d.donor?.email?.toLowerCase().includes(search.toLowerCase()) ||
          d.destination_type?.toLowerCase().includes(search.toLowerCase()) ||
          d.campaign?.title?.toLowerCase().includes(search.toLowerCase()) ||
          String(d.id).includes(search)
      );
    }

    if (statusFilter) {
      data = data.filter((d) => d.status === statusFilter);
    }

    if (orderBy === "id_asc") data.sort((a, b) => a.id - b.id);
    if (orderBy === "id_desc") data.sort((a, b) => b.id - a.id);

    return data;
  };

  const processed = getProcessed();

  // =========================
  // ACCIONES
  // =========================
  const changeStatus = async (id, status) => {
    try {
      await updateDonationStatus(id, status, `Estado cambiado a ${status}`);
      showToastMessage(
        `Donación #${id} ha sido ${status === "accepted" ? "aceptada" : "rechazada"} con éxito.`,
        "success"
      );
      loadDonations();
      
      // Si el modal está abierto para esta misma donación, lo actualizamos localmente
      if (selectedDonation && selectedDonation.id === id) {
        setSelectedDonation((prev) => ({ ...prev, status }));
      }
    } catch (error) {
      console.error(error);
      showToastMessage("Error al cambiar el estado de la donación", "error");
    }
  };

  const getDonorInitials = (donor) => {
    if (!donor) return "D";
    return (donor.username?.[0] || donor.email?.[0] || "D").toUpperCase();
  };

  const formatDate = (dateString) => {
    try {
      const options = { year: "numeric", month: "short", day: "numeric" };
      return new Date(dateString).toLocaleDateString("es-ES", options);
    } catch (e) {
      return dateString;
    }
  };

  // Metrics Calculations
  const totalReceived = donations
    .filter((d) => d.status === "accepted")
    .reduce((sum, d) => sum + (parseFloat(d.money_amount) || 0), 0);

  const pendingCount = donations.filter((d) => d.status === "pending").length;
  const acceptedCount = donations.filter((d) => d.status === "accepted").length;
  const rejectedCount = donations.filter((d) => d.status === "rejected").length;

  return (
    <div className="layout">
      <Sidebar />

      <div className="users-container">
        {/* HEADER */}
        <div className="users-header">
          <div>
            <h1>Control de Donaciones</h1>
            <p className="subtitle">Revisión, aprobación e historial de aportes de la comunidad</p>
          </div>
        </div>

        {/* METRICS GRID */}
        <div className="stats-grid">
          <div className="stat-card total">
            <div className="stat-info">
              <h3>Total Recaudado</h3>
              <p className="stat-value">{totalReceived.toLocaleString()} Bs</p>
            </div>
            <div className="stat-icon-box">
              <Coins size={24} />
            </div>
          </div>
          <div className="stat-card pending">
            <div className="stat-info">
              <h3>Pendientes</h3>
              <p className="stat-value">{pendingCount}</p>
            </div>
            <div className="stat-icon-box">
              <Clock size={24} />
            </div>
          </div>
          <div className="stat-card approved">
            <div className="stat-info">
              <h3>Aceptadas</h3>
              <p className="stat-value">{acceptedCount}</p>
            </div>
            <div className="stat-icon-box">
              <CheckCircle size={24} />
            </div>
          </div>
          <div className="stat-card rejected">
            <div className="stat-info">
              <h3>Rechazadas</h3>
              <p className="stat-value">{rejectedCount}</p>
            </div>
            <div className="stat-icon-box">
              <XCircle size={24} />
            </div>
          </div>
        </div>

        {/* TOOLBAR */}
        <div className="toolbar-container">
          {/* TABS DE ESTADO */}
          <div className="status-tabs">
            <button
              className={`tab-btn ${statusFilter === "" ? "active" : ""}`}
              onClick={() => setStatusFilter("")}
            >
              Todas
            </button>
            <button
              className={`tab-btn ${statusFilter === "pending" ? "active" : ""}`}
              onClick={() => setStatusFilter("pending")}
            >
              Pendientes
            </button>
            <button
              className={`tab-btn ${statusFilter === "accepted" ? "active" : ""}`}
              onClick={() => setStatusFilter("accepted")}
            >
              Aceptadas
            </button>
            <button
              className={`tab-btn ${statusFilter === "rejected" ? "active" : ""}`}
              onClick={() => setStatusFilter("rejected")}
            >
              Rechazadas
            </button>
          </div>

          <div className="filters-row">
            <div className="search-box-wrapper">
              <Search size={18} />
              <input
                placeholder="Buscar por ID, donante o campaña..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select value={orderBy} onChange={(e) => setOrderBy(e.target.value)}>
              <option value="id_desc">Más recientes</option>
              <option value="id_asc">Más antiguas</option>
            </select>

            <span className="results-indicator">
              {processed.length} resultados
            </span>
          </div>
        </div>

        {/* TABLA */}
        <div className="users-table-container">
          <table className="users-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Donante</th>
                <th>Destino</th>
                <th>Monto</th>
                <th>Recojo</th>
                <th>Estado</th>
                <th>Fecha</th>
                <th>Acciones</th>
              </tr>
            </thead>

            <tbody>
              {processed.map((d) => (
                <tr key={d.id}>
                  <td><strong>#{d.id}</strong></td>

                  <td>
                    <div className="donor-profile-col">
                      <div className="donor-avatar">
                        {getDonorInitials(d.donor)}
                      </div>
                      <div className="donor-details">
                        <span className="donor-name">{d.donor?.username || "Anónimo"}</span>
                        <span className="donor-email">{d.donor?.email || "Sin email"}</span>
                      </div>
                    </div>
                  </td>

                  <td>
                    {d.campaign ? (
                      <span className="destination-badge campaign">
                        {d.campaign.title}
                      </span>
                    ) : (
                      <span className="destination-badge">
                        {d.destination_type || "Fundación General"}
                      </span>
                    )}
                  </td>
                  
                  <td>
                    <span className={`money-col ${d.status}`}>
                      {parseFloat(d.money_amount || 0).toLocaleString()} Bs
                    </span>
                  </td>
                  
                  <td>
                    {d.requires_pickup ? (
                      <span className="pickup-badge" title={d.pickup_address}>
                        <Truck size={16} /> Sí
                      </span>
                    ) : (
                      <span className="no-pickup-badge">No</span>
                    )}
                  </td>

                  <td>
                    <span className={`status ${d.status}`}>
                      <span className="status-dot"></span>
                      {d.status === "pending" ? "Pendiente" : d.status === "accepted" ? "Aceptado" : "Rechazado"}
                    </span>
                  </td>

                  <td>
                    {formatDate(d.created_at)}
                  </td>

                  <td>
                    <div className="table-actions">
                      <button className="small-btn" onClick={() => openReview(d)}>
                        <Eye size={14} /> Revisar
                      </button>

                      {d.requires_pickup && (
                        <button
                          className="small-btn"
                          style={{ background: "linear-gradient(135deg, #7c3aed22, #ec489922)", color: "#7c3aed", border: "1px solid #7c3aed44" }}
                          onClick={() => { setPickupDonation(d); setShowPickupModal(true); }}
                          title="Asignar voluntario de recojo con IA"
                        >
                          <Sparkles size={14} /> Asignar
                        </button>
                      )}

                      {d.status === "pending" && (
                        <>
                          <button className="small-btn edit-small" onClick={() => changeStatus(d.id, "accepted")}>
                            <Check size={14} /> Aceptar
                          </button>
                          <button className="small-btn delete-small" onClick={() => changeStatus(d.id, "rejected")}>
                            <X size={14} /> Rechazar
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {processed.length === 0 && (
            <div className="empty-state">
              <h3>Sin donaciones registradas</h3>
              <p>No se encontraron donaciones con los filtros aplicados.</p>
            </div>
          )}
        </div>

        {/* DETALLE COMPLETO MODAL */}
        {showModal && selectedDonation && (
          <div className="modal-overlay" onClick={closeModal}>
            <div
              className="full-modal"
              onClick={(e) => e.stopPropagation()}
            >
              {/* HEADER */}
              <div className="modal-header">
                <h2>Revisión de Donación #{selectedDonation.id}</h2>
                <button className="cancel-btn" onClick={closeModal}>
                  ✕
                </button>
              </div>

              {/* CONTENT */}
              <div className="full-modal-content grid-3">
                {/* DONATION DETAILS */}
                <div className="profile-section">
                  <h3>Información General</h3>
                  
                  <div className="modal-money-display">
                    <div className={`modal-money-amount ${selectedDonation.status}`}>
                      {parseFloat(selectedDonation.money_amount || 0).toLocaleString()} Bs
                    </div>
                    <div className="modal-money-label">Monto Aportado</div>
                  </div>

                  <p>
                    <strong>ID Donación</strong>
                    #{selectedDonation.id}
                  </p>
                  <p>
                    <strong>Estado Actual</strong>
                    <span className={`status ${selectedDonation.status}`} style={{ marginTop: "4px" }}>
                      {selectedDonation.status === "pending" ? "Pendiente" : selectedDonation.status === "accepted" ? "Aceptado" : "Rechazado"}
                    </span>
                  </p>
                  <p>
                    <strong>Fecha y Hora de Registro</strong>
                    {new Date(selectedDonation.created_at).toLocaleString("es-ES")}
                  </p>
                  <p>
                    <strong>Notas del Donante</strong>
                    {selectedDonation.notes || "Sin notas adicionales."}
                  </p>
                </div>

                {/* DONOR AND CAMPAIGN INFO */}
                <div className="profile-section">
                  <h3>Origen y Destino</h3>
                  
                  <div className="donor-profile-col" style={{ background: "#f8fafc", padding: "14px", borderRadius: "12px", border: "1px solid var(--border)", marginBottom: "8px" }}>
                    <div className="donor-avatar">
                      {getDonorInitials(selectedDonation.donor)}
                    </div>
                    <div className="donor-details">
                      <span className="donor-name" style={{ fontSize: "1.05rem" }}>
                        {selectedDonation.donor?.username || "Donante Anónimo"}
                      </span>
                      <span className="donor-email">{selectedDonation.donor?.email || "Sin correo"}</span>
                    </div>
                  </div>

                  <p>
                    <strong>Destinatario de Aportación</strong>
                    {selectedDonation.campaign ? (
                      <span className="destination-badge campaign" style={{ marginTop: "4px", display: "inline-flex" }}>
                        Campaña: {selectedDonation.campaign.title}
                      </span>
                    ) : (
                      <span className="destination-badge" style={{ marginTop: "4px", display: "inline-flex" }}>
                        {selectedDonation.destination_type || "Fundación General"}
                      </span>
                    )}
                  </p>

                  <h3 style={{ marginTop: "16px" }}>Ítems Físicos Incluidos</h3>
                  <div className="items-list">
                    {selectedDonation.items?.length > 0 ? (
                      selectedDonation.items.map((item) => (
                        <div key={item.id} className="item-card">
                          <p style={{ gridColumn: "span 2" }}><strong>Artículo</strong>{item.name}</p>
                          <p><strong>Cantidad</strong>{item.quantity}</p>
                          <p><strong>Condición</strong>{item.condition || "N/A"}</p>
                          <p style={{ gridColumn: "span 2" }}><strong>Valor Estimado</strong>{item.estimated_value || 0} Bs</p>
                        </div>
                      ))
                    ) : (
                      <p style={{ color: "var(--text-light)", fontStyle: "italic" }}>Ninguno, es un aporte monetario puro.</p>
                    )}
                  </div>
                  
                  {selectedDonation.requires_pickup && (
                    <div style={{ marginTop: "16px", padding: "14px", background: "rgba(245, 158, 11, 0.1)", borderRadius: "12px", border: "1px solid rgba(245, 158, 11, 0.3)" }}>
                      <h4 style={{ margin: "0 0 8px 0", color: "#b45309", display: "flex", alignItems: "center", gap: "8px" }}>
                        <Truck size={18} /> Requiere Recojo a Domicilio
                      </h4>
                      <p style={{ margin: "0", color: "var(--text)", fontSize: "0.95rem" }}>
                        <strong>Dirección:</strong> {selectedDonation.pickup_address}
                      </p>
                      <p style={{ margin: "6px 0 0 0", color: "#92400e", fontSize: "0.85rem", fontStyle: "italic", marginBottom: "12px" }}>
                        Una Tarea de voluntariado ha sido generada automáticamente para recoger esta donación.
                      </p>
                      
                      {selectedDonation.pickup_lat && selectedDonation.pickup_lng && (
                        <div style={{ height: "200px", width: "100%", borderRadius: "8px", overflow: "hidden", border: "1px solid rgba(245, 158, 11, 0.4)" }}>
                          <LoadScript googleMapsApiKey="AIzaSyD2GCanK5Gxm26zDyPrKc7MNy7WhAJZK7M">
                            <GoogleMap
                              mapContainerStyle={{ width: "100%", height: "100%" }}
                              center={{ lat: parseFloat(selectedDonation.pickup_lat), lng: parseFloat(selectedDonation.pickup_lng) }}
                              zoom={15}
                            >
                              <Marker position={{ lat: parseFloat(selectedDonation.pickup_lat), lng: parseFloat(selectedDonation.pickup_lng) }} />
                            </GoogleMap>
                          </LoadScript>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* IMAGES & TIMELINE */}
                <div className="profile-section">
                  <h3>Evidencias y Comprobantes</h3>
                  <div className="images-grid">
                    {selectedDonation.images?.length > 0 ? (
                      selectedDonation.images.map((img) => (
                        <img
                          key={img.id}
                          src={img.image || "/default-image.png"}
                          alt="Comprobante"
                          className="donation-img"
                          onError={(e) => {
                            e.target.src = "/default-image.png";
                          }}
                        />
                      ))
                    ) : (
                      <div style={{ gridColumn: "span 3", textAlign: "center", padding: "16px", background: "#f8fafc", borderRadius: "12px", border: "1px dashed var(--border)", color: "var(--text-light)" }}>
                        Sin imágenes de comprobante adjuntas.
                      </div>
                    )}
                  </div>

                  <h3 style={{ marginTop: "16px" }}>Línea de Tiempo del Aporte</h3>
                  <div className="tracking-timeline">
                    {selectedDonation.tracking?.length > 0 ? (
                      selectedDonation.tracking.map((t) => (
                        <div key={t.id} className={`tracking-node ${selectedDonation.status}`}>
                          <div className="tracking-event-title">{t.event}</div>
                          <div className="tracking-event-desc">{t.description}</div>
                          <div className="tracking-event-time">{new Date(t.created_at).toLocaleString("es-ES")}</div>
                        </div>
                      ))
                    ) : (
                      <div className="tracking-node pending">
                        <div className="tracking-event-title">Creada</div>
                        <div className="tracking-event-desc">La donación ha sido registrada. Esperando validación.</div>
                        <div className="tracking-event-time">{new Date(selectedDonation.created_at).toLocaleString("es-ES")}</div>
                      </div>
                    )}
                  </div>
                </div>

                {/* AI ANALYSIS BLOCK */}
                <div className="profile-section" style={{ gridColumn: "span 3", background: "linear-gradient(to right, #fdf4ff, #faf5ff)", borderColor: "#e879f9" }}>
                  <h3 style={{ color: "#a21caf", display: "flex", alignItems: "center", gap: "8px", margin: 0, paddingBottom: "12px" }}>
                    <Sparkles size={20} /> Asistente de Logística IA
                  </h3>
                  <p style={{ color: "var(--text-light)", marginBottom: "12px", fontSize: "0.95rem" }}>
                    Utiliza Inteligencia Artificial para categorizar, tasar y cruzar esta donación con campañas activas de forma automática.
                  </p>
                  
                  {!aiAnalysis && !analyzing && (
                    <button className="primary-btn" onClick={() => handleAnalyzeDonation(selectedDonation.id)} style={{ background: "linear-gradient(135deg, #d946ef, #9333ea)", border: "none", display: "inline-flex", alignItems: "center", gap: "8px", padding: "10px 20px" }}>
                      <Sparkles size={18} /> Iniciar Análisis de Donación
                    </button>
                  )}

                  {analyzing && (
                    <div style={{ padding: "16px", color: "#9333ea", display: "flex", alignItems: "center", gap: "10px", fontWeight: "600" }}>
                      <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
                      <span className="spinner" style={{ width: "20px", height: "20px", border: "3px solid rgba(147, 51, 234, 0.3)", borderTopColor: "#9333ea", borderRadius: "50%", animation: "spin 1s linear infinite" }}></span>
                      El Agente está analizando los ítems y buscando campañas compatibles...
                    </div>
                  )}

                  {aiAnalysis && (
                    <div style={{ marginTop: "16px", background: "white", padding: "20px", borderRadius: "12px", border: "1px solid #f0abfc", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
                      <div style={{ gridColumn: aiAnalysis.is_urgent ? "span 2" : "span 1" }}>
                        {aiAnalysis.is_urgent && (
                          <div style={{ background: "#fef2f2", color: "#b91c1c", padding: "10px", borderRadius: "8px", fontWeight: "bold", marginBottom: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
                            <AlertCircle size={18}/> ¡ATENCIÓN! Esta donación ha sido marcada como URGENTE por la IA.
                          </div>
                        )}
                        <p style={{ margin: "0 0 8px" }}><strong style={{ color: "#7e22ce" }}>Categoría Sugerida:</strong> {aiAnalysis.category}</p>
                        <p style={{ margin: "0 0 8px" }}><strong style={{ color: "#7e22ce" }}>Valoración Estimada:</strong> {aiAnalysis.estimated_value}</p>
                        <p style={{ margin: "0 0 8px" }}><strong style={{ color: "#7e22ce" }}>Volumen Logístico:</strong> {aiAnalysis.logistics_volume}</p>
                      </div>

                      <div style={{ gridColumn: "span 1", borderLeft: "2px solid #f3e8ff", paddingLeft: "16px" }}>
                        <h4 style={{ margin: "0 0 10px", color: "#86198f" }}>🎯 Campañas Recomendadas</h4>
                        {aiAnalysis.suggested_campaigns && aiAnalysis.suggested_campaigns.length > 0 ? (
                          <ul style={{ paddingLeft: "20px", margin: 0, color: "#4b5563", fontSize: "0.95rem" }}>
                            {aiAnalysis.suggested_campaigns.map((c, i) => (
                              <li key={i} style={{ marginBottom: "6px" }}>
                                <strong>Campaña #{c.id} ({c.title || "Compatible"}):</strong> {c.reason}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p style={{ color: "#6b7280", margin: 0, fontStyle: "italic", fontSize: "0.95rem" }}>No se encontraron campañas activas que necesiten esto.</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* ACTION BLOCK FOR REVIEWING PENDING DONATIONS */}
                {selectedDonation.status === "pending" && (
                  <div className="profile-section" style={{ gridColumn: "span 3", background: "rgba(37, 99, 235, 0.03)", borderColor: "rgba(37, 99, 235, 0.15)" }}>
                    <h3>Acciones de Evaluación</h3>
                    <p style={{ color: "var(--text-light)", marginBottom: "12px" }}>
                      Como administrador, evalúa las evidencias y comprobantes adjuntos de esta donación antes de proceder a aceptarla o rechazarla.
                    </p>
                    <div style={{ display: "flex", gap: "12px" }}>
                      <button
                        className="primary-btn"
                        onClick={() => changeStatus(selectedDonation.id, "accepted")}
                        style={{ background: "var(--success)", boxShadow: "0 4px 12px rgba(22, 163, 74, 0.2)" }}
                      >
                        <Check size={16} /> Aceptar y Registrar Donación
                      </button>
                      <button
                        className="primary-btn"
                        onClick={() => changeStatus(selectedDonation.id, "rejected")}
                        style={{ background: "var(--secondary)", boxShadow: "0 4px 12px rgba(239, 68, 68, 0.2)" }}
                      >
                        <X size={16} /> Rechazar Donación
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* FOOTER */}
              <div className="modal-footer">
                <span style={{ fontSize: "0.85rem", color: "var(--text-light)" }}>
                  Fundación Unifranz - Panel de Control
                </span>
                <button className="cancel-btn" onClick={closeModal}>
                  Cerrar Detalles
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.type === "success" ? <CheckCircle size={18} style={{ color: "var(--success)" }} /> : <AlertCircle size={18} style={{ color: "var(--secondary)" }} />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Pickup Assign Modal */}
      <PickupAssignModal
        isOpen={showPickupModal}
        donation={pickupDonation}
        onClose={() => { setShowPickupModal(false); setPickupDonation(null); }}
      />
    </div>
  );
}

export default IncomigDonations;