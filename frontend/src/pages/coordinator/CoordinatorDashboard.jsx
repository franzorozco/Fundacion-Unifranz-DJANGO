import React, { useCallback, useEffect, useMemo, useState } from "react";
import Sidebar from "../../components/Sidebar";
import "./CoordinatorDashboard.css";
import { API_URL, FRONTEND_URL } from "../../services/api";
import { getCoordinatorBriefing, scanCoordinatorBriefing } from "../../services/agentService";
import ConfirmModal from "../../components/ConfirmModal/ConfirmModal";
import {
  CoordinatorBriefingModal,
  CoordinatorMatchmakerModal,
  CoordinatorBroadcastModal,
  CoordinatorQrModal,
} from "./CoordinatorModals";
import {
  CheckCircle,
  AlertCircle,
  QrCode,
  ClipboardList,
  Check,
  Sparkles,
  Search,
  Send,
  Download,
  Play,
  Flag,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";

const STATUS_META = {
  pending: { label: "Pendiente", cls: "warn" },
  active: { label: "Activa", cls: "ok" },
  in_progress: { label: "En progreso", cls: "ok" },
  done: { label: "Completada", cls: "ok" },
  cancelled: { label: "Cancelada", cls: "danger" },
};

const VOL_STATUS_LABELS = {
  invited: { label: "Invitado", cls: "" },
  applied: { label: "Postulante", cls: "warn" },
  pending: { label: "Postulante", cls: "warn" },
  approved: { label: "Aprobado", cls: "warn" },
  present: { label: "En sitio", cls: "ok" },
  completed: { label: "Completado", cls: "ok" },
  rejected: { label: "Rechazado/Ausente", cls: "danger" },
  cancelled: { label: "Cancelado", cls: "danger" },
};

export default function CoordinatorDashboard() {
  const [activities, setActivities] = useState([]);
  const [selectedActivityId, setSelectedActivityId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [volTab, setVolTab] = useState("all");
  const [toast, setToast] = useState(null);

  // Modals
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrType, setQrType] = useState("attendance");
  const [selectedQrToken, setSelectedQrToken] = useState(null);

  const [showMatchmaker, setShowMatchmaker] = useState(false);
  const [suggestedVolunteers, setSuggestedVolunteers] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [invitedIds, setInvitedIds] = useState([]);

  const [briefingOpen, setBriefingOpen] = useState(false);
  const [briefingData, setBriefingData] = useState(null);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingScanning, setBriefingScanning] = useState(false);

  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const [confirmState, setConfirmState] = useState({
    open: false,
    onConfirm: null,
    title: "",
    message: "",
    confirmText: "",
    variant: "danger",
    icon: undefined,
    showCancel: true,
  });

  const token = localStorage.getItem("token");

  const showToastMessage = useCallback((message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3600);
  }, []);

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm, showCancel = true }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm, showCancel });
  };
  const closeConfirm = () => setConfirmState((s) => ({ ...s, open: false, onConfirm: null }));

  const loadActivities = useCallback(async (targetScope = scope) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/coordinator/activities/?scope=${targetScope}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.results || [];
      setActivities(list);
      setSelectedActivityId((prev) => {
        if (prev && list.some((a) => a.id === prev)) return prev;
        return list.length > 0 ? list[0].id : null;
      });
    } catch (e) {
      showToastMessage("Error al cargar actividades", "error");
    } finally {
      setLoading(false);
    }
  }, [token, scope, showToastMessage]);

  useEffect(() => {
    loadActivities(scope);
  }, [scope, loadActivities]);

  const selectedActivity = useMemo(
    () => activities.find((a) => a.id === selectedActivityId) || null,
    [activities, selectedActivityId]
  );

  const filteredActivities = useMemo(() => {
    let list = [...activities];
    if (statusFilter !== "all") {
      list = list.filter((a) => a.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (a) =>
          (a.title || "").toLowerCase().includes(q) ||
          (a.campaign_title || "").toLowerCase().includes(q)
      );
    }
    return list;
  }, [activities, statusFilter, search]);

  const kpis = useMemo(() => {
    let inProgress = 0;
    let presentNow = 0;
    let openSlots = 0;
    for (const a of activities) {
      if (a.status === "in_progress") inProgress += 1;
      const vols = a.volunteers || [];
      const confirmed = vols.filter((v) => v.status === "approved" || v.status === "present").length;
      presentNow += vols.filter((v) => v.status === "present").length;
      if (a.status === "pending" || a.status === "in_progress") {
        openSlots += Math.max(0, (a.required_volunteers || 0) - confirmed);
      }
    }
    return {
      total: activities.length,
      inProgress,
      presentNow,
      openSlots,
    };
  }, [activities]);

  const fetchSuggestions = async (activityId) => {
    setLoadingSuggestions(true);
    setSuggestedVolunteers([]);
    setInvitedIds([]);
    try {
      const res = await fetch(`${API_URL}/api/activities/${activityId}/suggest-volunteers/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSuggestedVolunteers(Array.isArray(data) ? data : []);
      } else {
        showToastMessage("Error al obtener sugerencias del agente", "error");
      }
    } catch (e) {
      showToastMessage("Error de conexión con el agente", "error");
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const inviteVolunteer = async (volunteerId) => {
    if (!selectedActivity) return;
    try {
      const res = await fetch(`${API_URL}/api/activities/${selectedActivity.id}/invite-volunteer/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ volunteer_id: volunteerId }),
      });
      const data = await res.json();
      if (res.ok) {
        setInvitedIds((prev) => [...prev, volunteerId]);
        showToastMessage("Invitación enviada al voluntario", "success");
        loadActivities(scope);
      } else {
        showToastMessage(data.error || "No se pudo invitar al voluntario", "error");
      }
    } catch (e) {
      showToastMessage("Error de conexión al invitar", "error");
    }
  };

  const handleManualAttendance = (volunteerId, action, label) => {
    openConfirm({
      title: `Confirmar: ${label}`,
      message: "¿Deseas aplicar esta acción al registro del voluntario?",
      confirmText: "Sí, confirmar",
      variant: action === "mark_absent" ? "danger" : "info",
      icon: "check",
      onConfirm: async () => {
        closeConfirm();
        try {
          const res = await fetch(`${API_URL}/api/coordinator/attendance/${volunteerId}/`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ action }),
          });
          const data = await res.json();
          if (res.ok) {
            showToastMessage(data.message, "success");
            loadActivities(scope);
          } else {
            showToastMessage(data.error || "Error al actualizar asistencia", "error");
          }
        } catch (e) {
          showToastMessage("Error de conexión", "error");
        }
      },
    });
  };

  const handleChangeActivityStatus = (activity, newStatus, label) => {
    openConfirm({
      title: `¿${label}?`,
      message: `La actividad "${activity.title}" cambiará de estado.${newStatus === "in_progress" ? " Se notificará a los voluntarios aprobados." : ""}`,
      confirmText: label,
      variant: "info",
      onConfirm: async () => {
        closeConfirm();
        try {
          const res = await fetch(`${API_URL}/api/coordinator/activities/${activity.id}/status/`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ status: newStatus }),
          });
          const data = await res.json();
          if (res.ok) {
            showToastMessage(`Actividad actualizada a ${STATUS_META[newStatus]?.label || newStatus}`, "success");
            loadActivities(scope);
          } else {
            showToastMessage(data.error || "No se pudo cambiar el estado", "error");
          }
        } catch (e) {
          showToastMessage("Error de conexión", "error");
        }
      },
    });
  };

  const handleSendBroadcast = async ({ title, message }) => {
    if (!selectedActivity) return;
    setSendingBroadcast(true);
    try {
      const res = await fetch(`${API_URL}/api/coordinator/activities/${selectedActivity.id}/broadcast/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title, message }),
      });
      const data = await res.json();
      if (res.ok) {
        setBroadcastOpen(false);
        showToastMessage(data.message || "Aviso enviado", "success");
      } else {
        showToastMessage(data.error || "No se pudo enviar el aviso", "error");
      }
    } catch (e) {
      showToastMessage("Error al enviar aviso", "error");
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleOpenBriefing = async () => {
    setBriefingOpen(true);
    setBriefingLoading(true);
    try {
      const data = await getCoordinatorBriefing(scope);
      setBriefingData(data);
    } catch (e) {
      showToastMessage("Error al cargar Briefing IA", "error");
    } finally {
      setBriefingLoading(false);
    }
  };

  const handleScanBriefing = async () => {
    setBriefingScanning(true);
    try {
      const data = await scanCoordinatorBriefing(scope);
      if (data?.briefing) setBriefingData(data.briefing);
      showToastMessage(`Escaneo completado: ${data?.alerts_created || 0} alerta(s) generada(s)`, "success");
    } catch (e) {
      showToastMessage("Error al ejecutar escaneo proactivo", "error");
    } finally {
      setBriefingScanning(false);
    }
  };

  const handleExportAttendanceCSV = () => {
    if (!selectedActivity) return;
    const headers = ["ID", "Usuario", "Email", "Estado", "Horas", "Llegada", "Salida"];
    const rows = (selectedActivity.volunteers || []).map((v) => [
      v.id,
      `"${(v.user?.username || "").replace(/"/g, '""')}"`,
      `"${(v.user?.email || "").replace(/"/g, '""')}"`,
      v.status,
      v.hours_contributed || 0,
      v.arrived_at || "",
      v.completed_at || "",
    ].join(","));
    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `asistencia_actividad_${selectedActivity.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleVolunteers = useMemo(() => {
    const vols = selectedActivity?.volunteers || [];
    if (volTab === "all") return vols;
    return vols.filter((v) => v.status === volTab);
  }, [selectedActivity, volTab]);

  return (
    <div className="layout">
      <Sidebar />
      <div className="coord-container">
        <div className="coord-header">
          <div>
            <h1>Centro de Mando del Coordinador</h1>
            <p>Control de actividades en campo, asistencia QR, aprobaciones y agentes IA</p>
          </div>
          <div className="coord-actions-bar">
            <button className="coord-btn ai" onClick={handleOpenBriefing}>
              <Sparkles size={15} /> Briefing IA de Campo
            </button>
            <button
              className={`coord-btn ${scope === "mine" ? "primary" : ""}`}
              onClick={() => setScope("mine")}
            >
              Mis Asignadas
            </button>
            <button
              className={`coord-btn ${scope === "all" ? "primary" : ""}`}
              onClick={() => setScope("all")}
            >
              Todas
            </button>
          </div>
        </div>

        <div className="coord-kpi-grid">
          <div className="coord-kpi-card">
            <div>
              <span>Actividades</span>
              <strong>{kpis.total}</strong>
            </div>
            <ClipboardList size={18} color="#475569" />
          </div>
          <div className="coord-kpi-card">
            <div>
              <span>En Progreso</span>
              <strong>{kpis.inProgress}</strong>
            </div>
            <Play size={18} color="#16a34a" />
          </div>
          <div className="coord-kpi-card">
            <div>
              <span>Voluntarios en Sitio</span>
              <strong>{kpis.presentNow}</strong>
            </div>
            <Users size={18} color="#2563eb" />
          </div>
          <div className="coord-kpi-card">
            <div>
              <span>Cupos por Cubrir</span>
              <strong>{kpis.openSlots}</strong>
            </div>
            <Sparkles size={18} color="#d97706" />
          </div>
        </div>

        <div className="coord-toolbar">
          <div className="coord-pills">
            {[
              { id: "all", label: `Todas (${activities.length})` },
              { id: "pending", label: "Pendientes" },
              { id: "in_progress", label: "En Progreso" },
              { id: "done", label: "Completadas" },
            ].map((p) => (
              <button
                key={p.id}
                className={`coord-pill ${statusFilter === p.id ? "active" : ""}`}
                onClick={() => setStatusFilter(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="coord-search">
            <Search size={15} />
            <input
              placeholder="Buscar actividad o campaña..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div className="coord-detail-panel" style={{ textAlign: "center", padding: "36px", color: "#64748b" }}>
            Cargando actividades de coordinación...
          </div>
        ) : (
          <div className="coord-workspace">
            {/* LEFT LIST */}
            <div className="coord-list">
              {filteredActivities.length === 0 ? (
                <div className="coord-act-card" style={{ textAlign: "center", color: "#64748b" }}>
                  No hay actividades para mostrar con este filtro.
                </div>
              ) : (
                filteredActivities.map((a) => {
                  const st = STATUS_META[a.status] || { label: a.status, cls: "" };
                  const confirmed = (a.volunteers || []).filter(
                    (v) => v.status === "approved" || v.status === "present" || v.status === "completed"
                  ).length;
                  return (
                    <div
                      key={a.id}
                      className={`coord-act-card ${selectedActivity?.id === a.id ? "selected" : ""}`}
                      onClick={() => {
                        setSelectedActivityId(a.id);
                        setVolTab("all");
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                        <strong style={{ fontSize: "0.92rem", color: "#0f172a" }}>{a.title}</strong>
                        <span className={`coord-badge ${st.cls}`}>{st.label}</span>
                      </div>
                      <div style={{ fontSize: "0.78rem", color: "#64748b", marginTop: "4px" }}>
                        {a.campaign_title || `Campaña #${a.campaign}`}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "#475569", marginTop: "8px", display: "flex", justifyContent: "space-between" }}>
                        <span>Cupo: {confirmed}/{a.required_volunteers || 0}</span>
                        <span>{a.volunteers?.length || 0} registros</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* RIGHT DETAIL */}
            {selectedActivity ? (
              <div className="coord-detail-panel">
                <div className="coord-detail-header">
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <h2 style={{ margin: 0, fontSize: "1.18rem", color: "#0f172a" }}>
                        {selectedActivity.title}
                      </h2>
                      <span className={`coord-badge ${STATUS_META[selectedActivity.status]?.cls || ""}`}>
                        {STATUS_META[selectedActivity.status]?.label || selectedActivity.status}
                      </span>
                    </div>
                    <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "#64748b" }}>
                      {selectedActivity.campaign_title || `Campaña #${selectedActivity.campaign}`} · Cupo requerido: {selectedActivity.required_volunteers}
                    </p>
                  </div>

                  <div className="coord-actions-bar">
                    {selectedActivity.status === "pending" && (
                      <button
                        className="coord-btn success"
                        onClick={() => handleChangeActivityStatus(selectedActivity, "in_progress", "Iniciar Actividad")}
                      >
                        <Play size={14} /> Iniciar
                      </button>
                    )}
                    {selectedActivity.status === "in_progress" && (
                      <button
                        className="coord-btn primary"
                        onClick={() => handleChangeActivityStatus(selectedActivity, "done", "Finalizar Actividad")}
                      >
                        <Flag size={14} /> Finalizar
                      </button>
                    )}
                    <button
                      className="coord-btn ai"
                      onClick={() => {
                        setShowMatchmaker(true);
                        fetchSuggestions(selectedActivity.id);
                      }}
                    >
                      <Sparkles size={14} /> IA Sugerencias
                    </button>
                    <button
                      className="coord-btn"
                      onClick={() => setBroadcastOpen(true)}
                    >
                      <Send size={14} /> Aviso Masivo
                    </button>
                    <button
                      className="coord-btn"
                      onClick={() => {
                        setSelectedQrToken(selectedActivity.attendance_token);
                        setQrType("attendance");
                        setQrModalOpen(true);
                      }}
                    >
                      <QrCode size={14} /> QR Llegada
                    </button>
                    <button
                      className="coord-btn"
                      onClick={() => {
                        setSelectedQrToken(selectedActivity.completion_token);
                        setQrType("completion");
                        setQrModalOpen(true);
                      }}
                    >
                      <CheckCircle size={14} /> QR Salida
                    </button>
                    <button className="coord-btn" onClick={handleExportAttendanceCSV}>
                      <Download size={14} /> CSV
                    </button>
                  </div>
                </div>

                {/* VOLUNTEER FILTER TABS */}
                <div className="coord-pills" style={{ marginBottom: "12px" }}>
                  {[
                    { id: "all", label: `Todos (${selectedActivity.volunteers?.length || 0})` },
                    { id: "applied", label: "Postulantes" },
                    { id: "approved", label: "Aprobados" },
                    { id: "present", label: "En sitio" },
                    { id: "completed", label: "Completados" },
                    { id: "invited", label: "Invitados" },
                  ].map((t) => (
                    <button
                      key={t.id}
                      className={`coord-pill ${volTab === t.id ? "active" : ""}`}
                      onClick={() => setVolTab(t.id)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {visibleVolunteers.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "26px", color: "#64748b", fontSize: "0.85rem" }}>
                      No hay voluntarios en esta categoría.
                    </div>
                  ) : (
                    visibleVolunteers.map((vol) => {
                      const stMeta = VOL_STATUS_LABELS[vol.status] || { label: vol.status, cls: "" };
                      return (
                        <div key={vol.id} className="coord-vol-row">
                          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <div
                              style={{
                                width: "34px",
                                height: "34px",
                                borderRadius: "8px",
                                background: "#0f172a",
                                color: "#ffffff",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontWeight: 700,
                                fontSize: "0.8rem",
                              }}
                            >
                              {(vol.user?.username || "U").charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div style={{ fontWeight: 600, fontSize: "0.86rem", color: "#0f172a" }}>
                                {vol.user?.username || "Usuario"}
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "2px" }}>
                                <span className={`coord-badge ${stMeta.cls}`}>{stMeta.label}</span>
                                {vol.status === "completed" && (
                                  <span style={{ fontSize: "0.75rem", color: "#475569" }}>
                                    {vol.hours_contributed || 0}h acreditadas
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="coord-actions-bar">
                            {(vol.status === "applied" || vol.status === "pending") && (
                              <>
                                <button
                                  className="coord-btn success"
                                  onClick={() => handleManualAttendance(vol.id, "approve", "Aprobar postulante")}
                                >
                                  <UserCheck size={13} /> Aprobar
                                </button>
                                <button
                                  className="coord-btn"
                                  onClick={() => handleManualAttendance(vol.id, "mark_absent", "Rechazar postulante")}
                                >
                                  <UserX size={13} /> Rechazar
                                </button>
                              </>
                            )}
                            {vol.status === "approved" && (
                              <>
                                <button
                                  className="coord-btn success"
                                  onClick={() => handleManualAttendance(vol.id, "check_in", "Check-in manual")}
                                >
                                  <Check size={13} /> Check-in
                                </button>
                                <button
                                  className="coord-btn"
                                  onClick={() => handleManualAttendance(vol.id, "mark_absent", "Marcar ausente")}
                                >
                                  <UserX size={13} /> Ausente
                                </button>
                              </>
                            )}
                            {vol.status === "present" && (
                              <button
                                className="coord-btn primary"
                                onClick={() => handleManualAttendance(vol.id, "check_out", "Check-out manual")}
                              >
                                <CheckCircle size={13} /> Check-out
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="coord-detail-panel" style={{ textAlign: "center", padding: "36px", color: "#64748b" }}>
                Selecciona una actividad de la lista para gestionar su operación.
              </div>
            )}
          </div>
        )}
      </div>

      <CoordinatorBriefingModal
        isOpen={briefingOpen}
        onClose={() => setBriefingOpen(false)}
        briefing={briefingData}
        loading={briefingLoading}
        scanning={briefingScanning}
        onScan={handleScanBriefing}
        onSelectActivityId={(id) => setSelectedActivityId(id)}
      />

      <CoordinatorMatchmakerModal
        isOpen={showMatchmaker}
        onClose={() => setShowMatchmaker(false)}
        activityTitle={selectedActivity?.title || ""}
        loading={loadingSuggestions}
        suggestions={suggestedVolunteers}
        invitedIds={invitedIds}
        onInvite={inviteVolunteer}
      />

      <CoordinatorBroadcastModal
        isOpen={broadcastOpen}
        onClose={() => setBroadcastOpen(false)}
        activityTitle={selectedActivity?.title || ""}
        onSend={handleSendBroadcast}
        sending={sendingBroadcast}
      />

      <CoordinatorQrModal
        isOpen={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        qrType={qrType}
        token={selectedQrToken}
        frontendUrl={FRONTEND_URL}
        onCopied={() => showToastMessage("Enlace QR copiado al portapapeles", "success")}
      />

      {toast && (
        <div className="coord-toast">
          {toast.type === "success" ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
          <span>{toast.message}</span>
        </div>
      )}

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
