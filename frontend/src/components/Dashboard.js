import React, { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "./Sidebar";
import "./Dashboard.css";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import Tilt from "react-parallax-tilt";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, Stars, Html, OrbitControls } from "@react-three/drei";
import * as THREE from 'three';
import ReportPreviewModal from "./ReportPreviewModal/ReportPreviewModal";

import {
  DollarSign,
  Award,
  Users,
  Activity,
  FileDown,
  ClipboardList,
  AlertCircle
} from "lucide-react";

import { getCampaigns } from "../services/campaignService";
import { getDonations } from "../services/donationService";
import { getVolunteerApplications } from "../services/volunteerService";
import { getUsers } from "../services/authService";
import { getTasks } from "../services/TaskService";
import helpRequestService from "../services/helpRequestService";

// --- FONDO 3D ELEGANTE ---
const FloatingBackground = () => {
  const meshRef1 = useRef();
  const meshRef2 = useRef();
  
  useFrame((state, delta) => {
    meshRef1.current.rotation.x += delta * 0.1;
    meshRef1.current.rotation.y += delta * 0.15;
    meshRef2.current.rotation.x -= delta * 0.05;
    meshRef2.current.rotation.y += delta * 0.1;
  });

  return (
    <>
      <ambientLight intensity={0.8} />
      <directionalLight position={[10, 10, 5]} intensity={1.5} color="#ffffff" />
      
      {/* Geometrías empujadas muy al fondo (Z=-20) y con colores pastel muy sutiles */}
      <Float speed={1.5} rotationIntensity={1} floatIntensity={2} position={[-8, 4, -20]}>
        <mesh ref={meshRef1}>
          <torusKnotGeometry args={[3, 0.5, 128, 32]} />
          <meshStandardMaterial color="#bbf7d0" wireframe opacity={0.15} transparent />
        </mesh>
      </Float>

      <Float speed={1} rotationIntensity={1.5} floatIntensity={2} position={[8, -4, -25]}>
        <mesh ref={meshRef2}>
          <icosahedronGeometry args={[4, 1]} />
          <meshStandardMaterial color="#fbcfe8" wireframe opacity={0.15} transparent />
        </mesh>
      </Float>
      
      {/* Estrellas muy tenues y al fondo */}
      <Stars radius={150} depth={50} count={3000} factor={4} saturation={0} fade speed={0.5} opacity={0.1} />
    </>
  );
};

// --- GRÁFICO PASTEL 3D NATIVO ---
const PieSlice = ({ startAngle, length, color, label, value, index }) => {
  const [hovered, setHovered] = useState(false);
  const radius = 2.5;
  const height = hovered ? 0.8 : 0.4;
  
  // Calcular posición del centro de la tajada para sacar la etiqueta
  const midAngle = startAngle + length / 2;
  const labelX = Math.cos(midAngle) * (radius + 1.2);
  const labelZ = Math.sin(midAngle) * (radius + 1.2);

  // Animar extrusión en hover
  const groupRef = useRef();
  useFrame(() => {
    const targetY = hovered ? 0.3 : 0;
    groupRef.current.position.y += (targetY - groupRef.current.position.y) * 0.1;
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
        <meshStandardMaterial color={hovered ? new THREE.Color(color).lerp(new THREE.Color("white"), 0.2) : color} roughness={0.3} metalness={0.1} />
      </mesh>
      
      {/* Etiqueta HTML flotante */}
      {length > 0 && (
        <Html position={[labelX, 0.5, labelZ]} center zIndexRange={[100, 0]}>
          <div className="chart-label" style={{ transform: hovered ? 'scale(1.1)' : 'scale(1)' }}>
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
    <Canvas camera={{ position: [0, 5, 6], fov: 45 }} shadows>
      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 10, 5]} intensity={1.5} castShadow />
      <OrbitControls enableZoom={false} minPolarAngle={Math.PI/4} maxPolarAngle={Math.PI/2.5} />
      
      <group position={[0, -0.5, 0]}>
        {total === 0 ? (
          <Html center><div className="chart-label">Sin donaciones</div></Html>
        ) : (
          data.map((item, i) => {
            const length = (item.value / total) * Math.PI * 2;
            const slice = <PieSlice key={i} index={i} startAngle={currentAngle} length={length} color={item.color} label={item.label} value={item.value} />;
            currentAngle += length;
            return slice;
          })
        )}
      </group>
    </Canvas>
  );
};

// --- GRÁFICO DE BARRAS 3D NATIVO ---
const BarColumn = ({ value, maxValue, index, totalBars, label }) => {
  const [hovered, setHovered] = useState(false);
  
  // Normalizar altura
  const maxHeight = 4;
  const height = maxValue > 0 ? (value / maxValue) * maxHeight : 0.1;
  
  // Posicionar barras en línea
  const spacing = 1.2;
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
        <boxGeometry args={[0.8, height, 0.8]} />
        <meshStandardMaterial color={hovered ? "#0ea5e9" : "#14b8a6"} roughness={0.2} metalness={0.2} />
      </mesh>

      {/* Etiqueta del valor arriba de la barra */}
      {hovered && (
        <Html position={[0, height + 0.5, 0]} center zIndexRange={[100, 0]}>
          <div className="chart-label" style={{background: "#0ea5e9", color: "white"}}>Bs {value.toFixed(0)}</div>
        </Html>
      )}

      {/* Etiqueta inferior */}
      <Html position={[0, -0.5, 0]} center zIndexRange={[100, 0]}>
        <div className="chart-label-bar">{label}</div>
      </Html>
    </group>
  );
};

