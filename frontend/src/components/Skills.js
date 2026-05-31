import React, { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import ConfirmModal from "./ConfirmModal/ConfirmModal";
import "./Users.css";

import {
  getSkills,
  createSkill,
  updateSkill,
  deleteSkill,
} from "../services/skillService";
import {
  Plus,
  Search,
  Edit,
  Trash2,
  CheckCircle,
  AlertCircle,
  Award,
  FileText
} from "lucide-react";

function Skills() {
  const [skills, setSkills] = useState([]);
  const [form, setForm] = useState({ name: "", description: "" });
  const [editingSkill, setEditingSkill] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [errors, setErrors] = useState({ name: "" });
  const [search, setSearch] = useState("");
  const [orderBy, setOrderBy] = useState("id_asc");
  const [groupByInitial, setGroupByInitial] = useState(false);
  const [toast, setToast] = useState(null);
  const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "", confirmText: "", variant: "danger", icon: undefined });

  const token = localStorage.getItem("token");

  const showToastMessage = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const openConfirm = ({ title, message, confirmText, variant, icon, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, icon, onConfirm });
  };
  const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));

  const loadSkills = async () => {
    try {
      const data = await getSkills(token);
      if (!Array.isArray(data)) {
        console.error("ERROR: no es array", data);
        setSkills([]);
        return;
      }
      setSkills(data);
    } catch (error) {
      console.error(error);
      showToastMessage("Error al cargar habilidades", "error");
    }
  };

  useEffect(() => {
    loadSkills();
  }, []);

  /* VALIDACIÓN */
  const validateField = (name, value) => {
    let error = "";
    if (name === "name") {
      if (!value.trim()) error = "Nombre obligatorio";
    }
    setErrors((prev) => ({ ...prev, [name]: error }));
    return error === "";
  };

  const handleChange = (field, value) => {
    setForm({ ...form, [field]: value });
    validateField(field, value);
  };

  /* FILTROS */
  const getProcessedSkills = () => {
    let filtered = [...skills];

    if (search) {
      filtered = filtered.filter((s) =>
        s.name.toLowerCase().includes(search.toLowerCase())
      );
    }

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

  const groupedSkills = () => {
    const data = getProcessedSkills();

    if (!groupByInitial) return { Todos: data };

    const groups = {};
    data.forEach((s) => {
      const letter = s.name.charAt(0).toUpperCase();
      if (!groups[letter]) groups[letter] = [];
      groups[letter].push(s);
    });

    return groups;
  };

  /* CREATE / UPDATE */
  const handleSubmit = async () => {
    const valid = validateField("name", form.name);
    if (!valid) {
      showToastMessage("Corrige los errores del formulario", "error");
      return;
    }

    try {
      let response;
      if (editingSkill) {
        response = await updateSkill(editingSkill.id, form, token);
      } else {
        response = await createSkill(form, token);
      }

      if (response.error || response.detail) {
        showToastMessage("Error al guardar la habilidad", "error");
        return;
      }

      showToastMessage(
        `Habilidad ${editingSkill ? "actualizada" : "creada"} correctamente`,
        "success"
      );
      closeModal();
      loadSkills();
    } catch (error) {
      console.error(error);
      showToastMessage("Error al procesar la solicitud", "error");
    }
  };

  /* DELETE */
  const handleDelete = (id) => {
    openConfirm({
      title: "¿Eliminar habilidad?",
      message: "Esta habilidad será eliminada del sistema y desvinculada de todos los voluntarios que la tengan asignada.",
      confirmText: "Sí, eliminar",
      variant: "danger",
      icon: "trash",
      onConfirm: async () => {
        closeConfirm();
        try {
          await deleteSkill(id, token);
          showToastMessage("Habilidad eliminada correctamente", "success");
          loadSkills();
        } catch (error) {
          console.error(error);
          showToastMessage("Error al eliminar la habilidad", "error");
        }
      },
    });
  };

  /* MODAL */
  const openCreate = () => {
    setEditingSkill(null);
    setForm({ name: "", description: "" });
    setModalOpen(true);
  };

  const openEdit = (skill) => {
    setEditingSkill(skill);
    setForm({ name: skill.name, description: skill.description || "" });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingSkill(null);
    setForm({ name: "", description: "" });
  };

  return (
    <div className="layout">
      <Sidebar />

      <div className="users-container">
        {/* HEADER */}
        <div className="users-header">
          <div>
            <h1>Habilidades</h1>
            <p className="subtitle">Gestiona las habilidades técnicas e interpersonales para los voluntarios</p>
          </div>
          <button className="primary-btn" onClick={openCreate}>
            <Plus size={16} />
            Nueva habilidad
          </button>
        </div>

        {/* TOOLBAR */}
        <div className="toolbar-container">
          <div className="filters-row">
            <div className="search-box-wrapper">
              <Search size={18} />
              <input
                placeholder="Buscar habilidad..."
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
            {getProcessedSkills().length} resultados
          </span>
        </div>

        {/* TABLA */}
        <div className="users-table-container">
          <table className="users-table">
            <thead>
              <tr>
                <th style={{ width: "80px" }}>ID</th>
                <th>Nombre</th>
                <th>Descripción</th>
                <th style={{ width: "240px" }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(groupedSkills()).map(([group, list]) => (
                <React.Fragment key={group}>
                  {groupByInitial && (
                    <tr className="group-header">
                      <td colSpan="4">{group}</td>
                    </tr>
                  )}

                  {list.map((s) => (
                    <tr key={s.id}>
                      <td><strong>#{s.id}</strong></td>
                      <td>
                        <div className="user-profile-col">
                          <div className="user-avatar" style={{ background: "linear-gradient(135deg, #0d9488, #14b8a6)" }}>
                            <Award size={16} />
                          </div>
                          <span className="user-name">{s.name}</span>
                        </div>
                      </td>
                      <td>{s.description || <span style={{ opacity: 0.4, fontStyle: "italic" }}>Sin descripción</span>}</td>
                      <td>
                        <div className="table-actions">
                          <button
                            className="small-btn edit-small"
                            onClick={() => openEdit(s)}
                          >
                            <Edit size={14} />
                            Editar
                          </button>

                          <button
                            className="small-btn delete-small"
                            onClick={() => handleDelete(s.id)}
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

          {skills.length === 0 && (
            <div className="empty-state">
              <h3>No hay habilidades registradas</h3>
              <p>Comienza creando una nueva en el botón superior</p>
            </div>
          )}
        </div>
      </div>

      {/* MODAL */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal">
            <h3>
              <Award size={20} style={{ marginRight: 6, color: "var(--primary)" }} />
              {editingSkill ? "Editar habilidad" : "Crear habilidad"}
            </h3>

            <div className="form-group" style={{ marginTop: "16px" }}>
              <label>Nombre de la Habilidad</label>
              <input
                placeholder="Ej. Primeros Auxilios, Soporte TI..."
                value={form.name}
                onChange={(e) => handleChange("name", e.target.value)}
              />
              {errors.name && <p className="form-error">{errors.name}</p>}
            </div>

            <div className="form-group">
              <label>Descripción</label>
              <textarea
                placeholder="Detalla en qué consiste esta habilidad..."
                value={form.description}
                onChange={(e) => handleChange("description", e.target.value)}
              />
            </div>

            <div className="modal-actions" style={{ marginTop: "24px" }}>
              <button className="cancel-btn" onClick={closeModal}>
                Cancelar
              </button>
              <button className="primary-btn" onClick={handleSubmit}>
                {editingSkill ? "Actualizar" : "Crear"}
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

export default Skills;