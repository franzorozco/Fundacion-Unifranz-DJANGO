import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  HeartHandshake,
  Users,
  Megaphone,
  LogOut,
  Menu,
  Brain,
  ClipboardList,
  HandCoins,
  HandHelping,
  Package,
  Briefcase,
  Activity,
} from "lucide-react";

import "./Sidebar.css";
import ConfirmModal from "./ConfirmModal/ConfirmModal";
function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [confirmState, setConfirmState] = useState({
    open: false,
    onConfirm: null,
    title: "",
    message: "",
    confirmText: "",
    variant: "warning",
    icon: undefined,
  });

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState((s) => ({ ...s, open: false, onConfirm: null }));

  const sidebarRef = useRef(null);



  const [permissions, setPermissions] = useState([]);

  useEffect(() => {
    const checkPermissions = () => {
      try {
        setPermissions(JSON.parse(localStorage.getItem("userPermissions") || "[]"));
      } catch (e) {
        setPermissions([]);
      }
    };

    window.addEventListener("storage", checkPermissions);
    checkPermissions();

    return () => window.removeEventListener("storage", checkPermissions);
  }, []);

  const hasDashboard = permissions.includes("view_admin_dashboard");
  const hasUsers = permissions.includes("manage_users");
  const hasCollaborators = permissions.includes("manage_collaborators") || permissions.includes("manage_users") || permissions.includes("view_admin_dashboard");
  const hasRoles = permissions.includes("manage_roles");
  const hasSkills = permissions.includes("manage_skills");
  const hasCampaigns = permissions.includes("manage_campaigns");
  const hasSolicitudes = permissions.includes("manage_solicitudes");
  const hasVolunteers = permissions.includes("manage_volunteers");
  const hasHelpRequests = permissions.includes("manage_help_requests");
  const hasDonations = permissions.includes("manage_donations");
  const hasTasks = permissions.includes("manage_tasks");
  const hasActivities = permissions.includes("manage_activities");
  const hasAIAgent = permissions.includes("use_ai_agent");

  let menuSections = [];

  if (hasDashboard || hasActivities || hasAIAgent) {
    // Admin / Coordinator sections
    const principalItems = [];
    if (hasDashboard) {
      principalItems.push({
        name: "Dashboard",
        icon: LayoutDashboard,
        path: "/dashboard",
      });
    }
    if (hasActivities) {
      principalItems.push({
        name: "Panel Coordinador",
        icon: ClipboardList,
        path: "/coordinator",
      });
    }
    if (principalItems.length > 0) {
      menuSections.push({
        section: "Principal",
        items: principalItems,
      });
    }

    const userMgmtItems = [];
    if (hasUsers) {
      userMgmtItems.push({
        name: "Usuarios",
        icon: HeartHandshake,
        path: "/users",
      });
    }
    if (hasCollaborators) {
      userMgmtItems.push({
        name: "Colaboradores",
        icon: HandHelping,
        path: "/colaboradores",
      });
    }
    if (hasRoles) {
      userMgmtItems.push({
        name: "Roles",
        icon: Users,
        path: "/roles",
      });
    }
    if (hasSkills) {
      userMgmtItems.push({
        name: "Habilidades",
        icon: Brain,
        path: "/skills",
      });
    }
    if (userMgmtItems.length > 0) {
      menuSections.push({
        section: "Gestión de Usuarios",
        items: userMgmtItems,
      });
    }

    const campItems = [];
    if (hasCampaigns) {
      campItems.push({
        name: "Campañas",
        icon: Megaphone,
        path: "/campaigns",
      });
    }
    if (hasSolicitudes) {
      campItems.push({
        name: "Postulantes a actividades",
        icon: ClipboardList,
        path: "/solicitudes",
      });
    }
    if (hasVolunteers) {
      campItems.push({
        name: "Solicitudes voluntarios",
        icon: Users,
        path: "/volunteer-requests",
      });
    }
    if (hasHelpRequests) {
      campItems.push({
        name: "Solicitudes de Ayuda",
        icon: HandHelping,
        path: "/coordinator/help-requests",
      });
    }
    if (hasDonations) {
      campItems.push({
        name: "Donaciones entrantes",
        icon: HandCoins,
        path: "/Donation-Incoming",
      });
      campItems.push({
        name: "Inventario y Distribución",
        icon: Package,
        path: "/inventario-donaciones",
      });
      campItems.push({
        name: "Recursos de Campaña",
        icon: Briefcase,
        path: "/recursos-campanas",
      });
    }
    if (campItems.length > 0) {
      menuSections.push({
        section: "Campañas y Voluntariado",
        items: campItems,
      });
    }

    const opsItems = [];
    if (hasTasks) {
      opsItems.push({
        name: "Tareas",
        icon: ClipboardList,
        path: "/tasks",
      });
    }
    if (opsItems.length > 0) {
      menuSections.push({
        section: "Operaciones",
        items: opsItems,
      });
    }

    const aiItems = [];
    if (hasDashboard || hasAIAgent) {
      aiItems.push({
        name: "Panel AgentOps",
        icon: Activity,
        path: "/agent-ops",
      });
    }
    if (hasDashboard) {
      aiItems.push({
        name: "Base de Conocimiento",
        icon: Brain,
        path: "/knowledge",
      });
    }
    if (aiItems.length > 0) {
      menuSections.push({
        section: "Agentes IA",
        items: aiItems,
      });
    }
  } else {
    // Normal volunteer / supervisor sections
    menuSections = [
      {
        section: "Campañas",
        items: [
          {
            name: "Explorar Campañas",
            icon: Megaphone,
            path: "/explore-campaigns",
          },
        ],
      },
      {
        section: "Mi Actividad",
        items: [
          {
            name: "Mis Tareas Activas",
            icon: ClipboardList,
            path: "/my-active-tasks",
          },
          {
            name: "Mi Actividad",
            icon: HeartHandshake,
            path: "/my-activity",
          },
        ],
      },
    ];
  }

  const logout = () => {
    openConfirm({
      title: "¿Cerrar sesión?",
      message: "Serás redirigido a la página de inicio de sesión.",
      confirmText: "Sí, cerrar sesión",
      variant: "warning",
      icon: "logout",
      onConfirm: () => {
        closeConfirm();
        localStorage.removeItem("token");
        window.location.href = "/login";
      },
    });
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        open &&
        sidebarRef.current &&
        !sidebarRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "auto";
    }
  }, [open]);

  return (
    <>
      <button className="sidebar-menu-toggle" onClick={() => setOpen(!open)}>
        <Menu size={24} />
      </button>

      {open && <div className="overlay" onClick={() => setOpen(false)} />}
      <aside ref={sidebarRef} className={`sidebar ${open ? "open" : ""}`}>
        <div className="sidebar-logo">
          <h2>Fundación</h2>
        </div>

        <nav className="sidebar-menu">
          {menuSections.map((section) => (
            <div key={section.section} className="menu-section">
              <div className="menu-section-title">
                {section.section}
              </div>

              {section.items.map((item) => {
                const Icon = item.icon;
                const active =
                  location.pathname === item.path;

                return (
                  <div
                    key={item.name}
                    className={`menu-item ${
                      active ? "active" : ""
                    }`}
                    onClick={() => {
                      navigate(item.path);
                      setOpen(false);
                    }}
                  >
                    <Icon size={20} />
                    <span>{item.name}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button
            className="sidebar-home"
            onClick={() => {
              navigate("/");
              setOpen(false);
            }}
          >
            Ir al Inicio
          </button>

          <button className="logout" onClick={logout}>
            <LogOut size={18} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* 🤖 Admin Chatbot - floating on all admin pages */}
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
    </>
  );
}

export default Sidebar;