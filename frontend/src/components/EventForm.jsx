import { useEffect, useState } from "react";
import { API_URL } from "../services/api";
import ActivityMapSelectable from "./ActivityMapSelectable";
import { getSkills } from "../services/skillService";
import { getUsers } from "../services/authService";
import toast, { Toaster } from "react-hot-toast";
import { MapPin, Target, Users, Type, AlignLeft, ShieldCheck } from "lucide-react";
import SkillsForm from "./SkillsForm";


export default function EventForm({ campaign, onClose }) {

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
        setUsers(u);
      } catch (err) {}
    };
    fetchUsers();
  }, [token]);



                         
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

      if (!payload.responsable) {
        payload.responsable = null;
      }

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

      if (location.latitude && location.longitude) {
        const locRes = await fetch(`${API_URL}/api/activities/${activity.id}/location/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(location),
        });
        if (!locRes.ok) throw new Error("Error al guardar la ubicación");
      }

      toast.success("Evento creado exitosamente");
      setTimeout(() => {
        onClose();
      }, 1000);
      
    } catch (error) {
      console.error(error);
      toast.error("Hubo un error al crear el evento");
    }
  };

  return (
    <div className="campaign-form-container">
      <Toaster position="top-center" />
      <form onSubmit={handleSubmit} className="campaign-form">
        <div className="form-scroll">
          <div className="campaign-form-modern">
            
            <div className="form-section">
              <h3 className="form-section-title"><Target size={20} /> Datos del Evento</h3>
              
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
                    onChange={(e) => setForm({ ...form, required_volunteers: e.target.value })}
                    required
                  />
                </div>

                <div className="input-group-modern">
                  <label><ShieldCheck size={14} style={{ display: 'inline', marginRight: '4px' }}/> Coordinador a cargo</label>
                  <select
                    value={form.responsable || ""}
                    onChange={(e) => setForm({ ...form, responsable: e.target.value })}
                    style={{
                      width: '100%', padding: '12px 16px', borderRadius: '12px', border: '2px solid #e2e8f0', 
                      background: '#f8fafc', fontSize: '0.95rem', color: '#1e293b'
                    }}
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
              <h3>Requisitos (Skills)</h3>
              <SkillsForm value={skills} onChange={setSkills} />
            </div>

          </div>
        </div>

        <div className="form-actions">
          <button type="button" className="btn-cancel" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn-save">
            Crear Evento
          </button>
        </div>
      </form>
    </div>
  );
}