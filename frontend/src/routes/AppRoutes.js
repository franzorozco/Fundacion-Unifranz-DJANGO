import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { useState, useEffect } from "react";
import { AnimatePresence } from "framer-motion";
import { API_URL } from "../services/api";

import Login from "../components/Login";
import Register from "../components/Register";
import Dashboard from "../components/Dashboard";
import SocialLoginSuccess from "../pages/SocialLoginSuccess";
import Home from "../pages/Home";
import PageTransition from "../components/PageTransition";
import Users from "../components/Users";
import Roles from "../components/Roles";
import Skills from "../components/Skills";
import Colaboradores from "../components/Colaboradores/Colaboradores";
import InventarioDonaciones from "../components/InventarioDonaciones/InventarioDonaciones";
import RecursosCampanas from "../components/RecursosCampanas/RecursosCampanas";
import Profile from "../pages/Profile/Profile";
import MyActivity from "../pages/Profile/MyActivity";
import Volunteers from "../pages/volunteers/Volunteers";
import RequestHelp from "../pages/help_requests/RequestHelp";
import HelpRequestsVerification from "../pages/coordinator/HelpRequestsVerification";
import NotificationsPage from "../pages/Notifications/NotificationsPage";

import CampaignPage from "../components/campañas/CampaignPage";
import ExploreCampaigns from "../pages/campaigns/ExploreCampaigns";
import CampaignParticipation from "../pages/campaigns/CampaignParticipation";
import DonateCampaign from "../pages/campaigns/DonateCampaign";
import IncomigDonations from "../components/Donations/incomingDonations";
import SolicitudesPage from "../components/SolicitudesPostulantes/SolicitudesPage";
import RequestsVolunteers from "../components/RequestsVolunteers/RequestsVolunteers";
import VolunteerInterviews from "../components/RequestsVolunteers/VolunteerInterviews";
import Tasks from "../components/Tasks/TasksPage";
import ExploreTasks from "../pages/tasks/ExploreTasks";
import MyActiveTasks from "../pages/tasks/MyActiveTasks";
import AttendancePage from "../pages/attendance/AttendancePage";
import CompletionPage from "../pages/attendance/CompletionPage";
import CoordinatorDashboard from "../pages/coordinator/CoordinatorDashboard";
import AgentChatWidget from "../components/agents/AgentChatWidget";
import KnowledgeManagement from "../components/agents/KnowledgeManagement";
import AgentOpsDashboard from "../components/agents/AgentOpsDashboard";

