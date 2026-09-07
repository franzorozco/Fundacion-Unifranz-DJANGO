import { useEffect, useState } from "react";
import { API_URL } from "../services/api";
import ActivityMapSelectable from "./ActivityMapSelectable";
import { getSkills } from "../services/skillService";
import { getUsers } from "../services/authService";
import toast from "react-hot-toast";
import { MapPin, Target, Users, Type, AlignLeft, ShieldCheck, CheckCircle2, Award, Sparkles } from "lucide-react";
import SkillsForm from "./SkillsForm";
import "./EventForm.css";
import CopilotModal from "./agents/CopilotModal";

export default function EventForm({ campaign, onClose, initialData }) {

  const [form, setForm] = useState({
    title: "",
    description: "",
    status: "pending",
    required_volunteers: 1,
    min_age: "",
    max_age: "",
    reward_points: 0,
    priority: 1,
    is_urgent: false,
    requires_transport: false,
    responsable: "",
  });

  const [isCopilotOpen, setIsCopilotOpen] = useState(false);

  const handleCopilotGenerate = (data) => {
    setForm(prev => ({
      ...prev,
      title: data.title || prev.title,
      description: data.description || prev.description,
    }));
    toast.success("¡Detalles del evento generados por Copilot!");
  };

  const [location, setLocation] = useState({
    address: "",
    city: "",
    country: "Bolivia",
    latitude: null,
    longitude: null,
  });

  const token = localStorage.getItem("token");
  const [skills, setSkills] = useState([]);
  const [users, setUsers] = useState([]);

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const u = await getUsers(token);
        const coordinators = u.filter(user => {
          const roleName = user.role?.name?.toLowerCase() || "";
          const hasPerm = user.permissions?.includes("manage_activities") || user.permissions?.includes("manage_campaigns");
          return (
            hasPerm ||
            user.is_superuser ||
            roleName === "admin" ||
            roleName === "administrador" ||
            roleName === "coordinador"
          );
        });
        setUsers(coordinators);
      } catch (err) {
        console.error("Error fetching users in EventForm", err);
      }
    };
    fetchUsers();
  }, [token]);

  useEffect(() => {
    if (initialData) {
      setForm({
        title: initialData.title || "",
        description: initialData.description || "",
        status: initialData.status || "pending",
        required_volunteers: initialData.required_volunteers || 1,
        min_age: initialData.min_age !== null && initialData.min_age !== undefined ? initialData.min_age : "",
        max_age: initialData.max_age !== null && initialData.max_age !== undefined ? initialData.max_age : "",
        reward_points: initialData.reward_points || 0,
        priority: initialData.priority || 1,
        is_urgent: !!initialData.is_urgent,
        requires_transport: !!initialData.requires_transport,
        responsable: initialData.responsable
          ? (typeof initialData.responsable === "object" ? initialData.responsable.id : initialData.responsable)
          : "",
      });
      if (initialData.location) {
        setLocation({
          address: initialData.location.address || "",
          city: initialData.location.city || "",
          country: initialData.location.country || "Bolivia",
          latitude: initialData.location.latitude || null,
          longitude: initialData.location.longitude || null,
        });
      }
      if (initialData.skill_requirements) {
        setSkills(initialData.skill_requirements.map(s => ({
          skill: s.skill,
          skill_id: s.skill,
          required_level: s.required_level,
          is_mandatory: s.is_mandatory
        })));
      }
    }
  }, [initialData]);

  const getAddressFromCoords = async (lat, lng) => {
    try {
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=AIzaSyD2GCanK5Gxm26zDyPrKc7MNy7WhAJZK7M`
      );

      const data = await res.json();

      if (data.results.length > 0) {
        const result = data.results[0];

        setLocation((prev) => ({
          ...prev,
          address: result.formatted_address,
          latitude: lat,
          longitude: lng,
        }));
      }
    } catch (err) {
      console.error("Error obteniendo dirección", err);
    }
  };

  const handleMapSelect = (pos) => {
    getAddressFromCoords(pos.lat, pos.lng);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.title || !form.description || !form.required_volunteers) {
      toast.error("Por favor completa los campos obligatorios");
      return;
    }

    try {
      const payload = {
        ...form,
        campaign: campaign.id,
        skills: skills,
      };

      // Normalize types for DRF view updates
      if (!payload.responsable || payload.responsable === "") {
        payload.responsable = null;
      } else {
        payload.responsable = Number(payload.responsable);
      }

      if (payload.min_age === "" || payload.min_age === undefined) {
        payload.min_age = null;
      } else {
        payload.min_age = Number(payload.min_age);
      }

      if (payload.max_age === "" || payload.max_age === undefined) {
        payload.max_age = null;
      } else {
        payload.max_age = Number(payload.max_age);
      }

      payload.reward_points = Number(payload.reward_points) || 0;
      payload.priority = Number(payload.priority) || 1;
      payload.required_volunteers = Number(payload.required_volunteers) || 1;

      let activityId = initialData ? initialData.id : null;

      if (initialData) {
        const res = await fetch(`${API_URL}/api/activities/${activityId}/`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error("Error al actualizar evento");
        
        // Actualizar habilidades para el evento editado
        const skillsRes = await fetch(`${API_URL}/api/activities/${activityId}/skills/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ skills: skills }),
        });
        if (!skillsRes.ok) throw new Error("Error al guardar habilidades");
      } else {
        const res = await fetch(`${API_URL}/api/activities/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error("Error al crear evento");
        const activity = await res.json();
        activityId = activity.id;
      }

      if (location.latitude && location.longitude) {
        const locRes = await fetch(`${API_URL}/api/activities/${activityId}/location/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(location),
        });
        if (!locRes.ok) throw new Error("Error al guardar la ubicación");
      }

      toast.success(initialData ? "Evento actualizado exitosamente" : "Evento creado exitosamente");
      setTimeout(() => {
        onClose();
      }, 1000);
      
    } catch (error) {
      console.error(error);
      toast.error(initialData ? "Hubo un error al actualizar el evento" : "Hubo un error al crear el evento");
    }
  };

  return (
    <div className="campaign-form-container">
      <form onSubmit={handleSubmit} className="campaign-form">
        <div className="form-scroll">
          <div className="campaign-form-modern">
            
            <div className="form-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h3 className="form-section-title" style={{ margin: 0 }}><Target size={20} /> Datos del Evento</h3>
                <button 
                  type="button" 
                  onClick={() => setIsCopilotOpen(true)}
                  style={{ background: "linear-gradient(135deg, #4f46e5 0%, #8b5cf6 100%)", color: "white", border: "none", borderRadius: "8px", padding: "6px 12px", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontWeight: "600", fontSize: "0.85rem" }}
                >
                  <Sparkles size={14} /> Copilot AI
                </button>
              </div>
              
              <div className="input-group-modern" style={{ marginBottom: '15px' }}>
                <label><Type size={14} style={{ display: 'inline', marginRight: '4px' }}/> Título de la Actividad</label>
                <input
                  placeholder="Ej. Limpieza del parque central"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                />
              </div>

              <div className="input-group-modern" style={{ marginBottom: '15px' }}>
                <label><AlignLeft size={14} style={{ display: 'inline', marginRight: '4px' }}/> Descripción</label>
                <textarea
                  placeholder="Explica qué harán los voluntarios..."
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={4}
                  required
                />
              </div>

              <div className="form-grid-2">
                <div className="input-group-modern">
                  <label><Users size={14} style={{ display: 'inline', marginRight: '4px' }}/> Voluntarios requeridos</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Cantidad"
                    value={form.required_volunteers}
                    onChange={(e) => setForm({ ...form, required_volunteers: Number(e.target.value) })}
                    required
                  />
                </div>

                <div className="input-group-modern">
                  <label><ShieldCheck size={14} style={{ display: 'inline', marginRight: '4px' }}/> Coordinador a cargo</label>
                  <select
                    value={form.responsable || ""}
                    onChange={(e) => setForm({ ...form, responsable: e.target.value })}
                  >
                    <option value="">Sin responsable (Admin gestiona)</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>{u.username} ({u.email})</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="form-section">
              <h3 className="form-section-title"><ShieldCheck size={20} /> Configuración Avanzada</h3>
              
              <div className="form-grid-2" style={{ marginBottom: '15px' }}>
                <div className="input-group-modern">
                  <label>Estado de la Actividad</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                  >
                    <option value="pending">Pendiente</option>
                    <option value="in_progress">En progreso</option>
                    <option value="done">Completada</option>
                    <option value="cancelled">Cancelada</option>
                  </select>
                </div>

                <div className="input-group-modern">
                  <label>Prioridad</label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
                  >
                    <option value={1}>1 - Baja</option>
                    <option value={2}>2</option>
                    <option value={3}>3 - Media</option>
                    <option value={4}>4</option>
                    <option value={5}>5 - Alta / Urgente</option>
                  </select>
                </div>
              </div>

              <div className="form-grid-3" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '15px', marginBottom: '15px' }}>
                <div className="input-group-modern">
                  <label>Puntos de Recompensa</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Puntos"
                    value={form.reward_points}
                    onChange={(e) => setForm({ ...form, reward_points: Number(e.target.value) })}
                  />
                </div>

                <div className="input-group-modern">
                  <label>Edad Mínima</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Mínima"
                    value={form.min_age}
                    onChange={(e) => setForm({ ...form, min_age: e.target.value ? Number(e.target.value) : "" })}
                  />
                </div>

                <div className="input-group-modern">
                  <label>Edad Máxima</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Máxima"
                    value={form.max_age}
                    onChange={(e) => setForm({ ...form, max_age: e.target.value ? Number(e.target.value) : "" })}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '20px', marginTop: '15px' }}>
                <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '8px', fontSize: '13px', fontWeight: '600', color: '#475569' }}>
                  <input 
                    type="checkbox" 
                    checked={form.is_urgent} 
                    onChange={(e) => setForm({ ...form, is_urgent: e.target.checked })}
                    style={{ width: 'auto', accentColor: '#14b8a6' }}
                  />
                  Marcar como Urgente
                </label>

                <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '8px', fontSize: '13px', fontWeight: '600', color: '#475569' }}>
                  <input 
                    type="checkbox" 
                    checked={form.requires_transport} 
                    onChange={(e) => setForm({ ...form, requires_transport: e.target.checked })}
                    style={{ width: 'auto', accentColor: '#14b8a6' }}
                  />
                  Requiere Transporte
                </label>
              </div>
            </div>

            <div className="form-section">
              <h3 className="form-section-title"><MapPin size={20} /> Ubicación del Evento</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-light)', marginBottom: '15px', marginTop: '-10px' }}>
                Busca una dirección o haz clic en el mapa para marcar el punto de encuentro exacto.
              </p>
              
              <div style={{ borderRadius: '16px', overflow: 'hidden', border: '2px solid #e2e8f0' }}>
                <ActivityMapSelectable
                  editable={true}
                  onSelect={handleMapSelect}
                  initialLat={location.latitude}
                  initialLng={location.longitude}
                />
              </div>

              <div className="location-form" style={{ marginTop: '15px', padding: 0, border: 'none', background: 'transparent' }}>
                <div className="form-grid-2">
                  <div className="input-group-modern">
                    <label>Dirección</label>
                    <input
                      placeholder="Dirección automática"
                      value={location.address}
                      onChange={(e) => setLocation({ ...location, address: e.target.value })}
                      required
                    />
                  </div>
                  <div className="input-group-modern">
                    <label>Ciudad</label>
                    <input
                      placeholder="Ciudad automática"
                      value={location.city}
                      onChange={(e) => setLocation({ ...location, city: e.target.value })}
                      required
                    />
                  </div>
                </div>
              </div>
            </div>
            
            <div className="form-section">
              <h3 className="form-section-title"><Award size={20} /> Requisitos (Skills)</h3>
              <SkillsForm value={skills} onChange={setSkills} />
            </div>

          </div>
        </div>

        <div className="form-actions" style={{ display: 'flex', gap: '15px', justifyContent: 'flex-end', boxShadow: '0 -4px 10px rgba(0,0,0,0.05)' }}>
          <button type="button" className="cancel-btn" onClick={onClose} style={{ padding: '12px 24px', borderRadius: '8px', fontWeight: '600' }}>
            Cancelar
          </button>
          <button type="submit" className="primary-btn" style={{ padding: '12px 24px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600' }}>
            <CheckCircle2 size={18} />
            {initialData ? "Guardar cambios" : "Crear Evento"}
          </button>
        </div>
      </form>
      <CopilotModal 
        isOpen={isCopilotOpen} 
        onClose={() => setIsCopilotOpen(false)} 
        contextType="event" 
        onGenerate={handleCopilotGenerate} 
      />
    </div>
  );
}