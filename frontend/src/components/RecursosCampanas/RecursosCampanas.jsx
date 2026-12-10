import React, { useState, useEffect, useCallback } from "react";
import Sidebar from "../Sidebar";
import "./RecursosCampanas.css";
import { API_URL } from "../../services/api";
import ConfirmModal from "../ConfirmModal/ConfirmModal";
import {
  getCampaignResourcesSummary,
  getCampaignExpenses,
  createCampaignExpense,
  setCampaignExpenseStatus,
  deleteCampaignExpense,
  getCampaignAllocations,
  createCampaignAllocation,
  setCampaignAllocationStatus,
  confirmDonationReceptionInCampaign,
  updateTaskStatus,
} from "../../services/campaignResourcesService";
import {
  Megaphone,
  HandCoins,
  Package,
  Plus,
  Send,
  Calendar,
  MapPin,
  Target,
  ClipboardList,
  UserCheck,
  Download,
  Receipt,
  Truck,
  CheckCircle2,
  Wallet,
  Trash2,
  Check,
  X,
  AlertCircle,
} from "lucide-react";

const CATEGORY_LABELS = {
  supplies: "Insumos y Víveres",
  logistics: "Transporte y Logística",
  medical: "Salud y Botiquín",
  operations: "Operación y Sede",
  events: "Difusión y Eventos",
  other: "Otros",
};

