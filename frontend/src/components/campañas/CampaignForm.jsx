import React, { useState, useEffect } from "react";
import { createCampaign, updateCampaign } from "../../services/campaignService";
import { Image as ImageIcon, MapPin, Target, Calendar, Settings, FileText, CheckCircle2, Sparkles } from "lucide-react";
import toast from "react-hot-toast";
import { getUsers } from "../../services/authService";
import CopilotModal from "../agents/CopilotModal";

export default function CampaignForm({ initialData, onSuccess }) {

const [form, setForm] = useState({
  title: "",
  description: "",
  start_date: "",
  end_date: "",
  status: "draft",
  goal_description: "",
  goal_amount: "",
  city: "",
  country: "Bolivia",
  category: "",
  tags: "",
  is_public: true,
  priority: 1,
  manager: "",
});

const [isCopilotOpen, setIsCopilotOpen] = useState(false);

const handleCopilotGenerate = (data) => {
  setForm(prev => ({
    ...prev,
    title: data.title || prev.title,
    description: data.description || prev.description,
    category: data.category || prev.category,
    goal_amount: data.goal_amount || prev.goal_amount,
    tags: data.tags || prev.tags,
  }));
  toast.success("¡Contenido generado por Copilot!");
};

  // 👇 ESTE ES CLAVE
  useEffect(() => {
    if (initialData) {
      setForm({
        ...initialData,
        start_date: initialData.start_date ? initialData.start_date.split('T')[0] : "",
        end_date: initialData.end_date ? initialData.end_date.split('T')[0] : "",
        manager: initialData.manager || "",
        image: null // no precargues archivo
      });
      if (initialData.image) {
        setImagePreview(initialData.image);
      }
    }
  }, [initialData]);
  const isEditing = Boolean(initialData?.id);
  const [errors, setErrors] = useState({});
  const [coordinators, setCoordinators] = useState([]);

  useEffect(() => {
    const fetchCoordinators = async () => {
      try {
        const token = localStorage.getItem("token");
        const allUsers = await getUsers(token);
        const coords = allUsers.filter(u => 
          u.permissions?.includes("manage_activities") || 
          u.is_superuser ||
          u.role?.name === "Admin" ||
          u.role?.name === "Administrador" ||
          u.role?.name === "Coordinador"
        );
        setCoordinators(coords);
      } catch (err) {
        console.error("Error al cargar coordinadores:", err);
      }
    };
    fetchCoordinators();
  }, []);

  /* =========================
     VALIDACIONES
  ========================= */
  const validate = (name, value) => {
    let error = "";

    if (name === "title" && (!value || value.length < 3)) {
      error = "El título debe tener al menos 3 caracteres";
    }

    if (name === "description" && (!value || value.length < 10)) {
      error = "La descripción debe ser más detallada";
    }

    if (name === "goal_amount" && value !== "" && value !== null) {
      if (isNaN(value)) error = "Solo números";
      else if (Number(value) <= 0) error = "Debe ser mayor a 0";
    }

    if (name === "start_date") {
      if (!value) {
        error = "La fecha de inicio es requerida";
      } else if (form.end_date && value > form.end_date) {
        error = "La fecha inicio no puede ser mayor al fin";
      }
    }

    if (name === "end_date" && value) {
      if (form.start_date && value < form.start_date) {
        error = "La fecha fin no puede ser menor al inicio";
      }
    }

    return error;
  };

  /* =========================
     HANDLE CHANGE
  ========================= */
  const handleChange = (e) => {
    const { name, value, files } = e.target;

    let newValue = value;

    if (name === "image") {
      const file = files[0];

      setForm({ ...form, image: file });
      generatePreview(file); // 👈 FIX

      return;
    }

    // evitar letras en números
    if (name === "goal_amount") {
      newValue = value.replace(/[^0-9]/g, "");
    }

    const error = validate(name, newValue);

    setErrors({ ...errors, [name]: error });
    setForm({ ...form, [name]: newValue });
  };

  /* =========================
     SUBMIT
  ========================= */
  const handleSubmit = async (e) => {
    e.preventDefault();

    let newErrors = {};
    Object.keys(form).forEach((key) => {
      const err = validate(key, form[key]);
      if (err) newErrors[key] = err;
    });

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      toast.error("Por favor, revisa los campos en rojo.");
      
      // Hacer scroll automático al primer error
      setTimeout(() => {
        const firstError = document.querySelector(".input-error-modern");
        if (firstError) {
          firstError.scrollIntoView({ behavior: "smooth", block: "center" });
          firstError.focus();
        }
      }, 100);

      return;
    }


    const formData = new FormData();
    Object.keys(form).forEach((key) => {
      const val = form[key];
      // DRF rejects string URLs for ImageFields. Only append if it's a File object.
      if (key === "image" && typeof val === "string") {
        return;
      }
      
      if (val !== null && val !== undefined && val !== "") {
        // Asegurar que si es un archivo se envíe explícitamente con su nombre
        if (key === "image" && typeof val === "object" && val.name) {
          let fileName = val.name;
          if (fileName.length > 50) {
            const ext = fileName.includes('.') ? fileName.split('.').pop() : 'jpg';
            fileName = `img_${Date.now()}.${ext}`;
          }
          formData.append(key, val, fileName);
        } else {
          formData.append(key, val);
        }
      } else if (val === false || val === 0) {
        formData.append(key, val);
      } else if (key === "manager") {
        formData.append(key, "");
      }
    });

    try {
      if (isEditing) {
        await updateCampaign(initialData.id, formData);
      } else {
        await createCampaign(formData);
      }
      
      toast.success("¡Campaña guardada con éxito!");
      setTimeout(() => {
        onSuccess();
      }, 1000);

    } catch (error) {
      console.error("Error al guardar campaña:", error);
      console.error("Detalles del servidor:", error.response?.data);
      if (error.response?.data?.image) {
        console.error("MENSAJE EXACTO DEL ERROR DE IMAGEN:", error.response.data.image[0]);
      }
      const serverDetails = error.response?.data ? JSON.stringify(error.response.data) : "";
      toast.error(`Hubo un error al guardar. Detalles: ${serverDetails}`);
    }
  };

  const categories = [
    "Donaciones",
    "Educación",
    "Salud",
    "Alimentación",
    "Ambiente",
    "Social",
    "Voluntariado",
    "Infraestructura",
    "Tecnología",
    "Emergencias",
    "Niñez",
    "Adultos Mayores",
    "Animales",
    "Vivienda",
  ];

  const tagsList = [
    "niños",
    "educacion",
    "salud",
    "comida",
    "familias",
    "ecologia",
    "ayuda",
    "voluntarios",
    "construccion",
    "donacion",
    "sangre",
    "computadoras",
    "jovenes",
    "adultos",
  ];

  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = React.useRef(null);
  const [imagePreview, setImagePreview] = useState(null);

  const generatePreview = (file) => {
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    setImagePreview(previewUrl);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setDragActive(true);
  };

  const handleDragLeave = () => {
    setDragActive(false);
  };

