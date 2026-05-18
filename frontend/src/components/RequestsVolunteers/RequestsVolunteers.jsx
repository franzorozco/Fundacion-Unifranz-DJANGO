import { useEffect, useState } from "react";

import Sidebar from "../Sidebar";

import "./RequestsVolunteers.css";

import {
  getVolunteerApplications,
  approveVolunteerApplication,
  rejectVolunteerApplication,
  reviewVolunteerApplication
} from "../../services/volunteerService";

import {
  CheckCircle,
  XCircle,
  Clock,
  Eye,
  User,
  FileText
} from "lucide-react";

function RequestsVolunteers() {

  const [applications, setApplications] = useState([]);

  const [search, setSearch] = useState("");

// =====================================================
// STATUS
// =====================================================

const statusLabels = {
  pending: "Pendiente",
  under_review: "En revisión",
  approved: "Aprobado",
  rejected: "Rechazado"
};

const statusClass = {
  pending: "status-pending",
  under_review: "status-review",
  approved: "status-approved",
  rejected: "status-rejected"
};

const statusIcons = {
  pending: <Clock size={16} />,
  under_review: <Eye size={16} />,
  approved: <CheckCircle size={16} />,
  rejected: <XCircle size={16} />
};

  // =====================================================
  // LOAD
  // =====================================================

  const loadData = async () => {
    try {
      const res =
        await getVolunteerApplications();
      setApplications(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // =====================================================
  // ACTIONS
  // =====================================================

  const handleApprove = async (id) => {
    try {
      await approveVolunteerApplication(id);
      loadData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleReject = async (id) => {
    const reason = prompt(
      "Motivo del rechazo"
    );
    try {

      await rejectVolunteerApplication(
        id,
        reason
      );
      loadData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleReview = async (id) => {
    try {
      await reviewVolunteerApplication(id);
      loadData();
    } catch (err) {
      console.error(err);
    }
  };

  // =====================================================
  // FILTER
  // =====================================================

  const filtered = applications.filter((a) => {

    const fullText = `
      ${a.nombre}
      ${a.apellido}
      ${a.username}
      ${a.user_email}
      ${a.ci}
    `.toLowerCase();

    return fullText.includes(
      search.toLowerCase()
    );
  });

  return (
    <div className="layout">
      <Sidebar />
      <div className="users-container">

        {/* ======================================== */}
        {/* HEADER */}
        {/* ======================================== */}

        <div className="users-header">
          <div>
            <h1>
              Solicitudes de voluntariado
            </h1>

            <p className="subtitle">
              Administración de postulaciones
            </p>
          </div>
        </div>

        {/* ======================================== */}
        {/* FILTER */}
        {/* ======================================== */}

        <div className="filters">

          <input
            placeholder="
            Buscar por nombre, email o CI...
            "
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
          />

        </div>

        {/* ======================================== */}
        {/* TABLE */}
        {/* ======================================== */}

        <div className="users-table-container">
          <table className="users-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Usuario</th>
                <th>CI</th>
                <th>Ciudad</th>
                <th>Disponibilidad</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>

            <tbody>
              {filtered.map((a) => (
                <tr key={a.id}>
                  <td>
                    {a.id}
                  </td>

                  <td>
                    <div className="user-cell">
                      <div className="user-avatar">
                        <User size={16} />
                      </div>
                      <div>
                        <strong>
                          {a.nombre} {a.apellido}
                        </strong>
                        <span>
                          {a.user_email}
                        </span>
                      </div>
                    </div>
                  </td>

                  <td>
                    {a.ci}
                  </td>

                  <td>
                    {a.ciudad}
                  </td>

                  <td>
                    {a.disponibilidad}
                  </td>

                  <td>

                    <span
                      className={`
                        status-badge
                        ${statusClass[a.status]}
                      `}
                    >

                      {statusIcons[a.status]}

                      <span
                        style={{
                          marginLeft: 6
                        }}
                      >
                        {
                          statusLabels[a.status]
                        }
                      </span>
                    </span>
                  </td>
                  <td>

                    <div className="table-actions">

                        {/* APPROVE */}

                        {
                        a.status !== "approved" && (
                            <button
                            className="approve-btn"
                            onClick={() =>
                                handleApprove(a.id)
                            }
                            >
                            <CheckCircle size={16} />
                            </button>
                        )
                        }

                        {/* REJECT */}

                        {
                        a.status !== "rejected" && (
                            <button
                            className="reject-btn"
                            onClick={() =>
                                handleReject(a.id)
                            }
                            >
                            <XCircle size={16} />
                            </button>
                        )
                        }

                        {/* REVIEW */}

                        {
                        a.status === "pending" && (
                            <button
                            className="review-btn"
                            onClick={() =>
                                handleReview(a.id)
                            }
                            >
                            <Eye size={16} />
                            </button>
                        )
                        }

                      {/* DOCUMENT */}

                      {
                        a.carnet_identidad && (
                          <a
                            href={a.carnet_identidad}
                            target="_blank"
                            rel="noreferrer"
                            className="document-btn"
                          >
                            <FileText size={16} />
                          </a>
                        )
                      }
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ======================================== */}
        {/* EMPTY */}
        {/* ======================================== */}

        {
          applications.length === 0 && (
            <div className="empty-state">
              <h3>
                No hay solicitudes
              </h3>
            </div>
          )
        }
      </div>
    </div>
  );
}

export default RequestsVolunteers;