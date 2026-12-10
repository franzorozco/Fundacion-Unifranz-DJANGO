import React, { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "./Sidebar";
import "./Dashboard.css";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import ReportPreviewModal from "./ReportPreviewModal/ReportPreviewModal";

import {
  DollarSign,
  Users,
  Activity,
  FileDown,
  ClipboardList,
  AlertCircle,
} from "lucide-react";

import { getCampaigns } from "../services/campaignService";
import { getDonations } from "../services/donationService";
import { getUsers } from "../services/authService";
import { getTasks } from "../services/TaskService";
import helpRequestService from "../services/helpRequestService";

// --- GRÁFICO PASTEL 3D ---
const PieSlice = ({ startAngle, length, color, label, value }) => {
  const [hovered, setHovered] = useState(false);
  const radius = 2.1;
  const height = hovered ? 0.65 : 0.4;

  const midAngle = startAngle + length / 2;
  const labelX = Math.cos(midAngle) * (radius + 0.9);
  const labelZ = Math.sin(midAngle) * (radius + 0.9);

  const groupRef = useRef();
  useFrame(() => {
    const targetY = hovered ? 0.2 : 0;
    if (groupRef.current) {
      groupRef.current.position.y += (targetY - groupRef.current.position.y) * 0.12;
    }
  });

  return (
    <group ref={groupRef}>
      <mesh
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
        rotation={[Math.PI / 2, 0, 0]}
        castShadow
        receiveShadow
      >
        <cylinderGeometry args={[radius, radius, height, 32, 1, false, startAngle, length]} />
        <meshStandardMaterial
          color={hovered ? new THREE.Color(color).lerp(new THREE.Color("white"), 0.2) : color}
          roughness={0.3}
          metalness={0.1}
        />
      </mesh>

      {hovered && length > 0 && (
        <Html position={[labelX, 0.5, labelZ]} center zIndexRange={[100, 0]}>
          <div className="chart-label">
            {label}: {value}
          </div>
        </Html>
      )}
    </group>
  );
};

const ThreeDPieChart = ({ data }) => {
  const total = data.reduce((a, b) => a + b.value, 0);
  let currentAngle = 0;

  return (
    <Canvas camera={{ position: [0, 4.6, 5.4], fov: 44 }} shadows>
      <ambientLight intensity={0.75} />
      <directionalLight position={[5, 10, 5]} intensity={1.4} castShadow />
      <OrbitControls enableZoom={false} minPolarAngle={Math.PI / 4} maxPolarAngle={Math.PI / 2.4} />

      <group position={[0, -0.25, 0]}>
        {total === 0 ? (
          <Html center>
            <div className="chart-label">Sin donaciones</div>
          </Html>
        ) : (
          data.map((item, i) => {
            const length = (item.value / total) * Math.PI * 2;
            const slice = (
              <PieSlice
                key={i}
                startAngle={currentAngle}
                length={length}
                color={item.color}
                label={item.label}
                value={item.value}
              />
            );
            currentAngle += length;
            return slice;
          })
        )}
      </group>
    </Canvas>
  );
};

// --- GRÁFICO DE BARRAS 3D ---
const BarColumn = ({ value, maxValue, index, totalBars, title }) => {
  const [hovered, setHovered] = useState(false);

  const maxHeight = 3.5;
  const height = maxValue > 0 ? Math.max((value / maxValue) * maxHeight, 0.15) : 0.15;

  const spacing = 1.3;
  const startX = -((totalBars - 1) * spacing) / 2;
  const x = startX + index * spacing;

  return (
    <group position={[x, 0, 0]}>
      <mesh
        position={[0, height / 2, 0]}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[0.78, height, 0.78]} />
        <meshStandardMaterial
          color={hovered ? "#0ea5e9" : "#14b8a6"}
          roughness={0.25}
          metalness={0.15}
        />
      </mesh>

      {hovered && (
        <Html position={[0, height + 0.55, 0]} center zIndexRange={[100, 0]}>
          <div className="chart-label" style={{ background: "#0f172a", color: "white" }}>
            {title}: Bs {value.toFixed(0)}
          </div>
        </Html>
      )}
    </group>
  );
};