function AnimatedRoutes({ token }) {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        
        <Route
          path="/"
          element={
            <PageTransition>
              <Home />
            </PageTransition>
          }
        />

        <Route
          path="/users"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_users") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <Users />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/colaboradores"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_collaborators") || perms.includes("manage_users") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <Colaboradores />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/roles"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_roles") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <Roles />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/inventario-donaciones"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_donations") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <InventarioDonaciones />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/recursos-campanas"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_donations") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <RecursosCampanas />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/profile"
          element={
            token ? (
              <PageTransition>
                <Profile />
              </PageTransition>
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/skills"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_skills") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <Skills />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/volunteers"
          element={
            <PageTransition>
              <Volunteers />
            </PageTransition>
          }
        />
        <Route
          path="/request-help"
          element={
            token ? (
              <PageTransition>
                <RequestHelp />
              </PageTransition>
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/explore-campaigns"
          element={
            <PageTransition>
              <ExploreCampaigns />
            </PageTransition>
          }
        />
        <Route
          path="/explore-tasks"
          element={
            <PageTransition>
              <ExploreTasks />
            </PageTransition>
          }
        />
        <Route
          path="/campaigns"
          element={
            token ? (
              <PageTransition>
                <CampaignPage />
              </PageTransition>
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/campaigns/:id/participate"
          element={
            <PageTransition>
              <CampaignParticipation />
            </PageTransition>
          }
        />
        <Route
          path="/campaigns/:id/donate"
          element={
            <PageTransition>
              <DonateCampaign />
            </PageTransition>
          }
        />
        <Route
          path="/Donation-Incoming"
          element={
            token ? (
              <PageTransition>
                <IncomigDonations />
              </PageTransition>
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/volunteer-requests"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_collaborators") || perms.includes("manage_users") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <RequestsVolunteers />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/volunteer-interviews"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_collaborators") || perms.includes("manage_users") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <VolunteerInterviews />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/Tasks"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_tasks") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <Tasks />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/my-active-tasks"
          element={
            token ? (
              <PageTransition>
                <MyActiveTasks />
              </PageTransition>
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route path="/attend/:token" element={<AttendancePage />} />
        <Route path="/complete/:token" element={<CompletionPage />} />
        <Route path="/supervisor/verifications" element={<Navigate to="/profile?tab=verifications" />} />
        <Route
          path="/coordinator/help-requests"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("verify_help_request") || perms.includes("manage_help_requests") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <HelpRequestsVerification />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/coordinator"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_activities") || perms.includes("manage_tasks") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <CoordinatorDashboard />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/knowledge"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <KnowledgeManagement />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/agent-ops"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("view_admin_dashboard") || perms.includes("use_ai_agent")) {
                    return (
                      <PageTransition>
                        <AgentOpsDashboard />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
        <Route
          path="/solicitudes"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("manage_collaborators") || perms.includes("manage_users") || perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <SolicitudesPage />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />

        <Route
          path="/login"
          element={
            !token ? (
              <PageTransition>
                <Login />
              </PageTransition>
            ) : (
              <Navigate to="/dashboard" />
            )
          }
        />

        <Route
          path="/register"
          element={
            !token ? (
              <PageTransition>
                <Register />
              </PageTransition>
            ) : (
              <Navigate to="/dashboard" />
            )
          }
        />

        <Route
          path="/social-success"
          element={
            <PageTransition>
              <SocialLoginSuccess />
            </PageTransition>
          }
        />

        <Route
          path="/my-activity"
          element={
            token ? (
              <PageTransition>
                <MyActivity />
              </PageTransition>
            ) : (
              <Navigate to="/login" />
            )
          }
        />

        <Route
          path="/notifications"
          element={
            token ? (
              <PageTransition>
                <NotificationsPage />
              </PageTransition>
            ) : (
              <Navigate to="/login" />
            )
          }
        />

        <Route
          path="/dashboard"
          element={
            token ? (
              (() => {
                try {
                  const perms = JSON.parse(localStorage.getItem("userPermissions") || "[]");
                  if (perms.includes("view_admin_dashboard")) {
                    return (
                      <PageTransition>
                        <Dashboard />
                      </PageTransition>
                    );
                  }
                } catch (e) {}
                return <Navigate to="/profile" />;
              })()
            ) : (
              <Navigate to="/login" />
            )
          }
        />
      </Routes>
    </AnimatePresence>
  );
}

function AppRoutes() {
  const [token, setToken] = useState(localStorage.getItem("token"));
  const [permissions, setPermissions] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("userPermissions") || "[]");
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const fetchMe = async () => {
      const storedToken = localStorage.getItem("token");
      if (!storedToken) {
        setPermissions([]);
        return;
      }
      try {
        const res = await fetch(`${API_URL}/api/users/me/`, {
          headers: { Authorization: `Bearer ${storedToken}` }
        });
        if (res.ok) {
          const data = await res.json();
          const perms = data.permissions || [];
          localStorage.setItem("userPermissions", JSON.stringify(perms));
          setPermissions(perms);
          window.dispatchEvent(new Event("storage"));
        } else if (res.status === 401) {
          localStorage.removeItem("token");
          localStorage.removeItem("userPermissions");
          setToken(null);
          setPermissions([]);
          window.dispatchEvent(new Event("storage"));
        }
      } catch (err) {
        console.error("Error fetching permissions on mount:", err);
      }
    };

    const checkToken = () => {
      setToken(localStorage.getItem("token"));
      try {
        setPermissions(JSON.parse(localStorage.getItem("userPermissions") || "[]"));
      } catch {
        setPermissions([]);
      }
    };

    window.addEventListener("storage", checkToken);
    checkToken();
    fetchMe();

    return () => window.removeEventListener("storage", checkToken);
  }, [token]);

  return (
    <BrowserRouter>
      <AnimatedRoutes token={token} />
      {token && (permissions.includes("use_ai_agent") || permissions.includes("view_admin_dashboard")) && <AgentChatWidget />}
    </BrowserRouter>
  );
}

export default AppRoutes;