const ThreeDBarChart = ({ campaigns }) => {
  const maxVal = Math.max(...campaigns.map(c => parseFloat(c.collected_amount || 0)), 1);

  return (
    <Canvas camera={{ position: [0, 3, 8], fov: 45 }} shadows>
      <ambientLight intensity={0.6} />
      <directionalLight position={[5, 10, 5]} intensity={1.5} castShadow />
      <OrbitControls enableZoom={false} enablePan={false} minPolarAngle={Math.PI/3} maxPolarAngle={Math.PI/2.2} />
      
      <group position={[0, -1.5, 0]}>
        {/* Plataforma base */}
        <mesh position={[0, -0.1, 0]} receiveShadow>
          <boxGeometry args={[campaigns.length * 1.5 + 1, 0.2, 2]} />
          <meshStandardMaterial color="#f1f5f9" />
        </mesh>

        {campaigns.length === 0 ? (
          <Html center><div className="chart-label">Sin campañas</div></Html>
        ) : (
          campaigns.map((c, i) => (
            <BarColumn 
              key={c.id} 
              index={i} 
              totalBars={campaigns.length} 
              value={parseFloat(c.collected_amount || 0)} 
              maxValue={maxVal} 
              label={c.title.length > 10 ? c.title.substring(0, 8) + ".." : c.title} 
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
  const [volunteers, setVolunteers] = useState([]);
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
      const [campaignsRes, donationsRes, volunteersRes, usersRes, tasksRes, requestsRes] = await Promise.all([
        getCampaigns().catch(e => { console.error(e); return { data: [] }; }),
        getDonations().catch(e => { console.error(e); return { data: [] }; }),
        getVolunteerApplications().catch(e => { console.error(e); return { data: [] }; }),
        getUsers(token).catch(e => { console.error(e); return { data: [] }; }),
        getTasks().catch(e => { console.error(e); return []; }),
        helpRequestService.getAllRequests().catch(e => { console.error(e); return []; })
      ]);

      setCampaigns(Array.isArray(campaignsRes.data) ? campaignsRes.data : campaignsRes.data.results || []);
      setDonaciones(Array.isArray(donationsRes.data) ? donationsRes.data : donationsRes.data.results || []);
      setVolunteers(Array.isArray(volunteersRes.data) ? volunteersRes.data : volunteersRes.data.results || []);
      setUsers(Array.isArray(usersRes.data) ? usersRes.data : (usersRes.results || usersRes || []));
      setTasks(Array.isArray(tasksRes) ? tasksRes : (tasksRes.results || []));
      setAidRequests(Array.isArray(requestsRes) ? requestsRes : (requestsRes.results || []));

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
  const totalRecaudadoBs = donaciones.filter((d) => d.status === "approved").reduce((sum, d) => sum + parseFloat(d.amount || 0), 0);
  const campañasActivas = campaigns.filter((c) => c.status === "active").length;
  
  const activeUsers = users.filter(u => u.is_active);
  const activeVolunteers = activeUsers.filter(u => u.role?.name === "Voluntario").length;

  const pendingTasks = tasks.filter(t => t.status === "pending" || t.status === "in_progress").length;
  const pendingRequests = aidRequests.filter(r => r.status === "pending").length;

  // Datos para gráficos 3D
  const pieDonationData = [
    { label: "Aprobadas", value: donaciones.filter(d => d.status === "approved").length, color: "#10b981" },
    { label: "Pendientes", value: donaciones.filter(d => d.status === "pending").length, color: "#f59e0b" },
    { label: "Rechazadas", value: donaciones.filter(d => d.status === "rejected").length, color: "#ef4444" }
  ].filter(d => d.value > 0);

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
    aidRequests
  };

  return (
    <div className="layout">
      {/* 3D Canvas Background Lejano y Sutil */}
      <div className="three-canvas-container">
        <Canvas camera={{ position: [0, 0, 10], fov: 50 }}>
          <FloatingBackground />
        </Canvas>
      </div>

      <Sidebar />

      <div className="content">
        <header className="dashboard-header">
          <div>
            <h1>Panel Principal 3D</h1>
            <p className="subtitle">Métricas interactivas, logística y operaciones.</p>
          </div>
          <div className="header-actions">
            <button className="primary-btn" onClick={() => setReportModalOpen(true)}>
              <FileDown size={18} />
              Generar Reporte
            </button>
          </div>
        </header>

        {loading ? (
          <div className="loading">Construyendo entorno 3D...</div>
        ) : (
          <>
            {/* STATS 3D */}
            <section className="stats">
              <Tilt tiltMaxAngleX={10} tiltMaxAngleY={10} perspective={1000} scale={1.02} transitionSpeed={2000}>
                <div className="stat-card-inner">
                  <div className="stat-icon-wrapper"><DollarSign size={24} /></div>
                  <h3>Recaudación Total</h3>
                  <p>{totalRecaudadoBs.toFixed(2)} <span style={{fontSize: "1rem"}}>Bs</span></p>
                </div>
              </Tilt>

              <Tilt tiltMaxAngleX={10} tiltMaxAngleY={10} perspective={1000} scale={1.02} transitionSpeed={2000}>
                <div className="stat-card-inner">
                  <div className="stat-icon-wrapper" style={{color:"#3b82f6", background:"rgba(59,130,246,0.1)"}}>
                    <Activity size={24} />
                  </div>
                  <h3>Campañas Activas</h3>
                  <p>{campañasActivas}</p>
                </div>
              </Tilt>

              <Tilt tiltMaxAngleX={10} tiltMaxAngleY={10} perspective={1000} scale={1.02} transitionSpeed={2000}>
                <div className="stat-card-inner">
                  <div className="stat-icon-wrapper" style={{color:"#f59e0b", background:"rgba(245,158,11,0.1)"}}>
                    <ClipboardList size={24} />
                  </div>
                  <h3>Tareas Operativas</h3>
                  <p>{pendingTasks}</p>
                </div>
              </Tilt>

              <Tilt tiltMaxAngleX={10} tiltMaxAngleY={10} perspective={1000} scale={1.02} transitionSpeed={2000}>
                <div className="stat-card-inner">
                  <div className="stat-icon-wrapper" style={{color:"#ef4444", background:"rgba(239,68,68,0.1)"}}>
                    <AlertCircle size={24} />
                  </div>
                  <h3>Solicitudes de Ayuda</h3>
                  <p>{pendingRequests}</p>
                </div>
              </Tilt>

              <Tilt tiltMaxAngleX={10} tiltMaxAngleY={10} perspective={1000} scale={1.02} transitionSpeed={2000}>
                <div className="stat-card-inner">
                  <div className="stat-icon-wrapper" style={{color:"#a855f7", background:"rgba(168,85,247,0.1)"}}>
                    <Users size={24} />
                  </div>
                  <h3>Voluntarios Disp.</h3>
                  <p>{activeVolunteers}</p>
                </div>
              </Tilt>
            </section>

            {/* CHARTS NATIVOS 3D */}
            <section className="charts">
              <Tilt tiltMaxAngleX={5} tiltMaxAngleY={5} perspective={1500} transitionSpeed={2000} style={{height: "100%"}}>
                <div className="chart-card-inner">
                  <h3>Estado de Donaciones</h3>
                  <div className="chart-container-3d">
                    <ThreeDPieChart data={pieDonationData} />
                  </div>
                </div>
              </Tilt>

              <Tilt tiltMaxAngleX={5} tiltMaxAngleY={5} perspective={1500} transitionSpeed={2000} style={{height: "100%"}}>
                <div className="chart-card-inner">
                  <h3>Recaudación por Campaña</h3>
                  <div className="chart-container-3d">
                    <ThreeDBarChart campaigns={topCampaigns} />
                  </div>
                </div>
              </Tilt>
            </section>

            {/* LISTS */}
            <section className="dashboard-lists">
              <div className="list-section">
                <h2>Últimas Tareas Operativas</h2>
                {tasks.length === 0 ? (
                  <div className="empty-state">No hay tareas creadas.</div>
                ) : (
                  tasks.slice(0, 4).map(t => (
                    <Tilt key={t.id} tiltMaxAngleX={5} tiltMaxAngleY={5} perspective={1000}>
                      <div className="list-item" onClick={() => navigate('/coordinator-tasks')}>
                        <div className="item-info">
                          <span className="item-title">{t.title}</span>
                          <span className="item-subtitle">Voluntarios requeridos: {t.required_volunteers}</span>
                        </div>
                        <span className={`item-badge ${t.status}`}>{t.status}</span>
                      </div>
                    </Tilt>
                  ))
                )}
              </div>

              <div className="list-section">
                <h2>Solicitudes de Ayuda (Urgente)</h2>
                {aidRequests.length === 0 ? (
                  <div className="empty-state">No hay solicitudes pendientes.</div>
                ) : (
                  aidRequests.slice(0, 4).map(r => (
                    <Tilt key={r.id} tiltMaxAngleX={5} tiltMaxAngleY={5} perspective={1000}>
                      <div className="list-item" onClick={() => navigate('/aid-requests')}>
                        <div className="item-info">
                          <span className="item-title">{r.title}</span>
                          <span className="item-subtitle">{r.category} • {r.city}</span>
                        </div>
                        <span className={`item-badge ${r.status}`}>{r.status}</span>
                      </div>
                    </Tilt>
                  ))
                )}
              </div>
            </section>
          </>
        )}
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