const ThreeDBarChart = ({ campaigns }) => {
  const maxVal = Math.max(...campaigns.map((c) => parseFloat(c.collected_amount || 0)), 1);

  return (
    <Canvas camera={{ position: [0, 2.8, 8.8], fov: 42 }} shadows>
      <ambientLight intensity={0.75} />
      <directionalLight position={[5, 10, 5]} intensity={1.4} castShadow />
      <OrbitControls enableZoom={false} enablePan={false} minPolarAngle={Math.PI / 3} maxPolarAngle={Math.PI / 2.2} />

      <group position={[0, -1.35, 0]}>
        <mesh position={[0, -0.1, 0]} receiveShadow>
          <boxGeometry args={[Math.max(campaigns.length * 1.45, 4), 0.18, 1.8]} />
          <meshStandardMaterial color="#e2e8f0" />
        </mesh>

        {campaigns.length === 0 ? (
          <Html center>
            <div className="chart-label">Sin campañas</div>
          </Html>
        ) : (
          campaigns.map((c, i) => (
            <BarColumn
              key={c.id}
              index={i}
              totalBars={campaigns.length}
              value={parseFloat(c.collected_amount || 0)}
              maxValue={maxVal}
              title={c.title}
            />
          ))
        )}
      </group>
    </Canvas>
  );
};

