import React, { useCallback, useEffect, useMemo, useState } from "react";
import Sidebar from "../Sidebar";
import "./incomingDonations.css";
import { API_URL } from "../../services/api";
import { getDonations, updateDonationStatus } from "../../services/donationService";
import { getIncomingDonationsAudit, scanIncomingDonationsAudit } from "../../services/agentService";
import { GoogleMap, LoadScript, Marker } from "@react-google-maps/api";
import PickupAssignModal from "./PickupAssignModal";
import IncomingDonationsAuditModal from "./IncomingDonationsAuditModal";
import {
  Coins,
  Clock,
  CheckCircle,
  XCircle,
  Eye,
  Check,
  X,
  Search,
  AlertCircle,
  Truck,
  Sparkles,
  Download,
  PackageCheck,
} from "lucide-react";

const STATUS_META = {
  pending: { label: "Pendiente", cls: "warn" },
  accepted: { label: "Aceptada", cls: "ok" },
  received: { label: "Recibida", cls: "ok" },
  distributed: { label: "Distribuida", cls: "ok" },
  rejected: { label: "Rechazada", cls: "danger" },
  cancelled: { label: "Cancelada", cls: "danger" },
};

function IncomingDonations() {
  const [donations, setDonations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [orderBy, setOrderBy] = useState("id_desc");
  const [statusFilter, setStatusFilter] = useState("");
  const [onlyPickup, setOnlyPickup] = useState(false);
  const [toast, setToast] = useState(null);

  const token = localStorage.getItem("token");
  const [selectedDonation, setSelectedDonation] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [pickupDonation, setPickupDonation] = useState(null);
  const [showPickupModal, setShowPickupModal] = useState(false);

  const [aiAnalysis, setAiAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);

  const [auditOpen, setAuditOpen] = useState(false);
  const [auditData, setAuditData] = useState(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditScanning, setAuditScanning] = useState(false);

  const showToastMessage = useCallback((message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3600);
  }, []);

  const loadDonations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getDonations(token);
      const data = res.data;
      setDonations(Array.isArray(data) ? data : data.results || []);
    } catch (error) {
      console.error("Error loading donations", error);
      showToastMessage("Error al conectar con el servidor", "error");
    } finally {
      setLoading(false);
    }
  }, [token, showToastMessage]);

  useEffect(() => {
    loadDonations();
  }, [loadDonations]);

  const openReview = (donation) => {
    setSelectedDonation(donation);
    setAiAnalysis(null);
    setShowModal(true);
  };

  const closeModal = () => {
    setSelectedDonation(null);
    setShowModal(false);
  };

  const handleAnalyzeDonation = async (donationId) => {
    try {
      setAnalyzing(true);
      setAiAnalysis(null);
      const res = await fetch(`${API_URL}/api/donations/${donationId}/analyze/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAiAnalysis(data);
      } else {
        showToastMessage("Error al analizar con IA", "error");
      }
    } catch (e) {
      showToastMessage("Fallo de conexión", "error");
    } finally {
      setAnalyzing(false);
    }
  };

  const changeStatus = async (id, status) => {
    try {
      const label = STATUS_META[status]?.label || status;
      await updateDonationStatus(id, status, `Estado cambiado a ${label}`);
      showToastMessage(`Donación #${id} actualizada a ${label}.`, "success");
      loadDonations();
      if (selectedDonation && selectedDonation.id === id) {
        setSelectedDonation((prev) => ({ ...prev, status }));
      }
    } catch (error) {
      console.error(error);
      showToastMessage("Error al cambiar el estado de la donación", "error");
    }
  };

  const handleOpenAudit = async () => {
    setAuditOpen(true);
    setAuditLoading(true);
    try {
      const data = await getIncomingDonationsAudit(48);
      setAuditData(data);
    } catch (e) {
      showToastMessage("Error al consultar Agente Auditor", "error");
    } finally {
      setAuditLoading(false);
    }
  };

  const handleScanAudit = async () => {
    setAuditScanning(true);
    try {
      const data = await scanIncomingDonationsAudit(48);
      if (data?.audit) setAuditData(data.audit);
      showToastMessage(`Escaneo completado: ${data?.alerts_created || 0} alerta(s) nueva(s)`, "success");
    } catch (e) {
      showToastMessage("Error al ejecutar escaneo proactivo", "error");
    } finally {
      setAuditScanning(false);
    }
  };

  const processed = useMemo(() => {
    let data = [...donations];

    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (d) =>
          (d.donor?.username || "").toLowerCase().includes(q) ||
          (d.donor?.email || "").toLowerCase().includes(q) ||
          (d.destination_type || "").toLowerCase().includes(q) ||
          (d.campaign?.title || "").toLowerCase().includes(q) ||
          String(d.id).includes(q)
      );
    }

    if (statusFilter) {
      data = data.filter((d) => d.status === statusFilter);
    }

    if (onlyPickup) {
      data = data.filter((d) => Boolean(d.requires_pickup));
    }

    if (orderBy === "id_asc") data.sort((a, b) => a.id - b.id);
    if (orderBy === "id_desc") data.sort((a, b) => b.id - a.id);
    if (orderBy === "amount_desc") {
      data.sort((a, b) => (parseFloat(b.money_amount) || 0) - (parseFloat(a.money_amount) || 0));
    }

    return data;
  }, [donations, search, statusFilter, onlyPickup, orderBy]);

  const handleExportCSV = () => {
    const headers = ["ID", "Donante", "Email", "Destino", "Monto_Bs", "Recojo", "Estado", "Fecha"];
    const rows = processed.map((d) => [
      d.id,
      `"${(d.donor?.username || "Anonimo").replace(/"/g, '""')}"`,
      `"${(d.donor?.email || "").replace(/"/g, '""')}"`,
      `"${(d.campaign?.title || d.destination_type || "Fundacion").replace(/"/g, '""')}"`,
      parseFloat(d.money_amount || 0),
      d.requires_pickup ? "Si" : "No",
      d.status,
      d.created_at || "",
    ].join(","));
    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `donaciones_entrantes_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getDonorInitials = (donor) => {
    if (!donor) return "D";
    return (donor.username?.[0] || donor.email?.[0] || "D").toUpperCase();
  };

  const formatDate = (dateString) => {
    try {
      return new Date(dateString).toLocaleDateString("es-ES", { year: "numeric", month: "short", day: "numeric" });
    } catch {
      return dateString;
    }
  };

  const totalReceived = donations
    .filter((d) => ["accepted", "received", "distributed"].includes(d.status))
    .reduce((sum, d) => sum + (parseFloat(d.money_amount) || 0), 0);

  const pendingCount = donations.filter((d) => d.status === "pending").length;
  const acceptedCount = donations.filter((d) => ["accepted", "received", "distributed"].includes(d.status)).length;
  const pickupPendingCount = donations.filter((d) => d.requires_pickup && d.status === "pending").length;

  return (
    <div className="layout">
      <Sidebar />

      <div className="don-container">
        <div className="don-header">
          <div>
            <h1>Control de Donaciones Entrantes</h1>
            <p>Validación de aportes, asignación de recojos con IA y recepción hacia inventario</p>
          </div>
          <div className="don-header-actions">
            <button className="don-btn ai" onClick={handleOpenAudit}>
              <Sparkles size={15} /> Auditoría IA
            </button>
            <button className="don-btn" onClick={handleExportCSV}>
              <Download size={15} /> Exportar CSV
            </button>
          </div>
        </div>

        <div className="don-kpi-grid">
          <div className="don-kpi-card">
            <div>
              <span>Recaudado Validado</span>
              <strong>{totalReceived.toLocaleString()} Bs</strong>
            </div>
            <Coins size={18} color="#16a34a" />
          </div>
          <div className="don-kpi-card">
            <div>
              <span>Pendientes</span>
              <strong>{pendingCount}</strong>
            </div>
            <Clock size={18} color="#d97706" />
          </div>
          <div className="don-kpi-card">
            <div>
              <span>Aceptadas / Recibidas</span>
              <strong>{acceptedCount}</strong>
            </div>
            <CheckCircle size={18} color="#2563eb" />
          </div>
          <div className="don-kpi-card">
            <div>
              <span>Recojos Pendientes</span>
              <strong>{pickupPendingCount}</strong>
            </div>
            <Truck size={18} color="#475569" />
          </div>
        </div>

        <div className="don-toolbar">
          <div className="don-pills">
            {[
              { id: "", label: `Todas (${donations.length})` },
              { id: "pending", label: `Pendientes (${pendingCount})` },
              { id: "accepted", label: "Aceptadas" },
              { id: "received", label: "Recibidas" },
              { id: "rejected", label: "Rechazadas" },
            ].map((p) => (
              <button
                key={p.id || "all"}
                className={`don-pill ${statusFilter === p.id ? "active" : ""}`}
                onClick={() => setStatusFilter(p.id)}
              >
                {p.label}
              </button>
            ))}
            <button
              className={`don-pill ${onlyPickup ? "active" : ""}`}
              onClick={() => setOnlyPickup((v) => !v)}
            >
              Solo con recojo
            </button>
          </div>

          <div className="don-filters-row">
            <div className="don-search-wrap">
              <Search size={15} />
              <input
                placeholder="Buscar por ID, donante o campaña..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select value={orderBy} onChange={(e) => setOrderBy(e.target.value)}>
              <option value="id_desc">Más recientes</option>
              <option value="id_asc">Más antiguas</option>
              <option value="amount_desc">Mayor monto</option>
            </select>

            <span style={{ fontSize: "0.8rem", color: "#64748b", fontWeight: 600 }}>
              {processed.length} resultados
            </span>
          </div>
        </div>

        <div className="don-table-wrap">
          {loading ? (
            <div style={{ textAlign: "center", padding: "32px", color: "#64748b" }}>
              Cargando donaciones...
            </div>
          ) : (
            <>
              <table className="don-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Donante</th>
                    <th>Destino</th>
                    <th>Monto / Ítems</th>
                    <th>Recojo</th>
                    <th>Estado</th>
                    <th>Fecha</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {processed.map((d) => {
                    const st = STATUS_META[d.status] || { label: d.status, cls: "" };
                    return (
                      <tr key={d.id}>
                        <td><strong>#{d.id}</strong></td>
                        <td>
                          <div className="donor-profile-col">
                            <div className="donor-avatar">{getDonorInitials(d.donor)}</div>
                            <div>
                              <div style={{ fontWeight: 600, color: "#0f172a" }}>{d.donor?.username || "Anónimo"}</div>
                              <div style={{ fontSize: "0.75rem", color: "#64748b" }}>{d.donor?.email || "Sin email"}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="don-chip">
                            {d.campaign ? d.campaign.title : d.destination_type === "campaign" ? "Campaña" : "Fundación"}
                          </span>
                        </td>
                        <td>
                          <strong style={{ color: "#0f172a" }}>
                            {parseFloat(d.money_amount || 0) > 0
                              ? `${parseFloat(d.money_amount).toLocaleString()} Bs`
                              : `${d.items?.length || 0} ítem(s)`}
                          </strong>
                        </td>
                        <td>
                          {d.requires_pickup ? (
                            <span className="don-chip warn" title={d.pickup_address}>
                              <Truck size={12} /> Sí
                            </span>
                          ) : (
                            <span style={{ fontSize: "0.78rem", color: "#94a3b8" }}>No</span>
                          )}
                        </td>
                        <td>
                          <span className={`don-chip ${st.cls}`}>{st.label}</span>
                        </td>
                        <td>{formatDate(d.created_at)}</td>
                        <td>
                          <div className="don-actions">
                            <button className="don-small-btn" onClick={() => openReview(d)}>
                              <Eye size={13} /> Revisar
                            </button>

                            {d.requires_pickup && (
                              <button
                                className="don-small-btn ai"
                                onClick={() => {
                                  setPickupDonation(d);
                                  setShowPickupModal(true);
                                }}
                                title="Asignar voluntario de recojo con IA"
                              >
                                <Sparkles size={13} /> Recojo
                              </button>
                            )}

                            {d.status === "pending" && (
                              <>
                                <button className="don-small-btn ok" onClick={() => changeStatus(d.id, "accepted")}>
                                  <Check size={13} /> Aceptar
                                </button>
                                <button className="don-small-btn danger" onClick={() => changeStatus(d.id, "rejected")}>
                                  <X size={13} /> Rechazar
                                </button>
                              </>
                            )}

                            {d.status === "accepted" && (
                              <button className="don-small-btn ok" onClick={() => changeStatus(d.id, "received")}>
                                <PackageCheck size={13} /> Recibida
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {processed.length === 0 && (
                <div style={{ textAlign: "center", padding: "32px", color: "#64748b" }}>
                  No se encontraron donaciones con los filtros aplicados.
                </div>
              )}
            </>
          )}
        </div>

        {/* DETAIL FLAT MODAL */}
        {showModal && selectedDonation && (
          <div className="modal-overlay" onClick={closeModal}>
            <div
              className="modal"
              style={{ maxWidth: "1140px", width: "96%", padding: 0, display: "flex", flexDirection: "column", maxHeight: "90vh" }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <h2>Revisión de Donación #{selectedDonation.id}</h2>
                  <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "#64748b" }}>
                    {selectedDonation.donor?.username || "Donante Anónimo"} · {formatDate(selectedDonation.created_at)}
                  </p>
                </div>
                <button className="cancel-btn" onClick={closeModal}>✕</button>
              </div>

              <div className="don-modal-grid">
                {/* GENERAL */}
                <div className="don-panel-card">
                  <h3>Información General</h3>
                  <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px", padding: "10px", textAlign: "center" }}>
                    <strong style={{ fontSize: "1.35rem", color: "#0f172a", display: "block" }}>
                      {parseFloat(selectedDonation.money_amount || 0).toLocaleString()} Bs
                    </strong>
                    <span style={{ fontSize: "0.74rem", color: "#64748b" }}>Monto Aportado</span>
                  </div>
                  <div style={{ fontSize: "0.84rem" }}>
                    <strong>Estado: </strong>
                    <span className={`don-chip ${STATUS_META[selectedDonation.status]?.cls || ""}`}>
                      {STATUS_META[selectedDonation.status]?.label || selectedDonation.status}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.82rem", color: "#475569" }}>
                    <strong>Destino: </strong>
                    {selectedDonation.campaign ? selectedDonation.campaign.title : "Fundación General"}
                  </div>
                  <div style={{ fontSize: "0.82rem", color: "#475569" }}>
                    <strong>Notas: </strong>
                    {selectedDonation.notes || "Sin notas adicionales."}
                  </div>

                  {selectedDonation.status === "pending" && (
                    <div style={{ display: "flex", gap: "8px", marginTop: "6px" }}>
                      <button className="don-btn success" style={{ flex: 1, justifyContent: "center" }} onClick={() => changeStatus(selectedDonation.id, "accepted")}>
                        <Check size={14} /> Aceptar
                      </button>
                      <button className="don-btn danger" style={{ flex: 1, justifyContent: "center" }} onClick={() => changeStatus(selectedDonation.id, "rejected")}>
                        <X size={14} /> Rechazar
                      </button>
                    </div>
                  )}
                  {selectedDonation.status === "accepted" && (
                    <button className="don-btn success" style={{ justifyContent: "center", marginTop: "6px" }} onClick={() => changeStatus(selectedDonation.id, "received")}>
                      <PackageCheck size={14} /> Marcar como Recibida
                    </button>
                  )}
                </div>

                {/* ITEMS & PICKUP */}
                <div className="don-panel-card">
                  <h3>Ítems y Logística de Recojo</h3>
                  {selectedDonation.items?.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      {selectedDonation.items.map((item) => (
                        <div key={item.id} className="don-agent-row">
                          <div>
                            <strong style={{ fontSize: "0.84rem", color: "#0f172a" }}>{item.name}</strong>
                            <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                              Cant: {item.quantity} · Condición: {item.condition || "N/A"}
                            </div>
                          </div>
                          <span className="don-chip">{item.estimated_value || 0} Bs</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span style={{ fontSize: "0.82rem", color: "#64748b" }}>Aporte exclusivamente monetario.</span>
                  )}

                  {selectedDonation.requires_pickup && (
                    <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "6px", padding: "10px", marginTop: "4px" }}>
                      <strong style={{ fontSize: "0.82rem", color: "#92400e", display: "flex", alignItems: "center", gap: "5px" }}>
                        <Truck size={14} /> Recojo a Domicilio
                      </strong>
                      <div style={{ fontSize: "0.78rem", color: "#78350f", margin: "4px 0 8px" }}>
                        {selectedDonation.pickup_address}
                      </div>
                      {selectedDonation.pickup_lat && selectedDonation.pickup_lng && (
                        <div style={{ height: "150px", width: "100%", borderRadius: "6px", overflow: "hidden", border: "1px solid #fde68a" }}>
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

                {/* EVIDENCE & AI */}
                <div className="don-panel-card">
                  <h3>Comprobantes y Análisis IA</h3>
                  {selectedDonation.images?.length > 0 ? (
                    <div className="don-images-grid">
                      {selectedDonation.images.map((img) => (
                        <img
                          key={img.id}
                          src={img.image || "/default-image.png"}
                          alt="Comprobante"
                          className="don-img"
                          onError={(e) => {
                            e.target.src = "/default-image.png";
                          }}
                        />
                      ))}
                    </div>
                  ) : (
                    <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Sin comprobantes adjuntos.</span>
                  )}

                  <div style={{ marginTop: "6px", paddingTop: "8px", borderTop: "1px solid #e2e8f0" }}>
                    {!aiAnalysis && !analyzing && (
                      <button className="don-btn ai" style={{ width: "100%", justifyContent: "center" }} onClick={() => handleAnalyzeDonation(selectedDonation.id)}>
                        <Sparkles size={14} /> Analizar y Cruzar con Campañas IA
                      </button>
                    )}
                    {analyzing && (
                      <div style={{ fontSize: "0.8rem", color: "#3730a3", fontWeight: 600 }}>
                        Analizando ítems y buscando campañas compatibles...
                      </div>
                    )}
                    {aiAnalysis && (
                      <div style={{ background: "#ffffff", border: "1px solid #c7d2fe", borderRadius: "6px", padding: "10px", fontSize: "0.8rem", display: "flex", flexDirection: "column", gap: "4px" }}>
                        {aiAnalysis.is_urgent && (
                          <span className="don-chip danger">Marcada como URGENTE por IA</span>
                        )}
                        <div><strong>Categoría:</strong> {aiAnalysis.category}</div>
                        <div><strong>Valoración:</strong> {aiAnalysis.estimated_value}</div>
                        <div><strong>Volumen:</strong> {aiAnalysis.logistics_volume}</div>
                        {aiAnalysis.suggested_campaigns?.length > 0 && (
                          <div style={{ marginTop: "4px" }}>
                            <strong>Campañas recomendadas:</strong>
                            <ul style={{ margin: "4px 0 0", paddingLeft: "16px" }}>
                              {aiAnalysis.suggested_campaigns.map((c, i) => (
                                <li key={i}>#{c.id} {c.title}: {c.reason}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button className="don-btn" onClick={closeModal}>Cerrar</button>
              </div>
            </div>
          </div>
        )}
      </div>

      <IncomingDonationsAuditModal
        isOpen={auditOpen}
        onClose={() => setAuditOpen(false)}
        data={auditData}
        loading={auditLoading}
        scanning={auditScanning}
        onScan={handleScanAudit}
        onOpenReviewById={(id) => {
          const found = donations.find((d) => d.id === id);
          if (found) openReview(found);
        }}
        onOpenPickupById={(id) => {
          const found = donations.find((d) => d.id === id);
          if (found) {
            setPickupDonation(found);
            setShowPickupModal(true);
          }
        }}
      />

      <PickupAssignModal
        isOpen={showPickupModal}
        donation={pickupDonation}
        onClose={() => {
          setShowPickupModal(false);
          setPickupDonation(null);
        }}
      />

      {toast && (
        <div className="don-toast">
          {toast.type === "success" ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default IncomingDonations;
