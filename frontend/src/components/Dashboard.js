import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "./Sidebar";
import "./Dashboard.css";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
  CategoryScale,
  LinearScale,
  BarElement,
} from "chart.js";

import { Pie, Bar } from "react-chartjs-2";
import {
  DollarSign,
  Award,
  Users,
  Activity,
  FileDown,
  PlusCircle,
  TrendingUp,
  Heart
} from "lucide-react";

import { getCampaigns } from "../services/campaignService";
import { getDonations } from "../services/donationService";
import { getVolunteerApplications } from "../services/volunteerService";
import { getUsers } from "../services/authService";

ChartJS.register(
  ArcElement,
  Tooltip,
  Legend,
  CategoryScale,
  LinearScale,
  BarElement
);

function Dashboard() {
  const [campaigns, setCampaigns] = useState([]);
  const [donaciones, setDonaciones] = useState([]);
  const [volunteers, setVolunteers] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  // =====================================================
  // CARGAR DATOS REALES
  // =====================================================
  const loadDashboardData = async () => {
    const token = localStorage.getItem("token");
    setLoading(true);

    try {
      const [campaignsRes, donationsRes, volunteersRes, usersRes] = await Promise.all([
        getCampaigns().catch(e => { console.error(e); return { data: [] }; }),
        getDonations().catch(e => { console.error(e); return { data: [] }; }),
        getVolunteerApplications().catch(e => { console.error(e); return { data: [] }; }),
        getUsers(token).catch(e => { console.error(e); return { data: [] }; })
      ]);

      const camps = Array.isArray(campaignsRes.data) ? campaignsRes.data : campaignsRes.data.results || [];
      const dons = Array.isArray(donationsRes.data) ? donationsRes.data : donationsRes.data.results || [];
      const vols = Array.isArray(volunteersRes.data) ? volunteersRes.data : volunteersRes.data.results || [];
      const usrs = Array.isArray(usersRes.data) ? usersRes.data : (usersRes.results || usersRes || []);

      setCampaigns(camps);
      setDonaciones(dons);
      setVolunteers(vols);
      setUsers(usrs);
    } catch (error) {
      console.error("Error cargando datos del dashboard", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }
    loadDashboardData();
  }, [navigate]);

  // =====================================================
  // CALCULO DE METRICAS
  // =====================================================
  // Monto total aprobado
  const totalRecaudadoBs = donaciones
    .filter((d) => d.status === "approved")
    .reduce((sum, d) => sum + parseFloat(d.amount || 0), 0);

  const campañasActivas = campaigns.filter((c) => c.status === "active").length;
  const voluntariosAprobados = volunteers.filter((v) => v.status === "approved").length;
  const donacionesPendientes = donaciones.filter((d) => d.status === "pending").length;

  // Gráfico de pastel (Estado de Donaciones)
  const approvedDons = donaciones.filter(d => d.status === "approved").length;
  const pendingDons = donaciones.filter(d => d.status === "pending").length;
  const rejectedDons = donaciones.filter(d => d.status === "rejected").length;

  const pieData = {
    labels: ["Aprobadas", "Pendientes", "Rechazadas"],
    datasets: [
      {
        data: [approvedDons, pendingDons, rejectedDons],
        backgroundColor: ["#10b981", "#f59e0b", "#ef4444"],
        borderWidth: 1,
      },
    ],
  };

  // Gráfico de barras (Recaudación de campañas)
  const limitCampaigns = campaigns.slice(0, 6);
  const barData = {
    labels: limitCampaigns.map(c => c.title.length > 15 ? c.title.substring(0, 15) + "..." : c.title),
    datasets: [
      {
        label: "Recaudado (Bs)",
        data: limitCampaigns.map(c => parseFloat(c.collected_amount || 0)),
        backgroundColor: "#14b8a6",
      },
      {
        label: "Meta (Bs)",
        data: limitCampaigns.map(c => parseFloat(c.goal_amount || 0)),
        backgroundColor: "#cbd5e1",
      }
    ],
  };

  // =====================================================
  // EXPORTAR REPORTE A PDF
  // =====================================================
  const exportPDF = () => {
    const doc = new jsPDF();
    const currentDate = new Date().toLocaleDateString("es-ES", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    // Cabecera branding
    doc.setFillColor(20, 184, 166); // Teal
    doc.rect(0, 0, 210, 40, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.text("FUNDACIÓN UNIFRANZ", 14, 25);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("Reporte Ejecutivo de Gestión y Métricas", 14, 32);
    doc.text(`Fecha: ${currentDate}`, 150, 32);

    // Sección 1: KPIs
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("1. Resumen Ejecutivo (Métricas Clave)", 14, 55);

    autoTable(doc, {
      startY: 60,
      head: [["Métrica del Sistema", "Valor Actual"]],
      body: [
        ["Monto Total Recaudado", `${totalRecaudadoBs.toFixed(2)} Bs`],
        ["Campañas Activas de Ayuda", `${campañasActivas} de ${campaigns.length}`],
        ["Voluntarios Oficiales Aprobados", `${voluntariosAprobados} voluntarios`],
        ["Solicitudes de Donación Pendientes", `${donacionesPendientes} pendientes`],
        ["Usuarios Totales Registrados", `${users.length} usuarios`],
      ],
      theme: "striped",
      headStyles: { fillColor: [20, 184, 166] },
      styles: { fontSize: 10 }
    });

    // Sección 2: Campañas
    const nextY = doc.lastAutoTable.finalY + 15;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("2. Desglose de Campañas Sociales", 14, nextY);

    const campaignsBody = campaigns.map((c) => [
      c.id,
      c.title,
      c.status === "active" ? "Activo" : "Inactivo",
      `${parseFloat(c.goal_amount || 0).toFixed(2)} Bs`,
      `${parseFloat(c.collected_amount || 0).toFixed(2)} Bs`,
      `${((parseFloat(c.collected_amount || 0) / parseFloat(c.goal_amount || 1)) * 100).toFixed(1)}%`
    ]);

    autoTable(doc, {
      startY: nextY + 5,
      head: [["ID", "Título de Campaña", "Estado", "Meta Bs", "Recaudado Bs", "Progreso"]],
      body: campaignsBody,
      theme: "grid",
      headStyles: { fillColor: [59, 130, 246] },
      styles: { fontSize: 9 }
    });

    // Sección 3: Historial
    const nextY2 = doc.lastAutoTable.finalY + 15;
    let startY3 = nextY2;
    if (startY3 > 230) {
      doc.addPage();
      startY3 = 20;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("3. Historial Reciente de Donaciones Recibidas", 14, startY3);

    const recentDons = donaciones.slice(0, 10).map((d) => [
      d.id,
      d.donor?.email || d.donor?.username || "Anónimo",
      d.destination_type === "campaign" ? `Campaña: ${d.campaign?.title || "N/A"}` : "General",
      `${parseFloat(d.amount || 0).toFixed(2)} Bs`,
      d.status === "approved" ? "Aprobado" : d.status === "pending" ? "Pendiente" : "Rechazado"
    ]);

    autoTable(doc, {
      startY: startY3 + 5,
      head: [["ID", "Donante", "Destino", "Monto", "Estado"]],
      body: recentDons,
      theme: "striped",
      headStyles: { fillColor: [236, 72, 153] },
      styles: { fontSize: 9 }
    });

    // Pie de página
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(
        "Fundación Unifranz - Todos los derechos reservados. Reporte de uso interno de la administración.",
        14,
        285
      );
      doc.text(`Página ${i} de ${totalPages}`, 180, 285);
    }

    doc.save(`Reporte_Ejecutivo_Unifranz_${new Date().toISOString().slice(0,10)}.pdf`);
  };

  return (
    <div className="layout">
      <Sidebar />

      <div className="content">
        {/* HEADER */}
        <header className="dashboard-header">
          <div>
            <h1>Panel Principal</h1>
            <p className="subtitle">
              Métricas reales y resumen general del sistema
            </p>
          </div>

          <div className="header-actions">
            <button className="primary-btn" onClick={exportPDF}>
              <FileDown size={16} />
              Exportar Reporte PDF
            </button>
          </div>
        </header>

        {loading ? (
          <div className="loading">Cargando métricas y análisis...</div>
        ) : (
          <>
            {/* STATS */}
            <section className="stats">
              <div className="stat-card">
                <div className="stat-icon-wrapper" style={{ background: "rgba(20, 184, 166, 0.1)", color: "#14b8a6", display: "inline-flex", padding: "10px", borderRadius: "12px", width: "fit-content", marginBottom: "12px" }}>
                  <DollarSign size={20} />
                </div>
                <h3>Recaudación Total</h3>
                <p>{totalRecaudadoBs.toFixed(2)} Bs</p>
              </div>

              <div className="stat-card">
                <div className="stat-icon-wrapper" style={{ background: "rgba(59, 130, 246, 0.1)", color: "#3b82f6", display: "inline-flex", padding: "10px", borderRadius: "12px", width: "fit-content", marginBottom: "12px" }}>
                  <Activity size={20} />
                </div>
                <h3>Campañas Activas</h3>
                <p>{campañasActivas}</p>
              </div>

              <div className="stat-card">
                <div className="stat-icon-wrapper" style={{ background: "rgba(236, 72, 153, 0.1)", color: "#ec4899", display: "inline-flex", padding: "10px", borderRadius: "12px", width: "fit-content", marginBottom: "12px" }}>
                  <Award size={20} />
                </div>
                <h3>Voluntarios Aprobados</h3>
                <p>{voluntariosAprobados}</p>
              </div>

              <div className="stat-card">
                <div className="stat-icon-wrapper" style={{ background: "rgba(168, 85, 247, 0.1)", color: "#a855f7", display: "inline-flex", padding: "10px", borderRadius: "12px", width: "fit-content", marginBottom: "12px" }}>
                  <Users size={20} />
                </div>
                <h3>Usuarios Registrados</h3>
                <p>{users.length}</p>
              </div>
            </section>

            {/* GRAFICAS */}
            <section className="charts">
              <div className="chart-card">
                <h3>Estado de Donaciones Recibidas</h3>
                <div style={{ height: "260px", display: "flex", justifyContent: "center", alignItems: "center" }}>
                  <Pie data={pieData} options={{ maintainAspectRatio: false }} />
                </div>
              </div>

              <div className="chart-card">
                <h3>Recaudado vs Meta (Campañas)</h3>
                <div style={{ height: "260px" }}>
                  <Bar data={barData} options={{ maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }} />
                </div>
              </div>
            </section>

            {/* LISTAS */}
            <section className="donaciones-section">
              <h2>Campañas y Progreso de Recaudación</h2>
              {campaigns.length === 0 ? (
                <div className="empty-state">
                  <h3>No hay campañas registradas todavía</h3>
                  <p>Cuando agregues campañas en el panel de Campañas aparecerán aquí.</p>
                </div>
              ) : (
                <div className="cards">
                  {campaigns.slice(0, 6).map((c) => {
                    const pct = c.goal_amount > 0 ? Math.round((parseFloat(c.collected_amount || 0) / parseFloat(c.goal_amount)) * 100) : 0;
                    return (
                      <div className="card" key={c.id}>
                        <div className="card-header">
                          <h3>{c.title}</h3>
                          <span className={`estado ${c.status === "active" ? "activo" : "completado"}`}>
                            {c.status === "active" ? "Activo" : "Inactivo"}
                          </span>
                        </div>

                        <p className="descripcion">
                          {c.description?.length > 100 ? c.description.substring(0, 100) + "..." : c.description || "Sin descripción disponible."}
                        </p>

                        <div style={{ display: "flex", flexDirection: "column", gap: "6px", margin: "10px 0" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", fontWeight: "600", color: "var(--text-light)" }}>
                            <span>Progreso: {pct}%</span>
                            <span>{c.collected_amount} / {c.goal_amount} Bs</span>
                          </div>
                          <div style={{ width: "100%", background: "#e2e8f0", height: "8px", borderRadius: "4px", overflow: "hidden" }}>
                            <div style={{ width: `${Math.min(pct, 100)}%`, background: pct >= 100 ? "var(--success)" : "var(--primary)", height: "100%" }}></div>
                          </div>
                        </div>

                        <div className="card-actions">
                          <button
                            onClick={() => navigate(`/campaigns`)}
                            className="ver-btn"
                          >
                            Ir a Campañas
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

export default Dashboard;