function RecursosCampanas() {
  const [campaigns, setCampaigns] = useState([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState("");
  const [campaignDonations, setCampaignDonations] = useState([]);
  const [campaignActivities, setCampaignActivities] = useState([]);
  const [allTasks, setAllTasks] = useState([]);
  const [summary, setSummary] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [allocations, setAllocations] = useState([]);

  const [loadingResources, setLoadingResources] = useState(false);
  const [activeTab, setActiveTab] = useState("inventario");
  const [taskStatusFilter, setTaskStatusFilter] = useState("all");

  // Modal: Nueva Tarea Logística (por ítem o general)
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [selectedItemForTask, setSelectedItemForTask] = useState(null);
  const [taskForm, setTaskForm] = useState({
    title: "",
    description: "",
    location: "",
    city: "",
    required_volunteers: 2,
    priority: "medium",
    scheduled_date: "",
    deadline: "",
  });

  // Modal: Registrar Acta de Entrega / Salida (Kardex)
  const [allocationModalItem, setAllocationModalItem] = useState(null);
  const [allocationForm, setAllocationForm] = useState({
    quantity_allocated: 1,
    activity: "",
    recipient_name: "",
    delivery_notes: "",
    status: "dispatched",
  });

  // Modal: Registrar Egreso / Gasto Presupuestario
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    title: "",
    category: "supplies",
    amount: "",
    supplier: "",
    receipt_number: "",
    expense_date: new Date().toISOString().slice(0, 10),
    activity: "",
    status: "approved",
    notes: "",
  });

  const [confirmState, setConfirmState] = useState({
    open: false,
    onConfirm: null,
    title: "",
    message: "",
    confirmText: "",
    variant: "warning",
    showCancel: true,
  });

  const openConfirm = ({ title, message, confirmText, variant = "warning", showCancel = true, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, showCancel, onConfirm });
  };
  const closeConfirm = () => setConfirmState((s) => ({ ...s, open: false, onConfirm: null }));

  const token = localStorage.getItem("token");

  useEffect(() => {
    const fetchCampaigns = async () => {
      try {
        const res = await fetch(`${API_URL}/api/campaigns/`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        const campaignsList = data.results || data || [];
        setCampaigns(campaignsList);
        if (campaignsList.length > 0) {
          setSelectedCampaignId(String(campaignsList[0].id));
        }
      } catch (err) {
        console.error("Error fetching campaigns list", err);
      }
    };
    fetchCampaigns();
  }, [token]);

  const fetchCampaignResources = useCallback(
    async (campaignId) => {
      if (!campaignId) return;
      setLoadingResources(true);
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [donRes, actRes, tasksRes, sumData, expData, allocData] = await Promise.all([
          fetch(`${API_URL}/api/campaigns/${campaignId}/donations/`, { headers }),
          fetch(`${API_URL}/api/campaigns/${campaignId}/activities/`, { headers }),
          fetch(`${API_URL}/api/tasks/`, { headers }),
          getCampaignResourcesSummary(campaignId).catch(() => null),
          getCampaignExpenses(campaignId).catch(() => []),
          getCampaignAllocations(campaignId).catch(() => []),
        ]);

        const [donData, actData, tasksData] = await Promise.all([
          donRes.json(),
          actRes.json(),
          tasksRes.json(),
        ]);

        setCampaignDonations(Array.isArray(donData) ? donData : []);
        setCampaignActivities(Array.isArray(actData) ? actData : actData.results || []);
        setAllTasks(tasksData.results || tasksData || []);
        setSummary(sumData);
        setExpenses(Array.isArray(expData) ? expData : []);
        setAllocations(Array.isArray(allocData) ? allocData : []);
      } catch (err) {
        console.error("Error loading campaign resources", err);
      } finally {
        setLoadingResources(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (selectedCampaignId) {
      fetchCampaignResources(selectedCampaignId);
    }
  }, [selectedCampaignId, fetchCampaignResources]);

  const activeCampaign = campaigns.find((c) => String(c.id) === String(selectedCampaignId));

  // ---------- HANDLERS: RECEPCIÓN FÍSICA DE LOTES ----------
  const handleConfirmReception = (donation) => {
    openConfirm({
      title: `Confirmar recepción del lote #${donation.id}`,
      message: "Se marcará la donación como recibida en la sede de campaña para habilitar su entrega en el Kardex.",
      confirmText: "Confirmar recepción",
      variant: "info",
      onConfirm: async () => {
        closeConfirm();
        try {
          await confirmDonationReceptionInCampaign(donation.id, parseInt(selectedCampaignId, 10));
          await fetchCampaignResources(selectedCampaignId);
        } catch (err) {
          openConfirm({
            title: "Error",
            message: err?.response?.data?.error || "No se pudo confirmar la recepción del lote.",
            confirmText: "Aceptar",
            variant: "danger",
            showCancel: false,
            onConfirm: closeConfirm,
          });
        }
      },
    });
  };

  // ---------- HANDLERS: ACTAS DE SALIDA / KARDEX ----------
  const handleOpenAllocationModal = (kardexItem) => {
    setAllocationModalItem(kardexItem);
    setAllocationForm({
      quantity_allocated: Math.min(kardexItem.quantity_available, 1) || 1,
      activity: "",
      recipient_name: "",
      delivery_notes: "",
      status: "dispatched",
    });
  };

  const submitAllocation = async (e) => {
    e.preventDefault();
    if (!allocationModalItem) return;
    try {
      await createCampaignAllocation({
        campaign: parseInt(selectedCampaignId, 10),
        donation_item: allocationModalItem.id,
        item_name: allocationModalItem.name,
        quantity_allocated: parseInt(allocationForm.quantity_allocated, 10),
        activity: allocationForm.activity ? parseInt(allocationForm.activity, 10) : null,
        recipient_name: allocationForm.recipient_name.trim(),
        delivery_notes: allocationForm.delivery_notes.trim(),
        status: allocationForm.status,
      });
      setAllocationModalItem(null);
      await fetchCampaignResources(selectedCampaignId);
    } catch (err) {
      const msg =
        err?.response?.data?.detail ||
        (typeof err?.response?.data === "object" ? JSON.stringify(err.response.data) : null) ||
        "No se pudo registrar el acta de entrega.";
      openConfirm({
        title: "Validación de stock",
        message: String(msg),
        confirmText: "Entendido",
        variant: "danger",
        showCancel: false,
        onConfirm: closeConfirm,
      });
    }
  };

  const handleAllocationStatusChange = async (allocId, newStatus) => {
    try {
      await setCampaignAllocationStatus(allocId, newStatus);
      await fetchCampaignResources(selectedCampaignId);
    } catch (err) {
      console.error("Error updating allocation status", err);
    }
  };

  // ---------- HANDLERS: PRESUPUESTO Y EGRESOS ----------
  const handleOpenExpenseModal = () => {
    setExpenseForm({
      title: "",
      category: "supplies",
      amount: "",
      supplier: "",
      receipt_number: "",
      expense_date: new Date().toISOString().slice(0, 10),
      activity: "",
      status: "approved",
      notes: "",
    });
    setExpenseModalOpen(true);
  };

  const submitExpense = async (e) => {
    e.preventDefault();
    try {
      await createCampaignExpense({
        campaign: parseInt(selectedCampaignId, 10),
        activity: expenseForm.activity ? parseInt(expenseForm.activity, 10) : null,
        title: expenseForm.title.trim(),
        category: expenseForm.category,
        amount: parseFloat(expenseForm.amount).toFixed(2),
        supplier: expenseForm.supplier.trim(),
        receipt_number: expenseForm.receipt_number.trim(),
        expense_date: expenseForm.expense_date,
        status: expenseForm.status,
        notes: expenseForm.notes.trim(),
      });
      setExpenseModalOpen(false);
      await fetchCampaignResources(selectedCampaignId);
    } catch (err) {
      const msg =
        typeof err?.response?.data === "object"
          ? JSON.stringify(err.response.data)
          : "No se pudo registrar el egreso.";
      openConfirm({
        title: "Error al registrar egreso",
        message: msg,
        confirmText: "Entendido",
        variant: "danger",
        showCancel: false,
        onConfirm: closeConfirm,
      });
    }
  };

  const handleExpenseStatus = async (expenseId, status) => {
    try {
      await setCampaignExpenseStatus(expenseId, status);
      await fetchCampaignResources(selectedCampaignId);
    } catch (err) {
      console.error("Error updating expense status", err);
    }
  };

  const handleDeleteExpense = (expense) => {
    openConfirm({
      title: "Eliminar egreso",
      message: `¿Deseas eliminar el registro de egreso "${expense.title}" ($${parseFloat(expense.amount).toFixed(2)})?`,
      confirmText: "Eliminar",
      variant: "danger",
      onConfirm: async () => {
        closeConfirm();
        try {
          await deleteCampaignExpense(expense.id);
          await fetchCampaignResources(selectedCampaignId);
        } catch (err) {
          console.error("Error deleting expense", err);
        }
      },
    });
  };

  // ---------- HANDLERS: TAREAS LOGÍSTICAS ----------
  const handleOpenCreateTask = (item = null, donationId = null) => {
    setSelectedItemForTask(item ? { ...item, donationId } : null);
    setTaskForm({
      title: item ? `Distribución de ${item.name}` : `Operativo logístico: ${activeCampaign?.title || ""}`,
      description: item
        ? `Entregar ${item.quantity_available ?? item.quantity} unidades de ${item.name} del lote #${donationId} a los beneficiarios de la campaña.`
        : "",
      location: activeCampaign?.city || "",
      city: activeCampaign?.city || "",
      required_volunteers: 2,
      priority: "medium",
      scheduled_date: "",
      deadline: "",
    });
    setTaskModalOpen(true);
  };

  const submitCreateTask = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_URL}/api/tasks/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: taskForm.title,
          description: taskForm.description,
          location: taskForm.location,
          city: taskForm.city,
          required_volunteers: parseInt(taskForm.required_volunteers, 10),
          priority: taskForm.priority,
          status: "open",
          campaign: parseInt(selectedCampaignId, 10),
          donation: selectedItemForTask?.donationId || null,
          scheduled_date: taskForm.scheduled_date ? new Date(taskForm.scheduled_date).toISOString() : null,
          deadline: taskForm.deadline ? new Date(taskForm.deadline).toISOString() : null,
          required_skills: [],
        }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        openConfirm({
          title: "Error al crear tarea",
          message: typeof errorData === "object" ? JSON.stringify(errorData) : String(errorData),
          confirmText: "Entendido",
          variant: "danger",
          showCancel: false,
          onConfirm: closeConfirm,
        });
        return;
      }

      setTaskModalOpen(false);
      setSelectedItemForTask(null);
      await fetchCampaignResources(selectedCampaignId);
    } catch (err) {
      console.error(err);
    }
  };

  const handleTaskStatusChange = async (taskId, newStatus) => {
    try {
      await updateTaskStatus(taskId, newStatus);
      await fetchCampaignResources(selectedCampaignId);
    } catch (err) {
      console.error("Error updating task status", err);
    }
  };

  // ---------- EXPORTAR RENDICIÓN DE CUENTAS CSV ----------
  const handleExportCSV = () => {
    if (!activeCampaign) return;
    const rows = [
      ["REPORTE DE RECURSOS Y RENDICION DE CUENTAS - FUNDACION"],
      ["Campana", activeCampaign.title, "Ciudad", activeCampaign.city || "", "Fecha", new Date().toLocaleDateString()],
      [],
      ["RESUMEN FINANCIERO"],
      ["Meta Financiera", "Fondos Recaudados", "Egresos Aprobados/Pagados", "Saldo Disponible"],
      [finance.goal_amount, finance.total_funds_raised, finance.expenses_committed, finance.available_balance],
      [],
      ["LIBRO DE EGRESOS"],
      ["Fecha", "Concepto", "Categoria", "Proveedor", "Comprobante", "Monto", "Estado"],
      ...expenses.map((ex) => [
        ex.expense_date,
        ex.title,
        ex.category_display || ex.category,
        ex.supplier || "-",
        ex.receipt_number || "-",
        ex.amount,
        ex.status_display || ex.status,
      ]),
      [],
      ["KARDEX DE INVENTARIO"],
      ["Lote", "Articulo", "Estado Conservacion", "Total Recibido", "Asignado/Entregado", "Disponible"],
      ...kardexItems.map((it) => [
        `#${it.donation_id}`,
        it.name,
        it.condition,
        it.quantity_total,
        it.quantity_allocated,
        it.quantity_available,
      ]),
      [],
      ["ACTAS DE ENTREGA"],
      ["Fecha", "Articulo", "Cantidad", "Destinatario / Comunidad", "Estado"],
      ...allocations.map((al) => [
        new Date(al.allocated_at).toLocaleDateString(),
        al.item_name,
        al.quantity_allocated,
        al.recipient_name,
        al.status_display || al.status,
      ]),
    ];

    const csv = rows
      .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rendicion_${activeCampaign.title.toLowerCase().replace(/\s+/g, "_")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // ---------- DATOS DERIVADOS ----------
  const monetaryFundsList = campaignDonations.filter(
    (d) =>
      d.money_amount &&
      parseFloat(d.money_amount) > 0 &&
      (d.status === "accepted" || d.status === "distributed")
  );
  const pendingReceptionDonations = campaignDonations.filter(
    (d) => d.status === "accepted" && d.items && d.items.length > 0
  );
  const kardexItems = summary?.kardex?.items || [];
  const finance = summary?.finance || {
    goal_amount: parseFloat(activeCampaign?.goal_amount || 0),
    total_funds_raised: monetaryFundsList.reduce((acc, d) => acc + parseFloat(d.money_amount || 0), 0),
    expenses_committed: 0,
    expenses_pending: 0,
    available_balance: monetaryFundsList.reduce((acc, d) => acc + parseFloat(d.money_amount || 0), 0),
    execution_pct: 0,
    by_category: [],
  };

  const campaignTasksList = allTasks.filter((t) => t.campaign === parseInt(selectedCampaignId, 10));
  const filteredTasks =
    taskStatusFilter === "all"
      ? campaignTasksList
      : campaignTasksList.filter((t) => t.status === taskStatusFilter);

  const goalPct =
    finance.goal_amount > 0
      ? Math.min(100, Math.round((finance.total_funds_raised / finance.goal_amount) * 100))
      : 0;

  return (
    <div className="layout recursos-layout">
      <Sidebar />

      <div className="recursos-container">
        {/* HEADER */}
        <div className="recursos-header">
          <div>
            <h1>Gestión Operativa y Recursos de Campaña</h1>
            <p className="subtitle">
              Control presupuestario, libro de egresos, kardex de almacén y actas de entrega en campo
            </p>
          </div>
          {selectedCampaignId && (
            <div className="recursos-header-actions">
              <button className="erp-btn" onClick={handleExportCSV}>
                <Download size={15} /> Exportar Rendición CSV
              </button>
              <button className="erp-btn primary" onClick={handleOpenExpenseModal}>
                <Receipt size={15} /> Registrar Egreso
              </button>
            </div>
          )}
        </div>

        {/* CAMPAIGN SELECTOR + GOAL PROGRESS */}
        <div className="campaign-selector-box">
          <div className="campaign-selector-control">
            <label>
              <Megaphone size={13} /> Campaña en Gestión
            </label>
            <select
              value={selectedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
            >
              <option value="">Seleccionar una campaña...</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.city || "Nacional"})
                </option>
              ))}
            </select>
          </div>

          {activeCampaign && (
            <div className="campaign-goal-mini">
              <div className="campaign-goal-meta">
                <span>Meta de recaudación</span>
                <strong>
                  ${Number(finance.total_funds_raised || 0).toFixed(2)} / $
                  {Number(finance.goal_amount || 0).toFixed(2)} ({goalPct}%)
                </strong>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${goalPct}%` }} />
              </div>
            </div>
          )}
        </div>

        {selectedCampaignId ? (
          loadingResources ? (
            <div className="empty-state">
              <h3>Cargando libro contable y kardex...</h3>
              <p>Consultando ingresos, egresos, entregas y actividades operativas</p>
            </div>
          ) : (
            <div>
              {/* 4 KPI CARDS REALES */}
              <div className="stats-grid">
                <div className="stat-card">
                  <div className="stat-info">
                    <h3>Saldo Disponible Real</h3>
                    <p className="stat-value" style={{ color: finance.available_balance < 0 ? "#dc2626" : "var(--text)" }}>
                      ${Number(finance.available_balance || 0).toFixed(2)}
                    </p>
                    <span className="stat-sub">
                      Recaudado: ${Number(finance.total_funds_raised || 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="stat-icon-box">
                    <Wallet size={20} />
                  </div>
                </div>

                <div className="stat-card warn">
                  <div className="stat-info">
                    <h3>Egresos Ejecutados</h3>
                    <p className="stat-value">${Number(finance.expenses_committed || 0).toFixed(2)}</p>
                    <span className="stat-sub">
                      {finance.execution_pct || 0}% ejecutado · ${Number(finance.expenses_pending || 0).toFixed(2)} pend.
                    </span>
                  </div>
                  <div className="stat-icon-box">
                    <Receipt size={20} />
                  </div>
                </div>

                <div className="stat-card available">
                  <div className="stat-info">
                    <h3>Stock Disponible Sede</h3>
                    <p className="stat-value">{summary?.kardex?.total_available_units ?? 0} uds</p>
                    <span className="stat-sub">
                      {summary?.kardex?.total_in_transit_units ?? 0} uds por confirmar recepción
                    </span>
                  </div>
                  <div className="stat-icon-box">
                    <Package size={20} />
                  </div>
                </div>

                <div className="stat-card purple">
                  <div className="stat-info">
                    <h3>Entregas &amp; Tareas</h3>
                    <p className="stat-value">
                      {summary?.kardex?.total_delivered_units ?? 0} uds entregadas
                    </p>
                    <span className="stat-sub">
                      {allocations.length} actas · {campaignTasksList.length} tareas logísticas
                    </span>
                  </div>
                  <div className="stat-icon-box">
                    <Truck size={20} />
                  </div>
                </div>
              </div>

              {/* TABS HEADERS */}
              <div className="tabs-header">
                <button
                  className={`tab-btn ${activeTab === "inventario" ? "active" : ""}`}
                  onClick={() => setActiveTab("inventario")}
                >
                  <Package size={15} /> Kardex de Almacén ({kardexItems.length})
                </button>
                <button
                  className={`tab-btn ${activeTab === "entregas" ? "active" : ""}`}
                  onClick={() => setActiveTab("entregas")}
                >
                  <Truck size={15} /> Actas de Entrega ({allocations.length})
                </button>
                <button
                  className={`tab-btn ${activeTab === "financiero" ? "active" : ""}`}
                  onClick={() => setActiveTab("financiero")}
                >
                  <HandCoins size={15} /> Presupuesto y Egresos ({expenses.length})
                </button>
                <button
                  className={`tab-btn ${activeTab === "operaciones" ? "active" : ""}`}
                  onClick={() => setActiveTab("operaciones")}
                >
                  <ClipboardList size={15} /> Actividades y Tareas ({campaignTasksList.length})
                </button>
              </div>

              {/* TAB 1: KARDEX DE ALMACEN */}
              {activeTab === "inventario" && (
                <div>
                  {pendingReceptionDonations.length > 0 && (
                    <div className="transit-banner">
                      <h4>
                        <AlertCircle size={15} /> Lotes Aceptados Pendientes de Recepción en Sede ({pendingReceptionDonations.length})
                      </h4>
                      {pendingReceptionDonations.map((d) => (
                        <div key={d.id} className="transit-row">
                          <div>
                            <strong>Donación #{d.id}</strong> · {d.donor?.username || "Anónimo"} ·{" "}
                            {d.items.map((i) => `${i.name} (x${i.quantity})`).join(", ")}
                          </div>
                          <button
                            className="erp-btn success sm"
                            onClick={() => handleConfirmReception(d)}
                          >
                            <CheckCircle2 size={14} /> Confirmar Recepción Física
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="section-toolbar">
                    <h3>Existencias Físicas y Disponibilidad Real</h3>
                  </div>

                  <div className="inventory-grid">
                    {kardexItems
                      .filter((it) => it.donation_status === "distributed")
                      .map((item) => (
                        <div key={item.id} className="inventory-card">
                          <div>
                            <div className="inventory-card-header">
                              <h4 className="inventory-card-title">{item.name}</h4>
                              <span
                                className={`status-pill ${
                                  item.condition === "new"
                                    ? "open"
                                    : item.condition === "good"
                                    ? "in_progress"
                                    : "pending"
                                }`}
                              >
                                {item.condition === "new"
                                  ? "Nuevo"
                                  : item.condition === "good"
                                  ? "Buen estado"
                                  : "Usado"}
                              </span>
                            </div>

                            <div className="inventory-card-details">
                              <span>
                                Lote: <strong>#{item.donation_id}</strong> · Donante:{" "}
                                <strong>{item.donor_username}</strong>
                              </span>
                              <span>Recibido: {new Date(item.received_at).toLocaleDateString()}</span>
                            </div>

                            <div className="kardex-metrics-row">
                              <div>
                                <span>Recibido</span>
                                <strong>{item.quantity_total}</strong>
                              </div>
                              <div>
                                <span>Asignado</span>
                                <strong>{item.quantity_allocated}</strong>
                              </div>
                              <div>
                                <span>Disponible</span>
                                <strong style={{ color: item.quantity_available > 0 ? "#0d9488" : "#dc2626" }}>
                                  {item.quantity_available}
                                </strong>
                              </div>
                            </div>
                          </div>

                          <div className="inventory-card-footer">
                            <button
                              className="erp-btn primary sm"
                              disabled={item.quantity_available <= 0}
                              onClick={() => handleOpenAllocationModal(item)}
                            >
                              <Truck size={13} /> Registrar Salida
                            </button>
                            <button
                              className="erp-btn sm"
                              onClick={() => handleOpenCreateTask(item, item.donation_id)}
                            >
                              <Plus size={13} /> Tarea Reparto
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>

                  {kardexItems.filter((it) => it.donation_status === "distributed").length === 0 && (
                    <div className="empty-state">
                      <h3>Sin existencias confirmadas en sede</h3>
                      <p>Confirma la recepción de lotes pendientes arriba o asigna donaciones desde Inventario Central.</p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: ACTAS DE ENTREGA Y SALIDA */}
              {activeTab === "entregas" && (
                <div>
                  <div className="section-toolbar">
                    <h3>Actas de Salida y Trazabilidad de Entregas</h3>
                  </div>

                  <div className="resource-table-container">
                    <table className="resource-table">
                      <thead>
                        <tr>
                          <th>Fecha</th>
                          <th>Artículo / Lote</th>
                          <th>Cantidad</th>
                          <th>Destinatario / Actividad</th>
                          <th>Estado</th>
                          <th>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allocations.map((al) => (
                          <tr key={al.id}>
                            <td>{new Date(al.allocated_at).toLocaleDateString()}</td>
                            <td>
                              <strong>{al.item_name}</strong>
                              {al.donation_id && (
                                <span style={{ display: "block", fontSize: "0.75rem", color: "var(--text-light)" }}>
                                  Donación #{al.donation_id}
                                </span>
                              )}
                            </td>
                            <td>
                              <strong>{al.quantity_allocated}</strong> {al.unit}
                            </td>
                            <td>
                              {al.recipient_name}
                              {al.activity_title && (
                                <span style={{ display: "block", fontSize: "0.75rem", color: "#0d9488" }}>
                                  Actividad: {al.activity_title}
                                </span>
                              )}
                            </td>
                            <td>
                              <span className={`status-pill ${al.status}`}>
                                {al.status_display || al.status}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                {al.status !== "delivered" && al.status !== "cancelled" && (
                                  <button
                                    className="erp-btn success sm"
                                    onClick={() => handleAllocationStatusChange(al.id, "delivered")}
                                  >
                                    <Check size={12} /> Entregado
                                  </button>
                                )}
                                {al.status !== "cancelled" && al.status !== "delivered" && (
                                  <button
                                    className="erp-btn danger sm"
                                    onClick={() => handleAllocationStatusChange(al.id, "cancelled")}
                                  >
                                    <X size={12} /> Anular
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {allocations.length === 0 && (
                      <div className="empty-state" style={{ border: "none" }}>
                        <h3>Sin actas de entrega registradas</h3>
                        <p>Usa "Registrar Salida" en el Kardex de Almacén para emitir el primer acta de entrega.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: PRESUPUESTO Y LIBRO DE EGRESOS */}
              {activeTab === "financiero" && (
                <div>
                  <div className="budget-summary-card">
                    <div className="section-toolbar" style={{ marginBottom: 8 }}>
                      <h3>Ejecución Presupuestaria ({finance.execution_pct || 0}%)</h3>
                      <button className="erp-btn primary sm" onClick={handleOpenExpenseModal}>
                        <Plus size={13} /> Nuevo Egreso / Compra
                      </button>
                    </div>
                    <div className="progress-track">
                      <div
                        className={`progress-fill ${
                          finance.execution_pct > 95 ? "danger" : finance.execution_pct > 75 ? "warn" : ""
                        }`}
                        style={{ width: `${Math.min(100, finance.execution_pct || 0)}%` }}
                      />
                    </div>
                    {finance.by_category?.length > 0 && (
                      <div className="category-chips">
                        {finance.by_category.map((cat) => (
                          <span key={cat.category} className="category-chip">
                            {cat.label}: ${Number(cat.total).toFixed(2)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="section-toolbar">
                    <h3>Libro de Egresos y Compras</h3>
                  </div>
                  <div className="resource-table-container">
                    <table className="resource-table">
                      <thead>
                        <tr>
                          <th>Fecha</th>
                          <th>Concepto / Proveedor</th>
                          <th>Categoría</th>
                          <th>Factura / Recibo</th>
                          <th>Monto</th>
                          <th>Estado</th>
                          <th>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {expenses.map((ex) => (
                          <tr key={ex.id}>
                            <td>{ex.expense_date}</td>
                            <td>
                              <strong>{ex.title}</strong>
                              {(ex.supplier || ex.activity_title) && (
                                <span style={{ display: "block", fontSize: "0.75rem", color: "var(--text-light)" }}>
                                  {ex.supplier ? `Prov: ${ex.supplier}` : ""}
                                  {ex.activity_title ? ` · Act: ${ex.activity_title}` : ""}
                                </span>
                              )}
                            </td>
                            <td>{ex.category_display || CATEGORY_LABELS[ex.category] || ex.category}</td>
                            <td>{ex.receipt_number || "S/N"}</td>
                            <td>
                              <strong style={{ color: "#b91c1c" }}>${parseFloat(ex.amount).toFixed(2)}</strong>
                            </td>
                            <td>
                              <span className={`status-pill ${ex.status}`}>
                                {ex.status_display || ex.status}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                {ex.status === "pending" && (
                                  <button
                                    className="erp-btn sm"
                                    onClick={() => handleExpenseStatus(ex.id, "approved")}
                                  >
                                    Aprobar
                                  </button>
                                )}
                                {(ex.status === "pending" || ex.status === "approved") && (
                                  <button
                                    className="erp-btn success sm"
                                    onClick={() => handleExpenseStatus(ex.id, "paid")}
                                  >
                                    Marcar Pagado
                                  </button>
                                )}
                                <button
                                  className="erp-btn danger sm"
                                  onClick={() => handleDeleteExpense(ex)}
                                  title="Eliminar egreso"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {expenses.length === 0 && (
                      <div className="empty-state" style={{ border: "none" }}>
                        <h3>No hay egresos registrados</h3>
                        <p>Registra facturas, compras de insumos o gastos logísticos para calcular el saldo real.</p>
                      </div>
                    )}
                  </div>

                  <div className="section-toolbar">
                    <h3>Ingresos Monetarios por Donaciones ({monetaryFundsList.length})</h3>
                  </div>
                  <div className="resource-table-container">
                    <table className="resource-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Donante</th>
                          <th>Monto</th>
                          <th>Notas</th>
                          <th>Fecha</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monetaryFundsList.map((fund) => (
                          <tr key={fund.id}>
                            <td>#{fund.id}</td>
                            <td>{fund.donor?.username || "Anónimo"}</td>
                            <td>
                              <strong style={{ color: "var(--success)" }}>
                                ${parseFloat(fund.money_amount).toFixed(2)}
                              </strong>
                            </td>
                            <td>{fund.notes || "Sin notas"}</td>
                            <td>{new Date(fund.created_at).toLocaleDateString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {monetaryFundsList.length === 0 && (
                      <div className="empty-state" style={{ border: "none" }}>
                        <h3>Sin aportes monetarios directos</h3>
                        <p>Aún no hay donaciones económicas confirmadas para esta campaña.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: ACTIVIDADES Y TAREAS LOGISTICAS */}
              {activeTab === "operaciones" && (
                <div>
                  <div className="section-toolbar">
                    <h3>Actividades Operativas de la Campaña ({campaignActivities.length})</h3>
                  </div>
                  {campaignActivities.length > 0 ? (
                    <div className="activities-strip">
                      {campaignActivities.map((act) => (
                        <div key={act.id} className="activity-mini-card">
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 6, marginBottom: 4 }}>
                            <h4>{act.title}</h4>
                            <span className={`status-pill ${act.status}`}>{act.status}</span>
                          </div>
                          <div style={{ color: "var(--text-light)", fontSize: "0.78rem" }}>
                            Voluntarios: <strong>{act.assigned_volunteers || 0}/{act.required_volunteers}</strong>
                            {act.start_time && (
                              <> · {new Date(act.start_time).toLocaleDateString()}</>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="empty-state" style={{ marginBottom: 16 }}>
                      <p>Esta campaña aún no tiene actividades registradas.</p>
                    </div>
                  )}

                  <div className="section-toolbar">
                    <h3>Tareas Logísticas ({filteredTasks.length})</h3>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <select
                        value={taskStatusFilter}
                        onChange={(e) => setTaskStatusFilter(e.target.value)}
                        style={{
                          padding: "6px 10px",
                          borderRadius: 8,
                          border: "1px solid var(--border)",
                          fontSize: "0.8rem",
                        }}
                      >
                        <option value="all">Todas</option>
                        <option value="open">Abiertas</option>
                        <option value="in_progress">En progreso</option>
                        <option value="completed">Completadas</option>
                      </select>
                      <button className="erp-btn primary sm" onClick={() => handleOpenCreateTask(null, null)}>
                        <Plus size={13} /> Nueva Tarea Operativa
                      </button>
                    </div>
                  </div>

                  <div className="resource-table-container">
                    <table className="resource-table">
                      <thead>
                        <tr>
                          <th>Tarea</th>
                          <th>Ubicación</th>
                          <th>Voluntarios</th>
                          <th>Prioridad</th>
                          <th>Estado</th>
                          <th>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredTasks.map((task) => (
                          <tr key={task.id}>
                            <td>
                              <strong>{task.title}</strong>
                              {task.donation && (
                                <span style={{ display: "block", fontSize: "0.75rem", color: "var(--purple)" }}>
                                  Lote #{task.donation.id || task.donation}
                                </span>
                              )}
                            </td>
                            <td>
                              {task.location}
                              <span style={{ display: "block", fontSize: "0.75rem", color: "var(--text-light)" }}>
                                {task.city}
                              </span>
                            </td>
                            <td>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                <UserCheck size={13} color="var(--primary)" />
                                {task.current_volunteers} / {task.required_volunteers}
                              </span>
                            </td>
                            <td>{task.priority?.toUpperCase()}</td>
                            <td>
                              <span className={`status-pill ${task.status}`}>{task.status}</span>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                {task.status === "open" && (
                                  <button
                                    className="erp-btn sm"
                                    onClick={() => handleTaskStatusChange(task.id, "in_progress")}
                                  >
                                    Iniciar
                                  </button>
                                )}
                                {task.status !== "completed" && task.status !== "cancelled" && (
                                  <button
                                    className="erp-btn success sm"
                                    onClick={() => handleTaskStatusChange(task.id, "completed")}
                                  >
                                    Completar
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {filteredTasks.length === 0 && (
                      <div className="empty-state" style={{ border: "none" }}>
                        <h3>Sin tareas logísticas en este filtro</h3>
                        <p>Crea una nueva tarea operativa o genera una desde los artículos del Kardex.</p>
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
            <p>Crea una campaña en el Panel de Campañas para gestionar su presupuesto, inventario y entregas.</p>
          </div>
        )}
      </div>

      {/* MODAL: REGISTRAR ACTA DE SALIDA / ENTREGA */}
      {allocationModalItem && (
        <div className="modal-overlay">
          <div className="task-creation-modal">
            <div className="modal-header">
              <h2>Acta de Entrega: {allocationModalItem.name}</h2>
              <button onClick={() => setAllocationModalItem(null)}>✕</button>
            </div>
            <form onSubmit={submitAllocation}>
              <div className="modal-body">
                <div style={{ background: "#f0fdfa", border: "1px solid #99f6e4", padding: 10, borderRadius: 10, fontSize: "0.84rem" }}>
                  Stock disponible real: <strong>{allocationModalItem.quantity_available}</strong> de {allocationModalItem.quantity_total} unidades (Lote #{allocationModalItem.donation_id})
                </div>

                <div className="form-group-row">
                  <div className="form-group">
                    <label>Cantidad a entregar *</label>
                    <input
                      type="number"
                      min="1"
                      max={allocationModalItem.quantity_available}
                      required
                      value={allocationForm.quantity_allocated}
                      onChange={(e) => setAllocationForm({ ...allocationForm, quantity_allocated: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Estado inicial</label>
                    <select
                      value={allocationForm.status}
                      onChange={(e) => setAllocationForm({ ...allocationForm, status: e.target.value })}
                    >
                      <option value="reserved">Reservado en Sede</option>
                      <option value="dispatched">En Tránsito</option>
                      <option value="delivered">Entregado Directo</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label>Destinatario / Comunidad / Responsable *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Comunidad Sacaba Centro / Coordinador Juan Pérez"
                    value={allocationForm.recipient_name}
                    onChange={(e) => setAllocationForm({ ...allocationForm, recipient_name: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Vincular a Actividad (opcional)</label>
                  <select
                    value={allocationForm.activity}
                    onChange={(e) => setAllocationForm({ ...allocationForm, activity: e.target.value })}
                  >
                    <option value="">Sin actividad específica</option>
                    {campaignActivities.map((act) => (
                      <option key={act.id} value={act.id}>{act.title}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Notas del acta de salida</label>
                  <textarea
                    rows="2"
                    placeholder="Ej: Entregado con guía de remisión #204..."
                    value={allocationForm.delivery_notes}
                    onChange={(e) => setAllocationForm({ ...allocationForm, delivery_notes: e.target.value })}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="erp-btn" onClick={() => setAllocationModalItem(null)}>
                  Cancelar
                </button>
                <button type="submit" className="erp-btn primary">
                  <Truck size={15} /> Emitir Acta de Entrega
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REGISTRAR EGRESO / GASTO */}
      {expenseModalOpen && (
        <div className="modal-overlay">
          <div className="task-creation-modal">
            <div className="modal-header">
              <h2>Registrar Egreso de Campaña</h2>
              <button onClick={() => setExpenseModalOpen(false)}>✕</button>
            </div>
            <form onSubmit={submitExpense}>
              <div className="modal-body">
                <div className="form-group">
                  <label>Concepto del gasto *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Compra de 40 botiquines, Alquiler furgoneta..."
                    value={expenseForm.title}
                    onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })}
                  />
                </div>

                <div className="form-group-row">
                  <div className="form-group">
                    <label>Categoría</label>
                    <select
                      value={expenseForm.category}
                      onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                    >
                      {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Monto ($) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={expenseForm.amount}
                      onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group-row">
                  <div className="form-group">
                    <label>Proveedor / Comercio</label>
                    <input
                      type="text"
                      placeholder="Nombre o razón social"
                      value={expenseForm.supplier}
                      onChange={(e) => setExpenseForm({ ...expenseForm, supplier: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>N° Factura / Recibo</label>
                    <input
                      type="text"
                      placeholder="Ej: FAC-00124"
                      value={expenseForm.receipt_number}
                      onChange={(e) => setExpenseForm({ ...expenseForm, receipt_number: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group-row">
                  <div className="form-group">
                    <label>Fecha</label>
                    <input
                      type="date"
                      required
                      value={expenseForm.expense_date}
                      onChange={(e) => setExpenseForm({ ...expenseForm, expense_date: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Estado contable</label>
                    <select
                      value={expenseForm.status}
                      onChange={(e) => setExpenseForm({ ...expenseForm, status: e.target.value })}
                    >
                      <option value="pending">Pendiente de aprobación</option>
                      <option value="approved">Aprobado</option>
                      <option value="paid">Pagado</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label>Actividad asociada (opcional)</label>
                  <select
                    value={expenseForm.activity}
                    onChange={(e) => setExpenseForm({ ...expenseForm, activity: e.target.value })}
                  >
                    <option value="">Gasto general de campaña</option>
                    {campaignActivities.map((act) => (
                      <option key={act.id} value={act.id}>{act.title}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="erp-btn" onClick={() => setExpenseModalOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="erp-btn primary">
                  <Receipt size={15} /> Guardar Egreso
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE LOGISTICS TASK MODAL */}
      {taskModalOpen && (
        <div className="modal-overlay">
          <div className="task-creation-modal">
            <div className="modal-header">
              <h2>Crear Tarea de Reparto Logístico</h2>
              <button onClick={() => setTaskModalOpen(false)}>✕</button>
            </div>

            <form onSubmit={submitCreateTask}>
              <div className="modal-body">
                {selectedItemForTask && (
                  <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "10px 12px", borderRadius: 10, display: "flex", gap: 8, fontSize: "0.84rem", color: "#166534" }}>
                    <Package size={16} />
                    <span>
                      Recurso: <strong>{selectedItemForTask.name} ({selectedItemForTask.quantity_available ?? selectedItemForTask.quantity} uds disponibles)</strong>
                    </span>
                  </div>
                )}

                <div className="form-group">
                  <label>Título de la Tarea *</label>
                  <input
                    type="text"
                    required
                    value={taskForm.title}
                    onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Descripción detallada e Instrucciones *</label>
                  <textarea
                    rows="3"
                    required
                    value={taskForm.description}
                    onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  />
                </div>

                <div className="form-group-row">
                  <div className="form-group">
                    <label><MapPin size={12} /> Ubicación *</label>
                    <input
                      type="text"
                      required
                      value={taskForm.location}
                      onChange={(e) => setTaskForm({ ...taskForm, location: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Ciudad *</label>
                    <input
                      type="text"
                      required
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
                <button type="button" className="erp-btn" onClick={() => setTaskModalOpen(false)}>
                  Cancelar
                </button>
                <button type="submit" className="erp-btn primary">
                  <Send size={15} /> Publicar Tarea
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmText={confirmState.confirmText}
        variant={confirmState.variant}
        showCancel={confirmState.showCancel}
        onConfirm={confirmState.onConfirm}
        onCancel={closeConfirm}
      />
    </div>
  );
}

export default RecursosCampanas;
