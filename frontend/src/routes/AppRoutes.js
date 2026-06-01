import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { useState, useEffect } from "react";
import { AnimatePresence } from "framer-motion";

import Login from "../components/Login";
import Register from "../components/Register";
import Dashboard from "../components/Dashboard";
import SocialLoginSuccess from "../pages/SocialLoginSuccess";
import Home from "../pages/Home";
import PageTransition from "../components/PageTransition";
import Users from "../components/Users";
import Roles from "../components/Roles";
import Skills from "../components/Skills";
import Profile from "../pages/Profile/Profile";
import MyActivity from "../pages/Profile/MyActivity";
import Volunteers from "../pages/volunteers/Volunteers";
import RequestHelp from "../pages/help_requests/RequestHelp";
import HelpRequestsVerification from "../pages/coordinator/HelpRequestsVerification";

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

        <Route path="/users" element={<Users />} />
        <Route path="/roles" element={<Roles />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/skills" element={<Skills />} />
        <Route path="/volunteers" element={<Volunteers />} />
        <Route path="/request-help" element={<RequestHelp />} />
        <Route path="/explore-campaigns" element={<ExploreCampaigns />} />
        <Route path="/explore-tasks" element={<ExploreTasks />} />
        <Route path="/campaigns" element={<CampaignPage />} />
        <Route path="/campaigns/:id/participate" element={<CampaignParticipation />} />
        <Route path="/campaigns/:id/donate" element={<DonateCampaign />} />
        <Route path="/Donation-Incoming" element={< IncomigDonations/>}/>
        <Route path="/volunteer-requests" element={<RequestsVolunteers />} />
        <Route path="/volunteer-interviews" element={<VolunteerInterviews />} />
        <Route path="/Tasks" element={<Tasks />} />
        <Route path="/my-active-tasks" element={<MyActiveTasks />} />
        <Route path="/attend/:token" element={<AttendancePage />} />
        <Route path="/complete/:token" element={<CompletionPage />} />
        <Route path="/supervisor/verifications" element={<Navigate to="/profile?tab=verifications" />} />
        <Route path="/coordinator/help-requests" element={<HelpRequestsVerification />} />
        <Route path="/coordinator" element={<CoordinatorDashboard />} />
        <Route
          path="/solicitudes"
          element={
            token ? (
              <PageTransition>
                <SolicitudesPage />
              </PageTransition>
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

  useEffect(() => {
    const checkToken = () => {
      setToken(localStorage.getItem("token"));
    };

    window.addEventListener("storage", checkToken);
    checkToken();

    return () => window.removeEventListener("storage", checkToken);
  }, []);

  return (
    <BrowserRouter>
      <AnimatedRoutes token={token} />
      {token && <AgentChatWidget />}
    </BrowserRouter>
  );
}

export default AppRoutes;