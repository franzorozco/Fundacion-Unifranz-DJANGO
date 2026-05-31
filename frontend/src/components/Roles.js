import React, { useEffect, useState } from "react";
import ConfirmModal from "./ConfirmModal/ConfirmModal";
import Sidebar from "./Sidebar";
import "./Users.css"; // Reutilizamos los estilos de Users para consistencia
import "./Roles.css"; // Estilos avanzados para permisos y modal extendido
import {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
  getPermissions,
} from "../services/roleService";
import {
  Plus,
  Search,
  Edit,
  Trash2,
  Shield,
  CheckCircle,
  AlertCircle,
  Lock,
  Check,
  X
} from "lucide-react";

function Roles() {
  const [roles, setRoles] = useState([]);
  const [allPermissions, setAllPermissions] = useState([]);
  const [selectedPermissions, setSelectedPermissions] = useState([]);
  const [permissionSearch, setPermissionSearch] = useState("");
  const [form, setForm] = useState({ name: "" });
  const [editingRole, setEditingRole] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [errors, setErrors] = useState({ name: "" });
  const [search, setSearch] = useState("");
  const [orderBy, setOrderBy] = useState("id_asc");
  const [groupByInitial, setGroupByInitial] = useState(false);
  const [toast, setToast] = useState(null);
  const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "" });

  const token = localStorage.getItem("token");

  const showToastMessage = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));

  const loadRoles = async () => {
    try {
      const data = await getRoles(token);
      setRoles(Array.isArray(data) ? data : data.results || []);
    } catch (error) {
      console.error(error);
      showToastMessage("Error al cargar los roles", "error");
    }
  };

  const loadPermissions = async () => {
    try {
      const data = await getPermissions(token);
      setAllPermissions(Array.isArray(data) ? data : data.results || []);
    } catch (error) {
      console.error("Error al cargar permisos:", error);
    }
  };

  useEffect(() => {
    loadRoles();
    loadPermissions();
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
      const payload = {
        name: form.name,
        permissions: selectedPermissions,
      };

      if (editingRole) {
        response = await updateRole(editingRole.id, payload, token);
      } else {
        response = await createRole(payload, token);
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
  const handleDelete = (id) => {
    openConfirm({
      title: "¿Eliminar rol?",
      message: "Esta acción eliminará el rol del sistema. Los usuarios con este rol perderán sus permisos asociados.",
      confirmText: "Sí, eliminar",
      variant: "danger",
      icon: "trash",
      onConfirm: async () => {
        closeConfirm();
        try {
          await deleteRole(id, token);
          showToastMessage("Rol eliminado correctamente", "success");
          loadRoles();
        } catch (error) {
          console.error(error);
          showToastMessage("Error al eliminar el rol", "error");
        }
      },
    });
  };

  /* ---------------- PERMISSIONS SELECTION HELPERS ---------------- */
  const handleTogglePermission = (permId) => {
    setSelectedPermissions((prev) =>
      prev.includes(permId)
        ? prev.filter((id) => id !== permId)
        : [...prev, permId]
    );
  };

  const handleSelectAll = () => {
    const filteredPermIds = getFilteredPermissions().map((p) => p.id);
    setSelectedPermissions((prev) => {
      const merged = new Set([...prev, ...filteredPermIds]);
      return Array.from(merged);
    });
  };

  const handleDeselectAll = () => {
    const filteredPermIds = getFilteredPermissions().map((p) => p.id);
    setSelectedPermissions((prev) => prev.filter((id) => !filteredPermIds.includes(id)));
  };

  const getFilteredPermissions = () => {
    if (!permissionSearch) return allPermissions;
    return allPermissions.filter(
      (p) =>
        p.name.toLowerCase().includes(permissionSearch.toLowerCase()) ||
        p.codename.toLowerCase().includes(permissionSearch.toLowerCase())
    );
  };

  /* ---------------- MODAL CONTROL ---------------- */
  const openCreate = () => {
    setEditingRole(null);
    setForm({ name: "" });
    setSelectedPermissions([]);
    setPermissionSearch("");
    setErrors({ name: "" });
    setModalOpen(true);
  };

  const openEdit = (role) => {
    setEditingRole(role);
    setForm({ name: role.name });
    setSelectedPermissions(role.permissions || []);
    setPermissionSearch("");
    setErrors({ name: "" });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingRole(null);
    setForm({ name: "" });
    setSelectedPermissions([]);
    setPermissionSearch("");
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
                <th>Permisos Asignados</th>
                <th style={{ width: "240px" }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(groupedRoles()).map(([group, rolesList]) => (
                <React.Fragment key={group}>
                  {groupByInitial && (
                    <tr className="group-header">
                      <td colSpan="4">{group}</td>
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
                        <div className="permissions-badges-list">
                          {r.permissions && r.permissions.length > 0 ? (
                            r.permissions.map((permId) => {
                              const perm = allPermissions.find((p) => p.id === permId);
                              return perm ? (
                                <span key={permId} className="permission-badge" title={perm.name}>
                                  {perm.codename}
                                </span>
                              ) : null;
                            })
                          ) : (
                            <span className="no-permissions-badge">Ningún permiso asignado</span>
                          )}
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
          <div className="modal role-modal">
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

            {/* SELECCIÓN DE PERMISOS */}
            <div className="permissions-selector-wrapper">
              <div className="permissions-selector-header">
                <h4>Asignar Permisos</h4>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button type="button" className="small-btn" onClick={handleSelectAll} style={{ padding: "4px 8px", fontSize: "0.75rem" }}>
                    Marcar todos
                  </button>
                  <button type="button" className="small-btn" onClick={handleDeselectAll} style={{ padding: "4px 8px", fontSize: "0.75rem" }}>
                    Desmarcar todos
                  </button>
                </div>
              </div>

              <div style={{ marginBottom: "12px" }}>
                <input
                  type="text"
                  className="permissions-search"
                  placeholder="Filtrar permisos..."
                  value={permissionSearch}
                  onChange={(e) => setPermissionSearch(e.target.value)}
                  style={{ width: "100%" }}
                />
              </div>

              <div className="permissions-grid">
                {getFilteredPermissions().map((perm) => {
                  const isSelected = selectedPermissions.includes(perm.id);
                  return (
                    <div
                      key={perm.id}
                      className={`permission-checkbox-card ${isSelected ? "selected" : ""}`}
                      onClick={() => handleTogglePermission(perm.id)}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}} // Manejado por el click en el card
                      />
                      <div className="permission-text">
                        <span className="permission-codename">{perm.codename}</span>
                        <span className="permission-name">{perm.name}</span>
                      </div>
                    </div>
                  );
                })}
                {getFilteredPermissions().length === 0 && (
                  <div style={{ gridColumn: "span 2", textAlign: "center", padding: "16px", color: "var(--text-light)" }}>
                    No se encontraron permisos que coincidan con la búsqueda
                  </div>
                )}
              </div>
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

export default Roles;