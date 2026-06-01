import React, { useState, useEffect } from "react";
import Sidebar from "../Sidebar";
import "./RecursosCampanas.css";
import { API_URL } from "../../services/api";
import ConfirmModal from "../ConfirmModal/ConfirmModal";
import {
  Megaphone,
  Briefcase,
  HandCoins,
  Package,
  Clock,
  Plus,
  Send,
  Calendar,
  MapPin,
  Target,
  ClipboardList,
  AlertTriangle,
  UserCheck
} from "lucide-react";

function RecursosCampanas() {
  const [campaigns, setCampaigns] = useState([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState("");
  const [campaignDonations, setCampaignDonations] = useState([]);
  const [campaignActivities, setCampaignActivities] = useState([]);
  const [allTasks, setAllTasks] = useState([]);
  const [loadingResources, setLoadingResources] = useState(false);
  const [activeTab, setActiveTab] = useState("inventario");

  // Create Task Modal States
  const [selectedItemForTask, setSelectedItemForTask] = useState(null);
  const [taskForm, setTaskForm] = useState({
    title: "",
    description: "",
    location: "",
    city: "",
    required_volunteers: 1,
    priority: "medium",
    scheduled_date: "",
    deadline: ""
  });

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

  // Fetch campaigns on load
  useEffect(() => {
    const fetchCampaigns = async () => {
      try {
        const res = await fetch(`${API_URL}/api/campaigns/`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await res.json();
        const campaignsList = data.results || data;
        setCampaigns(campaignsList);
        
        // Select first campaign if list is not empty
        if (campaignsList.length > 0) {
          setSelectedCampaignId(campaignsList[0].id);
        }
      } catch (err) {
        console.error("Error fetching campaigns list", err);
      }
    };
    fetchCampaigns();
  }, []);

  // Fetch campaign resources when selected campaign changes
  const fetchCampaignResources = async (campaignId) => {
    if (!campaignId) return;
    setLoadingResources(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };

      // Load donations for this campaign
      const donRes = await fetch(`${API_URL}/api/campaigns/${campaignId}/donations/`, { headers });
      const donData = await donRes.json();
      setCampaignDonations(donData);

      // Load activities for this campaign
      const actRes = await fetch(`${API_URL}/api/campaigns/${campaignId}/activities/`, { headers });
      const actData = await actRes.json();
      setCampaignActivities(actData);

      // Load all tasks to filter client-side
      const tasksRes = await fetch(`${API_URL}/api/tasks/`, { headers });
      const tasksData = await tasksRes.json();
      setAllTasks(tasksData.results || tasksData);

    } catch (err) {
      console.error("Error loading campaign resources", err);
    } finally {
      setLoadingResources(false);
    }
  };

  useEffect(() => {
    if (selectedCampaignId) {
      fetchCampaignResources(selectedCampaignId);
    }
  }, [selectedCampaignId]);

  const handleCampaignChange = (e) => {
    setSelectedCampaignId(e.target.value);
  };

  // Open Task modal and prefill data based on warehouse item
  const handleOpenCreateTask = (item, donationId) => {
    const selectedCamp = campaigns.find(c => c.id == selectedCampaignId);
    setSelectedItemForTask({ ...item, donationId });
    setTaskForm({
      title: `Distribución de ${item.name}`,
      description: `Entregar ${item.quantity} unidades de ${item.name} (${item.condition === 'new' ? 'Nuevo' : item.condition === 'good' ? 'Buen estado' : 'Usado'}) pertenecientes al lote de donación #${donationId} a los beneficiarios de la campaña.`,
      location: selectedCamp ? (selectedCamp.city || "") : "",
      city: selectedCamp ? (selectedCamp.city || "") : "",
      required_volunteers: 2,
      priority: "medium",
      scheduled_date: "",
      deadline: ""
    });
  };

  const handleCloseCreateTask = () => {
    setSelectedItemForTask(null);
  };

  const submitCreateTask = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_URL}/api/tasks/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          title: taskForm.title,
          description: taskForm.description,
          location: taskForm.location,
          city: taskForm.city,
          required_volunteers: parseInt(taskForm.required_volunteers),
          priority: taskForm.priority,
          status: "open",
          campaign: parseInt(selectedCampaignId),
          donation: selectedItemForTask.donationId,
          scheduled_date: taskForm.scheduled_date ? new Date(taskForm.scheduled_date).toISOString() : null,
          deadline: taskForm.deadline ? new Date(taskForm.deadline).toISOString() : null,
          required_skills: []
        })
      });

      if (!res.ok) {
        const errorData = await res.json();
        openConfirm({
          title: "Error al crear tarea",
          message: typeof errorData === 'object' ? JSON.stringify(errorData) : String(errorData),
          confirmText: "Entendido",
          variant: "danger",
          showCancel: false,
          onConfirm: closeConfirm
        });
        return;
      }

      openConfirm({
        title: "Tarea creada",
        message: "Se ha registrado la tarea de distribución con éxito. Los voluntarios ya pueden postularse ✅",
        confirmText: "Aceptar",
        variant: "success",
        showCancel: false,
        onConfirm: () => {
          closeConfirm();
          handleCloseCreateTask();
          fetchCampaignResources(selectedCampaignId);
        }
      });

    } catch (err) {
      console.error(err);
      openConfirm({
        title: "Error",
        message: "Ocurrió un error al intentar crear la tarea de distribución.",
        confirmText: "Aceptar",
        variant: "danger",
        showCancel: false,
        onConfirm: closeConfirm
      });
    }
  };

  // filter donations for selected campaign
  // 1. Monetary funds: donations with money_amount > 0 and status in ('accepted', 'distributed')
  const monetaryFundsList = campaignDonations.filter(d => 
    d.money_amount && parseFloat(d.money_amount) > 0 && 
    (d.status === "accepted" || d.status === "distributed")
  );

  // 2. Physical Local Warehouse: items belonging to distributed donations
  const physicalItemsList = [];
  campaignDonations.forEach(d => {
    if (d.status === "distributed" && d.items) {
      d.items.forEach(item => {
        physicalItemsList.push({
          ...item,
          donor: d.donor,
          donationId: d.id,
          receivedAt: d.created_at
        });
      });
    }
  });

  // 3. Campaign Tasks: Tasks belonging to this campaign
  const campaignTasksList = allTasks.filter(t => t.campaign === parseInt(selectedCampaignId));

  // Summary Metrics
  const activeCampaign = campaigns.find(c => c.id == selectedCampaignId);
  const totalMoneyFund = monetaryFundsList.reduce((acc, d) => acc + parseFloat(d.money_amount), 0);
  const totalPhysicalItemsQty = physicalItemsList.reduce((acc, item) => acc + (item.quantity || 1), 0);
  const totalTasksCount = campaignTasksList.length;

  return (
    <div className="layout">
      <Sidebar />

      <div className="recursos-container">
        
        {/* HEADER */}
        <div className="recursos-header">
          <h1>Gestión de Recursos de Campaña</h1>
          <p className="subtitle">Monitorea el inventario físico local, los fondos financieros y asigna tareas de reparto a los voluntarios</p>
        </div>

        {/* CAMPAIGN SELECTOR */}
        <div className="campaign-selector-box">
          <label><Megaphone size={14} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} /> Seleccionar Campaña para Inspección</label>
          <select value={selectedCampaignId} onChange={handleCampaignChange}>
            <option value="">Seleccionar una campaña...</option>
            {campaigns.map(c => (
              <option key={c.id} value={c.id}>{c.title} ({c.city})</option>
            ))}
          </select>
        </div>

        {selectedCampaignId ? (
          loadingResources ? (
            <div className="empty-state">
              <h3>Cargando inventario local...</h3>
              <p>Consultando recursos en tránsito e inventario asignado</p>
            </div>
          ) : (
            <div className="campaign-details-grid">
              
              {/* METRICS */}
              <div className="stats-grid">
                <div className="stat-card total">
                  <div className="stat-info">
                    <h3>Fondos Financieros</h3>
                    <p className="stat-value">${totalMoneyFund.toFixed(2)}</p>
                  </div>
                  <div className="stat-icon-box">
                    <HandCoins size={24} />
                  </div>
                </div>
                <div className="stat-card available">
                  <div className="stat-info">
                    <h3>Artículos en Almacén</h3>
                    <p className="stat-value">{totalPhysicalItemsQty} uds</p>
                  </div>
                  <div className="stat-icon-box">
                    <Package size={24} />
                  </div>
                </div>
                <div className="stat-card purple">
                  <div className="stat-info">
                    <h3>Tareas de Distribución</h3>
                    <p className="stat-value">{totalTasksCount} registradas</p>
                  </div>
                  <div className="stat-icon-box">
                    <ClipboardList size={24} />
                  </div>
                </div>
              </div>

              {/* TABS HEADERS */}
              <div className="tabs-header">
                <button
                  className={`tab-btn ${activeTab === "inventario" ? "active" : ""}`}
                  onClick={() => setActiveTab("inventario")}
                >
                  <Package size={16} />
                  Inventario de Artículos ({physicalItemsList.length})
                </button>
                <button
                  className={`tab-btn ${activeTab === "financiero" ? "active" : ""}`}
                  onClick={() => setActiveTab("financiero")}
                >
                  <HandCoins size={16} />
                  Fondos Recaudados ({monetaryFundsList.length})
                </button>
                <button
                  className={`tab-btn ${activeTab === "tareas" ? "active" : ""}`}
                  onClick={() => setActiveTab("tareas")}
                >
                  <ClipboardList size={16} />
                  Tareas Logísticas ({campaignTasksList.length})
                </button>
              </div>

              {/* TAB 1: INVENTORY ITEMS */}
              {activeTab === "inventario" && (
                <div>
                  <h3 style={{ margin: "0 0 16px 0", color: "var(--text)" }}>Almacén Físico de Campaña</h3>
                  
                  <div className="inventory-grid">
                    {physicalItemsList.map(item => (
                      <div key={item.id} className="inventory-card">
                        <div>
                          <div className="inventory-card-header">
                            <h4 className="inventory-card-title">{item.name}</h4>
                            <span className={`status-pill ${item.condition === 'new' ? 'open' : item.condition === 'good' ? 'in_progress' : 'completed'}`} style={{ textTransform: 'uppercase' }}>
                              {item.condition === 'new' ? 'Nuevo' : item.condition === 'good' ? 'Buen Estado' : 'Usado'}
                            </span>
                          </div>
                          
                          <div className="inventory-card-details">
                            <span>Lote de donación: <strong>#{item.donationId}</strong></span>
                            <span>Donado por: <strong>{item.donor?.username || "Anónimo"}</strong></span>
                            <span>Recibido: {new Date(item.receivedAt).toLocaleDateString()}</span>
                            {item.description && (
                              <p style={{ margin: "8px 0 0 0", fontStyle: "italic", fontSize: "0.85rem" }}>"{item.description}"</p>
                            )}
                          </div>
                        </div>

                        <div className="inventory-card-footer">
                          <div>
                            <span style={{ fontSize: "0.78rem", color: "var(--text-light)", display: "block" }}>Cantidad</span>
                            <span className="qty-display">{item.quantity} unidades</span>
                          </div>
                          <button className="primary-btn" onClick={() => handleOpenCreateTask(item, item.donationId)}>
                            <Plus size={16} />
                            Crear tarea de reparto
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {physicalItemsList.length === 0 && (
                    <div className="empty-state">
                      <h3>No hay artículos físicos en esta sede</h3>
                      <p>Despacha donaciones aceptadas desde el Panel de Inventario Central para recibirlas en esta campaña 📦</p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: FINANCIAL RESOURCES */}
              {activeTab === "financiero" && (
                <div>
                  <h3 style={{ margin: "0 0 16px 0", color: "var(--text)" }}>Fondos y Aportes Económicos</h3>
                  
                  <div className="resource-table-container">
                    <table className="resource-table">
                      <thead>
                        <tr>
                          <th>ID Donación</th>
                          <th>Donante</th>
                          <th>Monto recibido</th>
                          <th>Notas</th>
                          <th>Fecha Aporte</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monetaryFundsList.map(fund => (
                          <tr key={fund.id}>
                            <td>#{fund.id}</td>
                            <td>{fund.donor?.username || "Donante Anónimo"}</td>
                            <td>
                              <strong style={{ color: "var(--success)" }}>${parseFloat(fund.money_amount).toFixed(2)} USD</strong>
                            </td>
                            <td>{fund.notes || <span style={{ color: "var(--text-light)", fontStyle: "italic" }}>Sin notas</span>}</td>
                            <td>{new Date(fund.created_at).toLocaleDateString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {monetaryFundsList.length === 0 && (
                      <div className="empty-state" style={{ border: "none" }}>
                        <h3>No hay aportes financieros registrados</h3>
                        <p>No se registran transferencias monetarias asociadas a esta campaña.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: LOGISTICS TASKS */}
              {activeTab === "tareas" && (
                <div>
                  <h3 style={{ margin: "0 0 16px 0", color: "var(--text)" }}>Planificación de Tareas Operativas</h3>
                  
                  <div className="resource-table-container">
                    <table className="resource-table">
                      <thead>
                        <tr>
                          <th>Título Tarea</th>
                          <th>Ubicación</th>
                          <th>Voluntarios Req.</th>
                          <th>Prioridad</th>
                          <th>Estado</th>
                          <th>Fecha Límite</th>
                        </tr>
                      </thead>
                      <tbody>
                        {campaignTasksList.map(task => (
                          <tr key={task.id}>
                            <td>
                              <strong>{task.title}</strong>
                              {task.donation && (
                                <span style={{ display: "block", fontSize: "0.78rem", color: "var(--purple)", fontWeight: "bold" }}>
                                  Lote de origen: #{task.donation.id || task.donation}
                                </span>
                              )}
                            </td>
                            <td>
                              {task.location}
                              <span style={{ display: "block", fontSize: "0.78rem", color: "var(--text-light)" }}>{task.city}</span>
                            </td>
                            <td>
                              <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                                <UserCheck size={14} color="var(--primary)" />
                                {task.current_volunteers} / {task.required_volunteers}
                              </span>
                            </td>
                            <td>
                              <span style={{ 
                                fontSize: "0.78rem", 
                                fontWeight: "bold",
                                color: task.priority === 'urgent' ? 'var(--secondary)' : task.priority === 'high' ? 'var(--warning)' : 'var(--text-light)' 
                              }}>
                                {task.priority.toUpperCase()}
                              </span>
                            </td>
                            <td>
                              <span className={`status-pill ${task.status}`}>
                                {task.status.toUpperCase()}
                              </span>
                            </td>
                            <td>
                              {task.deadline ? new Date(task.deadline).toLocaleDateString() : "Sin fecha"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {campaignTasksList.length === 0 && (
                      <div className="empty-state" style={{ border: "none" }}>
                        <h3>No hay tareas creadas para esta campaña</h3>
                        <p>Haz clic en "Crear tarea de reparto" en los artículos de inventario para empezar 🚀</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

            </div>
          )
        ) : (
          <div className="empty-state">
            <h3>No hay campañas disponibles</h3>
            <p>Registra tu primera campaña en el Panel de Campañas para gestionar sus recursos locales.</p>
          </div>
        )}

      </div>

      {/* CREATE LOGISTICS TASK MODAL */}
      {selectedItemForTask && (
        <div className="modal-overlay">
          <div className="task-creation-modal">
            <div className="modal-header">
              <h2>Crear Tarea de Reparto Logístico</h2>
              <button onClick={handleCloseCreateTask}>✕</button>
            </div>

            <form onSubmit={submitCreateTask}>
              <div className="modal-body">
                
                <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "12px", borderRadius: "12px", display: "flex", gap: "8px", fontSize: "0.88rem", color: "#166534" }}>
                  <Package size={18} />
                  <span>Distribuyendo: <strong>{selectedItemForTask.name} ({selectedItemForTask.quantity} uds disponibles)</strong></span>
                </div>

                <div className="form-group">
                  <label>Título de la Tarea</label>
                  <input
                    type="text"
                    required
                    value={taskForm.title}
                    onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Descripción detallada e Instrucciones</label>
                  <textarea
                    rows="3"
                    required
                    value={taskForm.description}
                    onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  />
                </div>

                <div className="form-group-row">
                  <div className="form-group">
                    <label><MapPin size={12} /> Ubicación de la Entrega</label>
                    <input
                      type="text"
                      required
                      placeholder="Dirección..."
                      value={taskForm.location}
                      onChange={(e) => setTaskForm({ ...taskForm, location: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Ciudad</label>
                    <input
                      type="text"
                      required
                      placeholder="Ciudad..."
                      value={taskForm.city}
                      onChange={(e) => setTaskForm({ ...taskForm, city: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group-row">
                  <div className="form-group">
                    <label><Target size={12} /> Voluntarios requeridos</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={taskForm.required_volunteers}
                      onChange={(e) => setTaskForm({ ...taskForm, required_volunteers: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Prioridad</label>
                    <select
                      value={taskForm.priority}
                      onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    >
                      <option value="low">Baja</option>
                      <option value="medium">Media</option>
                      <option value="high">Alta</option>
                      <option value="urgent">Urgente</option>
                    </select>
                  </div>
                </div>

                <div className="form-group-row">
                  <div className="form-group">
                    <label><Calendar size={12} /> Fecha Programada</label>
                    <input
                      type="datetime-local"
                      value={taskForm.scheduled_date}
                      onChange={(e) => setTaskForm({ ...taskForm, scheduled_date: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Fecha Límite</label>
                    <input
                      type="datetime-local"
                      value={taskForm.deadline}
                      onChange={(e) => setTaskForm({ ...taskForm, deadline: e.target.value })}
                    />
                  </div>
                </div>

              </div>

              <div className="modal-footer">
                <button type="button" className="cancel-btn" onClick={handleCloseCreateTask}>
                  Cancelar
                </button>
                <button type="submit" className="primary-btn">
                  <Send size={16} /> Publicar Tarea
                </button>
              </div>
            </form>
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
    </div>
  );
}

export default RecursosCampanas;
