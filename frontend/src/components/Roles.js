import React, { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import "./Users.css"; // Reutilizamos los estilos de Users para consistencia
import {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
} from "../services/roleService";
import {
  Plus,
  Search,
  Edit,
  Trash2,
  Shield,
  CheckCircle,
  AlertCircle
} from "lucide-react";

function Roles() {
  const [roles, setRoles] = useState([]);
  const [form, setForm] = useState({ name: "" });
  const [editingRole, setEditingRole] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [errors, setErrors] = useState({ name: "" });
  const [search, setSearch] = useState("");
  const [orderBy, setOrderBy] = useState("id_asc");
  const [groupByInitial, setGroupByInitial] = useState(false);
  const [toast, setToast] = useState(null);

  const token = localStorage.getItem("token");

  const showToastMessage = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadRoles = async () => {
    try {
      const data = await getRoles(token);
      setRoles(Array.isArray(data) ? data : data.results || []);
    } catch (error) {
      console.error(error);
      showToastMessage("Error al cargar los roles", "error");
    }
  };

  useEffect(() => {
    loadRoles();
  }, []);

  /* ---------------- VALIDACIONES EN TIEMPO REAL ---------------- */
  const validateField = (name, value) => {
    let error = "";
    if (name === "name") {
      if (!value.trim()) error = "Nombre del rol obligatorio";
    }
    setErrors((prev) => ({ ...prev, [name]: error }));
    return error === "";
  };

  const handleChange = (field, value) => {
    setForm({ ...form, [field]: value });
    validateField(field, value);
  };

  /* ---------------- FILTROS  ---------------- */
  const getProcessedRoles = () => {
    let filtered = Array.isArray(roles) ? [...roles] : [];

    // 🔍 BUSCADOR
    if (search) {
      filtered = filtered.filter((r) =>
        r.name.toLowerCase().includes(search.toLowerCase())
      );
    }

    // 🔢 ORDENAMIENTO
    if (orderBy === "id_asc") {
      filtered.sort((a, b) => a.id - b.id);
    } else if (orderBy === "id_desc") {
      filtered.sort((a, b) => b.id - a.id);
    } else if (orderBy === "name_asc") {
      filtered.sort((a, b) => a.name.localeCompare(b.name));
    } else if (orderBy === "name_desc") {
      filtered.sort((a, b) => b.name.localeCompare(a.name));
    }

    return filtered;
  };

  const groupedRoles = () => {
    const data = getProcessedRoles();

    if (!groupByInitial) return { Todos: data };

    const groups = {};

    data.forEach((r) => {
      const letter = r.name.charAt(0).toUpperCase();
      if (!groups[letter]) groups[letter] = [];
      groups[letter].push(r);
    });

    return groups;
  };

  /* ---------------- CREATE / UPDATE ---------------- */
  const handleSubmit = async () => {
    const validName = validateField("name", form.name);
    if (!validName) {
      showToastMessage("Corrige los errores del formulario", "error");
      return;
    }

    try {
      let response;
      if (editingRole) {
        response = await updateRole(editingRole.id, form, token);
      } else {
        response = await createRole(form, token);
      }

      if (response.error || response.detail) {
        console.error(response);
        showToastMessage("Error al guardar el rol", "error");
        return;
      }

      showToastMessage(
        `Rol ${editingRole ? "actualizado" : "creado"} correctamente`,
        "success"
      );
      closeModal();
      loadRoles();
    } catch (error) {
      console.error(error);
      showToastMessage("Error al procesar la solicitud", "error");
    }
  };

  /* ---------------- DELETE ---------------- */
  const handleDelete = async (id) => {
    if (!window.confirm("¿Eliminar rol?")) return;
    try {
      await deleteRole(id, token);
      showToastMessage("Rol eliminado correctamente", "success");
      loadRoles();
    } catch (error) {
      console.error(error);
      showToastMessage("Error al eliminar el rol", "error");
    }
  };

  /* ---------------- MODAL CONTROL ---------------- */
  const openCreate = () => {
    setEditingRole(null);
    setForm({ name: "" });
    setErrors({ name: "" });
    setModalOpen(true);
  };

  const openEdit = (role) => {
    setEditingRole(role);
    setForm({ name: role.name });
    setErrors({ name: "" });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingRole(null);
    setForm({ name: "" });
    setErrors({ name: "" });
  };

  return (
    <div className="layout">
      <Sidebar />

      <div className="users-container">
        {/* HEADER */}
        <div className="users-header">
          <div>
            <h1>Roles de Usuario</h1>
            <p className="subtitle">Configura los roles y niveles de acceso de la plataforma</p>
          </div>
          <button className="primary-btn" onClick={openCreate}>
            <Plus size={16} />
            Nuevo rol
          </button>
        </div>

        {/* TOOLBAR */}
        <div className="toolbar-container">
          <div className="filters-row">
            <div className="search-box-wrapper">
              <Search size={18} />
              <input
                placeholder="Buscar rol..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select value={orderBy} onChange={(e) => setOrderBy(e.target.value)}>
              <option value="id_asc">ID Ascendente</option>
              <option value="id_desc">ID Descendente</option>
              <option value="name_asc">Nombre A-Z</option>
              <option value="name_desc">Nombre Z-A</option>
            </select>

            <div 
              className={`checkbox-pill ${groupByInitial ? "active" : ""}`}
              onClick={() => setGroupByInitial(!groupByInitial)}
            >
              <input
                type="checkbox"
                checked={groupByInitial}
                readOnly
              />
              <span>Agrupar por inicial</span>
            </div>
          </div>

          <span className="results-indicator">
            {getProcessedRoles().length} resultados
          </span>
        </div>

        {/* TABLA */}
        <div className="users-table-container">
          <table className="users-table">
            <thead>
              <tr>
                <th style={{ width: "80px" }}>ID</th>
                <th>Nombre del Rol</th>
                <th style={{ width: "240px" }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(groupedRoles()).map(([group, rolesList]) => (
                <React.Fragment key={group}>
                  {groupByInitial && (
                    <tr className="group-header">
                      <td colSpan="3">{group}</td>
                    </tr>
                  )}

                  {Array.isArray(rolesList) &&
                  rolesList.map((r) => (
                    <tr key={r.id}>
                      <td><strong>#{r.id}</strong></td>
                      <td>
                        <div className="user-profile-col">
                          <div className="user-avatar" style={{ background: "linear-gradient(135deg, #7e22ce, #a855f7)" }}>
                            <Shield size={16} />
                          </div>
                          <span className="user-name">{r.name}</span>
                        </div>
                      </td>
                      <td>
                        <div className="table-actions">
                          <button
                            className="small-btn edit-small"
                            onClick={() => openEdit(r)}
                          >
                            <Edit size={14} />
                            Editar
                          </button>

                          <button
                            className="small-btn delete-small"
                            onClick={() => handleDelete(r.id)}
                          >
                            <Trash2 size={14} />
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>

          {roles.length === 0 && (
            <div className="empty-state">
              <h3>No hay roles registrados</h3>
              <p>Comienza creando uno nuevo en el botón superior</p>
            </div>
          )}
        </div>
      </div>

      {/* MODAL */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal">
            <h3>
              <Shield size={20} style={{ marginRight: 6, color: "var(--primary)" }} />
              {editingRole ? "Editar rol" : "Crear rol"}
            </h3>
            
            <div className="form-group" style={{ marginTop: "16px" }}>
              <label>Nombre del Rol</label>
              <input
                placeholder="Ej. Coordinador, Administrador..."
                value={form.name}
                onChange={(e) => handleChange("name", e.target.value)}
              />
              {errors.name && <p className="form-error">{errors.name}</p>}
            </div>

            <div className="modal-actions" style={{ marginTop: "24px" }}>
              <button className="cancel-btn" onClick={closeModal}>
                Cancelar
              </button>
              <button className="primary-btn" onClick={handleSubmit}>
                {editingRole ? "Actualizar" : "Crear"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.type === "success" ? <CheckCircle size={18} style={{ color: "var(--success)" }} /> : <AlertCircle size={18} style={{ color: "var(--secondary)" }} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default Roles;