function Dashboard() {
  const [campaigns, setCampaigns] = useState([]);
  const [donaciones, setDonaciones] = useState([]);
  const [users, setUsers] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [aidRequests, setAidRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const navigate = useNavigate();

  const loadDashboardData = async () => {
    const token = localStorage.getItem("token");
    setLoading(true);

    try {
      const [campaignsRes, donationsRes, usersRes, tasksRes, requestsRes] = await Promise.all([
        getCampaigns().catch((e) => { console.error(e); return { data: [] }; }),
        getDonations().catch((e) => { console.error(e); return { data: [] }; }),
        getUsers(token).catch((e) => { console.error(e); return { data: [] }; }),
        getTasks().catch((e) => { console.error(e); return []; }),
        helpRequestService.getAllRequests().catch((e) => { console.error(e); return []; }),
      ]);

      setCampaigns(Array.isArray(campaignsRes.data) ? campaignsRes.data : campaignsRes.data.results || []);
      setDonaciones(Array.isArray(donationsRes.data) ? donationsRes.data : donationsRes.data.results || []);
      setUsers(Array.isArray(usersRes.data) ? usersRes.data : usersRes.results || usersRes || []);
      setTasks(Array.isArray(tasksRes) ? tasksRes : tasksRes.results || []);
      setAidRequests(Array.isArray(requestsRes) ? requestsRes : requestsRes.results || []);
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

  // ================= METRICAS =================
  const totalRecaudadoBs = donaciones
    .filter((d) => d.status === "approved")
    .reduce((sum, d) => sum + parseFloat(d.amount || 0), 0);
  const campañasActivas = campaigns.filter((c) => c.status === "active").length;

  const activeUsers = users.filter((u) => u.is_active);
  const activeVolunteers = activeUsers.filter((u) => u.role?.name === "Voluntario").length;

  const pendingTasks = tasks.filter((t) => t.status === "pending" || t.status === "in_progress").length;
  const pendingRequests = aidRequests.filter((r) => r.status === "pending").length;

  const pieDonationData = [
    { label: "Aprobadas", value: donaciones.filter((d) => d.status === "approved").length, color: "#10b981" },
    { label: "Pendientes", value: donaciones.filter((d) => d.status === "pending").length, color: "#f59e0b" },
    { label: "Rechazadas", value: donaciones.filter((d) => d.status === "rejected").length, color: "#ef4444" },
  ].filter((d) => d.value > 0);

  const topCampaigns = campaigns.slice(0, 6);

  const reportData = {
    totalRecaudadoBs,
    campañasActivas,
    activeVolunteers,
    pendingTasks,
    pendingRequests,
    campaigns,
    donaciones,
    tasks,
    aidRequests,
  };

  return (
    <div className="layout dashboard-layout">
      <Sidebar />

      <div className="content">
        <div className="dashboard-inner">
          <header className="dashboard-header">
            <div>
              <h1>Panel Principal</h1>
              <p className="subtitle">Métricas generales, logística y operaciones en tiempo real.</p>
            </div>
            <div className="header-actions">
              <button className="primary-btn" onClick={() => setReportModalOpen(true)}>
                <FileDown size={16} />
                Generar Reporte
              </button>
            </div>
          </header>

          {loading ? (
            <div className="loading">Cargando métricas del panel...</div>
          ) : (
            <>
              {/* STATS COMPACTAS */}
              <section className="stats">
                <div className="stat-card-inner">
                  <div className="stat-icon-wrapper">
                    <DollarSign size={18} />
                  </div>
                  <div className="stat-meta">
                    <h3>Recaudación Total</h3>
                    <p>
                      {totalRecaudadoBs.toFixed(2)} <span>Bs</span>
                    </p>
                  </div>
                </div>

                <div className="stat-card-inner">
                  <div className="stat-icon-wrapper" style={{ color: "#3b82f6", background: "rgba(59,130,246,0.1)" }}>
                    <Activity size={18} />
                  </div>
                  <div className="stat-meta">
                    <h3>Campañas Activas</h3>
                    <p>{campañasActivas}</p>
                  </div>
                </div>

                <div className="stat-card-inner">
                  <div className="stat-icon-wrapper" style={{ color: "#f59e0b", background: "rgba(245,158,11,0.1)" }}>
                    <ClipboardList size={18} />
                  </div>
                  <div className="stat-meta">
                    <h3>Tareas Operativas</h3>
                    <p>{pendingTasks}</p>
                  </div>
                </div>

                <div className="stat-card-inner">
                  <div className="stat-icon-wrapper" style={{ color: "#ef4444", background: "rgba(239,68,68,0.1)" }}>
                    <AlertCircle size={18} />
                  </div>
                  <div className="stat-meta">
                    <h3>Solicitudes de Ayuda</h3>
                    <p>{pendingRequests}</p>
                  </div>
                </div>

                <div className="stat-card-inner">
                  <div className="stat-icon-wrapper" style={{ color: "#a855f7", background: "rgba(168,85,247,0.1)" }}>
                    <Users size={18} />
                  </div>
                  <div className="stat-meta">
                    <h3>Voluntarios Disp.</h3>
                    <p>{activeVolunteers}</p>
                  </div>
                </div>
              </section>

              {/* CHARTS 3D CON LEYENDA LIMPIA */}
              <section className="charts">
                <div className="chart-card-inner">
                  <h3>Estado de Donaciones</h3>
                  <div className="chart-container-3d">
                    <ThreeDPieChart data={pieDonationData} />
                  </div>
                  <div className="chart-legend">
                    {pieDonationData.length === 0 ? (
                      <span className="legend-empty">Sin donaciones registradas</span>
                    ) : (
                      pieDonationData.map((item) => (
                        <span key={item.label} className="legend-item">
                          <span className="legend-dot" style={{ background: item.color }} />
                          <span>{item.label}:</span>
                          <strong>{item.value}</strong>
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="chart-card-inner">
                  <h3>Recaudación por Campaña</h3>
                  <div className="chart-container-3d">
                    <ThreeDBarChart campaigns={topCampaigns} />
                  </div>
                  <div className="chart-legend">
                    {topCampaigns.length === 0 ? (
                      <span className="legend-empty">Sin campañas registradas</span>
                    ) : (
                      topCampaigns.map((c, idx) => (
                        <span key={c.id} className="legend-item" title={c.title}>
                          <span className="legend-dot" style={{ background: "#14b8a6" }} />
                          <span>
                            {idx + 1}. {c.title.length > 14 ? c.title.slice(0, 13) + "…" : c.title}:
                          </span>
                          <strong>Bs {parseFloat(c.collected_amount || 0).toFixed(0)}</strong>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </section>

              {/* LISTS */}
              <section className="dashboard-lists">
                <div className="list-section">
                  <h2>Últimas Tareas Operativas</h2>
                  {tasks.length === 0 ? (
                    <div className="empty-state">No hay tareas creadas.</div>
                  ) : (
                    tasks.slice(0, 4).map((t) => (
                      <div key={t.id} className="list-item" onClick={() => navigate("/Tasks")}>
                        <div className="item-info">
                          <span className="item-title">{t.title}</span>
                          <span className="item-subtitle">Voluntarios requeridos: {t.required_volunteers}</span>
                        </div>
                        <span className={`item-badge ${t.status}`}>{t.status}</span>
                      </div>
                    ))
                  )}
                </div>

                <div className="list-section">
                  <h2>Solicitudes de Ayuda (Urgente)</h2>
                  {aidRequests.length === 0 ? (
                    <div className="empty-state">No hay solicitudes pendientes.</div>
                  ) : (
                    aidRequests.slice(0, 4).map((r) => (
                      <div key={r.id} className="list-item" onClick={() => navigate("/coordinator/help-requests")}>
                        <div className="item-info">
                          <span className="item-title">{r.title}</span>
                          <span className="item-subtitle">
                            {r.category} • {r.city}
                          </span>
                        </div>
                        <span className={`item-badge ${r.status}`}>{r.status}</span>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      {reportModalOpen && (
        <ReportPreviewModal
          onClose={() => setReportModalOpen(false)}
          data={reportData}
        />
      )}
    </div>
  );
}

export default Dashboard;
