import React, { useState, useEffect, useCallback } from "react";
import Sidebar from "../Sidebar";
import "./InventarioDonaciones.css";
import { API_URL } from "../../services/api";
import ConfirmModal from "../ConfirmModal/ConfirmModal";
import InventoryAgentsPanel from "./InventoryAgentsPanel";
import {
  getInventoryArbitration,
  getInventoryDeficits,
} from "../../services/agentService";
import {
  Search,
  HandCoins,
  Megaphone,
  CheckCircle,
  Clock,
  Send,
  FileText,
  DollarSign,
  Package,
  Bot,
  Route,
  AlertTriangle,
  Scale,
} from "lucide-react";

function InventarioDonaciones() {
  const [donations, setDonations] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("inventario");

  // Intelligent Agents Integration
  const [agentsPanelOpen, setAgentsPanelOpen] = useState(false);
  const [agentsPanelTab, setAgentsPanelTab] = useState("arbitrate");
  const [agentsFocusDonationId, setAgentsFocusDonationId] = useState(null);
  const [arbitrationByDonation, setArbitrationByDonation] = useState({});
  const [deficitsSummary, setDeficitsSummary] = useState({ deficits_count: 0, stagnant_count: 0 });

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [destinationFilter, setDestinationFilter] = useState("");

  // Distribution Modal States
  const [selectedDonation, setSelectedDonation] = useState(null);
  const [distributionCampaign, setDistributionCampaign] = useState("");
  const [distributionNotes, setDistributionNotes] = useState("");

  const [confirmState, setConfirmState] = useState({
    open: false,
    onConfirm: null,
    title: "",
    message: "",
    confirmText: "",
    variant: "warning",
    icon: undefined
  });

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));

  const token = localStorage.getItem("token");

  const openAgentsPanel = (tab = "arbitrate", donationId = null) => {
    setAgentsFocusDonationId(donationId);
    setAgentsPanelTab(tab);
    setAgentsPanelOpen(true);
  };

  const loadAgentsSummary = useCallback(async () => {
    try {
      const [arb, def] = await Promise.all([
        getInventoryArbitration(20),
        getInventoryDeficits(7),
      ]);
      const byDon = {};
      (arb?.decisions || []).forEach((d) => {
        byDon[d.donation_id] = d;
      });
      setArbitrationByDonation(byDon);
      setDeficitsSummary({
        deficits_count: def?.deficits_count || 0,
        stagnant_count: def?.stagnant_count || 0,
      });
    } catch {
      // No bloquear la vista si el usuario no tiene permisos IA
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };

      // Load all donations
      const donRes = await fetch(`${API_URL}/api/donations/all/`, { headers });
      const donData = await donRes.json();
      setDonations(Array.isArray(donData) ? donData : []);

      // Load active campaigns
      const campRes = await fetch(`${API_URL}/api/campaigns/`, { headers });
      const campData = await campRes.json();
      setCampaigns(campData.results || campData || []);

      loadAgentsSummary();
    } catch (error) {
      console.error("Error loading inventory and campaigns data", error);
    } finally {
      setLoading(false);
    }
  }, [token, loadAgentsSummary]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenDistribution = (donation) => {
    setSelectedDonation(donation);
    setDistributionCampaign("");
    setDistributionNotes("");
  };

  const handleCloseDistribution = () => {
    setSelectedDonation(null);
  };

  const submitDistribution = async () => {
    if (!distributionCampaign && selectedDonation?.destination_type === "campaign") {
      openConfirm({
        title: "Seleccionar campaña",
        message: "Por favor, selecciona la campaña de destino para realizar la distribución.",
        confirmText: "Entendido",
        variant: "warning",
        showCancel: false,
        onConfirm: closeConfirm
      });
      return;
    }

    try {
      const selectedCampObj = campaigns.find(c => String(c.id) === String(distributionCampaign));
      const campTitle = selectedCampObj ? selectedCampObj.title : "Fundación (General)";
      const descriptionText = `Distribuido a: ${campTitle}. Notas de entrega: ${distributionNotes}`;

      const res = await fetch(`${API_URL}/api/donations/${selectedDonation.id}/status/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          status: "distributed",
          description: descriptionText,
          campaign_id: distributionCampaign ? parseInt(distributionCampaign) : null
        })
      });

      if (!res.ok) {
        const errorData = await res.json();
        openConfirm({
          title: "Error al distribuir",
          message: `Ocurrió un error en el servidor: ${JSON.stringify(errorData)}`,
          confirmText: "Aceptar",
          variant: "danger",
          showCancel: false,
          onConfirm: closeConfirm
        });
        return;
      }

      openConfirm({
        title: "Distribución registrada",
        message: "La donación se ha marcado como Distribuida exitosamente y se ha descontado del inventario activo ✅",
        confirmText: "Aceptar",
        variant: "success",
        showCancel: false,
        onConfirm: () => {
          closeConfirm();
          handleCloseDistribution();
          loadData();
        }
      });

    } catch (err) {
      console.error(err);
      openConfirm({
        title: "Error",
        message: "Ocurrió un error de red al intentar registrar la distribución.",
        confirmText: "Aceptar",
        variant: "danger",
        showCancel: false,
        onConfirm: closeConfirm
      });
    }
  };

  // Condition: filter donations by active warehouse statuses (accepted or received)
  const acceptedDonations = donations.filter(d => d.status === "accepted" || d.status === "received");
  const distributedDonations = donations.filter(d => d.status === "distributed");

  // Filter lists based on search bar queries
  const getFilteredList = (list) => {
    let filtered = [...list];

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(d => 
        (d.donor?.username || "").toLowerCase().includes(q) ||
        (d.donor?.email || "").toLowerCase().includes(q) ||
        (d.notes || "").toLowerCase().includes(q) ||
        d.items?.some(item => (item.name || "").toLowerCase().includes(q))
      );
    }

    if (destinationFilter) {
      filtered = filtered.filter(d => d.destination_type === destinationFilter);
    }

    return filtered;
  };

  const activeInventoryList = getFilteredList(acceptedDonations);
  const deliveredHistoryList = getFilteredList(distributedDonations);

  // Statistics
  const activeCount = acceptedDonations.length;
  
  // Calculate total items (sum of item quantities in accepted donations)
  const totalActiveItems = acceptedDonations.reduce((acc, d) => {
    const itemSum = d.items?.reduce((sum, item) => sum + (item.quantity || 1), 0) || 0;
    return acc + itemSum;
  }, 0);

  // Calculate estimated total value (sum of estimated values in accepted donations)
  const totalActiveValue = acceptedDonations.reduce((acc, d) => {
    // Check if donation has cash amount or sum item values
    if (d.money_amount && parseFloat(d.money_amount) > 0) {
      return acc + parseFloat(d.money_amount);
    }
    const itemValueSum = d.items?.reduce((sum, item) => sum + (parseFloat(item.estimated_value) || 0), 0) || 0;
    return acc + itemValueSum;
  }, 0);

  const distributedCount = distributedDonations.length;

  const alertCount = (deficitsSummary.deficits_count || 0) + (deficitsSummary.stagnant_count || 0);

  return (
    <div className="layout inventario-layout">
      <Sidebar />

      <div className="inventario-container">
        {/* HEADER */}
        <div className="inventario-header">
          <div>
            <h1>Inventario y Distribución de Donaciones</h1>
            <p className="subtitle">
              Administra los bienes aceptados, conecta donaciones con solicitantes prioritarios y optimiza rutas de entrega
            </p>
          </div>
          <div className="inventario-header-actions">
            <button
              className="inv-agent-btn primary"
              onClick={() => openAgentsPanel("arbitrate")}
            >
              <Bot size={15} /> Agentes Logísticos IA
            </button>
            <button
              className="inv-agent-btn ghost"
              onClick={() => openAgentsPanel("route")}
            >
              <Route size={15} /> Ruta GPS (2-opt)
            </button>
            <button
              className={`inv-agent-btn ${alertCount > 0 ? "warn" : "ghost"}`}
              onClick={() => openAgentsPanel("deficits")}
            >
              <AlertTriangle size={15} /> Déficits{alertCount > 0 ? ` (${alertCount})` : ""}
            </button>
          </div>
        </div>

        {/* METRICS */}
        <div className="stats-grid">
          <div className="stat-card total">
            <div className="stat-info">
              <h3>Donaciones en Inventario</h3>
              <p className="stat-value">{activeCount} reg</p>
            </div>
            <div className="stat-icon-box">
              <Package size={24} />
            </div>
          </div>
          <div className="stat-card available">
            <div className="stat-info">
              <h3>Artículos Disponibles</h3>
              <p className="stat-value">{totalActiveItems} unidades</p>
            </div>
            <div className="stat-icon-box">
              <CheckCircle size={24} />
            </div>
          </div>
          <div className="stat-card hours">
            <div className="stat-info">
              <h3>Valor Estimado Stock</h3>
              <p className="stat-value">${totalActiveValue.toFixed(2)}</p>
            </div>
            <div className="stat-icon-box">
              <DollarSign size={24} />
            </div>
          </div>
          <div className="stat-card purple">
            <div className="stat-info">
              <h3>Donaciones Entregadas</h3>
              <p className="stat-value">{distributedCount} reg</p>
            </div>
            <div className="stat-icon-box">
              <HandCoins size={24} />
            </div>
          </div>
        </div>

        {/* NAVIGATION TABS */}
        <div className="tabs-navigation">
          <button
            className={`tab-nav-btn ${activeTab === "inventario" ? "active" : ""}`}
            onClick={() => setActiveTab("inventario")}
          >
            <Package size={16} />
            Inventario Activo ({activeInventoryList.length})
          </button>
          <button
            className={`tab-nav-btn ${activeTab === "historial" ? "active" : ""}`}
            onClick={() => setActiveTab("historial")}
          >
            <Clock size={16} />
            Historial de Distribuciones ({deliveredHistoryList.length})
          </button>
        </div>

        {/* FILTERS TOOLBAR */}
        <div className="toolbar-container">
          <div className="filters-row">
            <div className="search-box-wrapper">
              <Search size={18} />
              <input
                placeholder="Buscar por donante, notas o artículo..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <select value={destinationFilter} onChange={(e) => setDestinationFilter(e.target.value)}>
              <option value="">Destino original: Todos</option>
              <option value="foundation">Destinado a la Fundación</option>
              <option value="campaign">Destinado a una Campaña</option>
            </select>
          </div>
        </div>

        {/* MAIN PANEL CONTENT */}
        {loading ? (
          <div className="empty-state">
            <h3>Cargando inventario...</h3>
            <p>Conectando al almacén digital de la fundación</p>
          </div>
        ) : (
          <div className="items-list-wrapper">
            
            {/* TAB 1: ACTIVE INVENTORY */}
            {activeTab === "inventario" && (
              <>
                {activeInventoryList.map(donation => (
                  <div key={donation.id} className="donation-item-card">
                    <div className="card-header-row">
                      <div className="donor-info-block">
                        <span className="donor-name">Donación #{donation.id} - Aporte de {donation.donor?.username || "Donante Anónimo"}</span>
                        <span className="donation-date">
                          Recibido el {new Date(donation.created_at).toLocaleDateString()} a las {new Date(donation.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <span className="badge-tag accepted">
                          ACEPTADA
                        </span>
                        <span className={`badge-tag ${donation.destination_type === 'campaign' ? 'destination-campaign' : 'destination-foundation'}`}>
                          {donation.destination_type === "campaign" ? "Para Campaña" : "Para Fundación"}
                        </span>
                      </div>
                    </div>

                    {/* Show notes if any */}
                    {donation.notes && (
                      <p style={{ margin: "0 0 16px 0", fontSize: "0.9rem", color: "var(--text-light)", fontStyle: "italic" }}>
                        <strong>Notas del donante:</strong> "{donation.notes}"
                      </p>
                    )}

                    {/* Sub-items table */}
                    {donation.items && donation.items.length > 0 ? (
                      <div className="items-table-wrapper">
                        <table className="items-table">
                          <thead>
                            <tr>
                              <th>Artículo</th>
                              <th>Estado de conservación</th>
                              <th>Cantidad</th>
                              <th>Valor estimado</th>
                            </tr>
                          </thead>
                          <tbody>
                            {donation.items.map(item => (
                              <tr key={item.id}>
                                <td><strong>{item.name}</strong></td>
                                <td>
                                  <span className={`condition-pill ${item.condition}`}>
                                    {item.condition === 'new' ? 'Nuevo' : item.condition === 'good' ? 'Buen estado' : 'Usado'}
                                  </span>
                                </td>
                                <td>{item.quantity} unidades</td>
                                <td>${parseFloat(item.estimated_value || 0).toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ padding: "10px 12px", background: "#f8fafc", borderRadius: "10px", fontSize: "0.9rem", display: "flex", gap: "8px", alignItems: "center" }}>
                        <DollarSign size={16} color="var(--success)" />
                        <span>Aporte monetario directo de: <strong>${parseFloat(donation.money_amount || 0).toFixed(2)} USD</strong></span>
                      </div>
                    )}

                    {/* ÁRBITRO IA INLINE */}
                    {arbitrationByDonation[donation.id] && (
                      <div className="iap-arb-bar">
                        <div className="iap-arb-text">
                          <Scale size={14} color="#0d9488" />
                          <span>
                            <strong>Árbitro IA:</strong>{" "}
                            {arbitrationByDonation[donation.id].recommended_label}
                          </span>
                        </div>
                        <button
                          className="inv-agent-mini-btn"
                          onClick={() => openAgentsPanel("triage", donation.id)}
                        >
                          Ver Triaje &amp; Match
                        </button>
                      </div>
                    )}

                    <div className="card-footer-row">
                      <span className="value-amount">
                        Valor Total: ${parseFloat(donation.money_amount || donation.items?.reduce((sum, i) => sum + (parseFloat(i.estimated_value) || 0), 0) || 0).toFixed(2)}
                      </span>
                      <div className="card-footer-actions">
                        <button
                          className="inv-agent-btn ghost"
                          onClick={() => openAgentsPanel("triage", donation.id)}
                          title="Evaluar solicitantes compatibles con IA"
                        >
                          <Bot size={15} /> Emparejar IA
                        </button>
                        <button className="primary-btn" onClick={() => handleOpenDistribution(donation)}>
                          <Send size={15} />
                          Entregar / Distribuir
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                {activeInventoryList.length === 0 && (
                  <div className="empty-state">
                    <h3>No hay donaciones aceptadas en inventario</h3>
                    <p>Las donaciones que apruebes en el panel de donaciones entrantes se verán reflejadas aquí automáticamente.</p>
                  </div>
                )}
              </>
            )}

            {/* TAB 2: DELIVERED HISTORY */}
            {activeTab === "historial" && (
              <>
                {deliveredHistoryList.map(donation => {
                  // Extract tracking log for distribution if exists
                  const distLog = donation.tracking?.find(t => t.event === "distributed");
                  
                  return (
                    <div key={donation.id} className="donation-item-card" style={{ opacity: 0.9 }}>
                      <div className="card-header-row">
                        <div className="donor-info-block">
                          <span className="donor-name">Donación #{donation.id} - Aporte de {donation.donor?.username || "Donante Anónimo"}</span>
                          <span className="donation-date">
                            Recibido el {new Date(donation.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: "8px" }}>
                          <span className="badge-tag distributed">
                            DISTRIBUIDA
                          </span>
                          <span className={`badge-tag ${donation.destination_type === 'campaign' ? 'destination-campaign' : 'destination-foundation'}`}>
                            {donation.destination_type === "campaign" ? "Campaña" : "Fundación"}
                          </span>
                        </div>
                      </div>

                      {/* Sub-items table */}
                      {donation.items && donation.items.length > 0 ? (
                        <div className="items-table-wrapper">
                          <table className="items-table">
                            <thead>
                              <tr>
                                <th>Artículo</th>
                                <th>Estado</th>
                                <th>Cantidad</th>
                                <th>Valor estimado</th>
                              </tr>
                            </thead>
                            <tbody>
                              {donation.items.map(item => (
                                <tr key={item.id}>
                                  <td>{item.name}</td>
                                  <td>
                                    <span className={`condition-pill ${item.condition}`}>
                                      {item.condition === 'new' ? 'Nuevo' : item.condition === 'good' ? 'Buen estado' : 'Usado'}
                                    </span>
                                  </td>
                                  <td>{item.quantity} unidades</td>
                                  <td>${parseFloat(item.estimated_value || 0).toFixed(2)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div style={{ padding: "10px 12px", background: "#f8fafc", borderRadius: "10px", fontSize: "0.9rem" }}>
                          Aporte monetario de: <strong>${parseFloat(donation.money_amount || 0).toFixed(2)} USD</strong>
                        </div>
                      )}

                      {/* Display distribution logs */}
                      <div className="distribution-details-block">
                        <h4>Detalle del Despacho / Entrega</h4>
                        <p>
                          {distLog ? distLog.description : "No se registraron observaciones de entrega."}
                        </p>
                        {distLog && (
                          <span style={{ fontSize: "0.75rem", color: "#7e22ce", marginTop: "4px", display: "block" }}>
                            Registrado el {new Date(distLog.created_at).toLocaleDateString()} a las {new Date(distLog.created_at).toLocaleTimeString()}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {deliveredHistoryList.length === 0 && (
                  <div className="empty-state">
                    <h3>No hay registros de donaciones entregadas</h3>
                    <p>Comienza a distribuir donaciones del inventario activo para registrar los primeros movimientos.</p>
                  </div>
                )}
              </>
            )}

          </div>
        )}
      </div>

      {/* DISTRIBUTION MODAL */}
      {selectedDonation && (
        <div className="modal-overlay">
          <div className="distribution-modal">
            <div className="modal-header">
              <h2>Registrar Entrega de Donación #{selectedDonation.id}</h2>
              <button onClick={handleCloseDistribution}>✕</button>
            </div>
            
            <div className="modal-body">
              <p style={{ margin: "0 0 10px 0", fontSize: "0.9rem", color: "var(--text-light)" }}>
                Estás a punto de registrar la salida física del inventario para esta donación.
              </p>

              <div className="form-group">
                <label><Megaphone size={13} /> Seleccionar Campaña Destino</label>
                <select
                  value={distributionCampaign}
                  onChange={(e) => setDistributionCampaign(e.target.value)}
                >
                  <option value="">Seleccionar campaña...</option>
                  {campaigns.map(c => (
                    <option key={c.id} value={c.id}>{c.title} ({c.city})</option>
                  ))}
                </select>
                <span style={{ fontSize: "0.78rem", color: "var(--text-light)", marginTop: "2px" }}>
                  Si la donación era originalmente destinada a la fundación, puedes dejar este campo vacío.
                </span>
              </div>

              <div className="form-group">
                <label><FileText size={13} /> Observaciones / Notas del Despacho</label>
                <textarea
                  rows="4"
                  placeholder="Ej: Lote entregado al coordinador regional. Entregado en caja sellada con remito #1234..."
                  value={distributionNotes}
                  onChange={(e) => setDistributionNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-footer">
              <button className="cancel-btn" onClick={handleCloseDistribution}>
                Cancelar
              </button>
              <button className="primary-btn" onClick={submitDistribution}>
                <Send size={16} /> Confirmar Despacho
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION / POPUP DIALOG */}
      <ConfirmModal
        isOpen={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmText={confirmState.confirmText}
        variant={confirmState.variant}
        icon={confirmState.icon}
        onConfirm={confirmState.onConfirm}
        onCancel={closeConfirm}
      />

      {/* PANEL MULTI-AGENTE DE INVENTARIO Y ENTREGAS */}
      <InventoryAgentsPanel
        isOpen={agentsPanelOpen}
        initialTab={agentsPanelTab}
        focusDonationId={agentsFocusDonationId}
        onClose={() => setAgentsPanelOpen(false)}
        onInventoryUpdated={loadData}
      />
    </div>
  );
}

export default InventarioDonaciones;