const handleDrop = (e) => {
  e.preventDefault();
  setDragActive(false);

  const file = e.dataTransfer.files[0];

  if (file) {
    setForm({ ...form, image: file });
    generatePreview(file); // 👈 FIX CLAVE
  }
};

  const openFileDialog = () => {
    fileInputRef.current.click();
  };

  useEffect(() => {
    return () => {
      if (imagePreview) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  return (
  <div className="campaign-form-container">
    <form onSubmit={handleSubmit} className="campaign-form">
      <div className="form-scroll">
        <div className="campaign-form-modern">
          
          {/* SECCIÓN 1: INFORMACIÓN PRINCIPAL */}
          <div className="form-section">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px" }}>
              <h3 className="form-section-title" style={{ margin: 0 }}><FileText size={20} /> Información Principal</h3>
              <button 
                type="button" 
                onClick={() => setIsCopilotOpen(true)}
                style={{ background: "linear-gradient(135deg, #4f46e5 0%, #8b5cf6 100%)", color: "white", border: "none", borderRadius: "8px", padding: "8px 16px", display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontWeight: "600", fontSize: "0.9rem" }}
              >
                <Sparkles size={16} /> Copilot AI
              </button>
            </div>
            
            <div className="input-group-modern" style={{ marginBottom: '15px' }}>
              <label>Título de la campaña</label>
              <input
                name="title"
                value={form.title}
                onChange={handleChange}
                className={errors.title ? "input-error-modern" : ""}
                placeholder="Ej. Dona un juguete, regala una sonrisa"
              />
              {errors.title && <span className="error-text-modern">{errors.title}</span>}
            </div>

            <div className="input-group-modern" style={{ marginBottom: '15px' }}>
              <label>Descripción detallada</label>
              <textarea
                name="description"
                value={form.description}
                onChange={handleChange}
                className={errors.description ? "input-error-modern" : ""}
                placeholder="Explica de qué trata la campaña, a quién beneficia y por qué es importante..."
              />
              {errors.description && (
                <span className="error-text-modern">{errors.description}</span>
              )}
            </div>

            <div className="form-grid-2">
              <div className="input-group-modern">
                <label>Categoría</label>
                <select name="category" value={form.category || ""} onChange={handleChange}>
                  <option value="">Seleccionar categoría</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div className="input-group-modern">
                <label>Etiquetas (Múltiple)</label>
                <select
                  multiple
                  value={form.tags ? form.tags.split(",") : []}
                  onChange={(e) => {
                    const selected = Array.from(e.target.selectedOptions).map((opt) => opt.value);
                    setForm({ ...form, tags: selected.join(",") });
                  }}
                >
                  {tagsList.map((tag) => (
                    <option key={tag} value={tag}>{tag}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* SECCIÓN 2: IMAGEN Y DISEÑO */}
          <div className="form-section">
            <h3 className="form-section-title"><ImageIcon size={20} /> Imagen de Portada</h3>
            
            <div
              className={`dropzone-modern ${dragActive ? "active" : ""}`}
              onClick={openFileDialog}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <input
                ref={fileInputRef}
                type="file"
                name="image"
                onChange={handleChange}
                hidden
                accept="image/*"
              />

              {imagePreview ? (
                <img src={imagePreview} alt="preview" className="image-preview-modern" />
              ) : (
                <>
                  <div className="dropzone-icon">
                    <ImageIcon size={32} />
                  </div>
                  <p>Arrastra una imagen aquí o haz click para seleccionar</p>
                  <p style={{ fontSize: '12px', color: '#94a3b8' }}>PNG, JPG hasta 5MB recomendados</p>
                </>
              )}
            </div>
          </div>

          {/* SECCIÓN 3: METAS Y FECHAS */}
          <div className="form-section">
            <h3 className="form-section-title"><Target size={20} /> Objetivos y Fechas</h3>
            
            <div className="form-grid-2" style={{ marginBottom: '15px' }}>
              <div className="input-group-modern">
                <label>Monto objetivo (Bs)</label>
                <input
                  name="goal_amount"
                  value={form.goal_amount}
                  onChange={handleChange}
                  className={errors.goal_amount ? "input-error-modern" : ""}
                  placeholder="Ej. 5000"
                />
                {errors.goal_amount && <span className="error-text-modern">{errors.goal_amount}</span>}
              </div>

              <div className="input-group-modern">
                <label>¿Qué se hará con lo recaudado?</label>
                <input
                  name="goal_description"
                  value={form.goal_description}
                  onChange={handleChange}
                  placeholder="Ej. Comprar medicamentos y víveres"
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="input-group-modern">
                <label><Calendar size={14}/> Fecha inicio</label>
                <input
                  type="date"
                  name="start_date"
                  value={form.start_date}
                  onChange={handleChange}
                  className={errors.start_date ? "input-error-modern" : ""}
                />
                {errors.start_date && <span className="error-text-modern">{errors.start_date}</span>}
              </div>

              <div className="input-group-modern">
                <label><Calendar size={14}/> Fecha fin</label>
                <input
                  type="date"
                  name="end_date"
                  value={form.end_date}
                  onChange={handleChange}
                  className={errors.end_date ? "input-error-modern" : ""}
                />
                {errors.end_date && <span className="error-text-modern">{errors.end_date}</span>}
              </div>
            </div>
          </div>

          {/* SECCIÓN 4: UBICACIÓN Y ESTADO */}
          <div className="form-section">
            <h3 className="form-section-title"><Settings size={20} /> Configuración Final</h3>
            
            <div className="form-grid-2" style={{ marginBottom: '15px' }}>
              <div className="input-group-modern">
                <label><MapPin size={14}/> Ciudad</label>
                <input name="city" value={form.city} onChange={handleChange} placeholder="Ej. Santa Cruz"/>
              </div>

              <div className="input-group-modern">
                <label><MapPin size={14}/> País</label>
                <input name="country" value={form.country} onChange={handleChange} />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="input-group-modern">
                <label>Estado inicial</label>
                <select name="status" value={form.status} onChange={handleChange}>
                  <option value="draft">Borrador</option>
                  <option value="active">Activa</option>
                  <option value="paused">Pausada</option>
                  <option value="finished">Finalizada</option>
                </select>
              </div>

              <div className="input-group-modern">
                <label>Prioridad de importancia</label>
                <select name="priority" value={form.priority} onChange={handleChange}>
                  <option value={1}>1 - Baja</option>
                  <option value={2}>2</option>
                  <option value={3}>3 - Media</option>
                  <option value={4}>4</option>
                  <option value={5}>5 - Urgente</option>
                </select>
              </div>
            </div>

            <div className="input-group-modern" style={{ marginTop: '15px' }}>
              <label>Coordinador de Campaña</label>
              <select name="manager" value={form.manager || ""} onChange={handleChange}>
                <option value="">Sin asignar (Ninguno)</option>
                {coordinators.map((coord) => (
                  <option key={coord.id} value={coord.id}>
                    {coord.username} ({coord.email}) - {coord.role?.name || "Sin Rol"}
                  </option>
                ))}
              </select>
            </div>

            <div className="input-group-modern" style={{ marginTop: '15px' }}>
              <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '8px' }}>
                <input 
                  type="checkbox" 
                  name="is_public" 
                  checked={form.is_public} 
                  onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
                  style={{ width: 'auto', accentColor: '#14b8a6' }}
                />
                Hacer campaña visible para el público
              </label>
            </div>
          </div>

        </div>
      </div>

      <div className="form-actions" style={{ display: 'flex', gap: '15px', justifyContent: 'flex-end', boxShadow: '0 -4px 10px rgba(0,0,0,0.05)' }}>
        <button type="button" onClick={onSuccess} className="cancel-btn" style={{ padding: '12px 24px', borderRadius: '8px', fontWeight: '600' }}>
          Cancelar
        </button>

        <button type="submit" className="primary-btn" style={{ padding: '12px 24px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600' }}>
          <CheckCircle2 size={18} />
          {initialData ? "Guardar cambios" : "Publicar campaña"}
        </button>
      </div>
    </form>
    <CopilotModal 
      isOpen={isCopilotOpen} 
      onClose={() => setIsCopilotOpen(false)} 
      contextType="campaign" 
      onGenerate={handleCopilotGenerate} 
    />
  </div>
);
}