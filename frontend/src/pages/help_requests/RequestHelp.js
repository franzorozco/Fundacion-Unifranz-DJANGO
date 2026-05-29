import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { HandHelping, ArrowLeft, Plus, Trash2, ShieldCheck, MapPin } from "lucide-react";
import Navbar from "../../components/Navbar";
import InteractiveBackground from "../../components/InteractiveBackground";
import LocationPicker from "../../components/LocationPicker";
import helpRequestService from "../../services/helpRequestService";
import { toast, Toaster } from "react-hot-toast";
import "./RequestHelp.css";

function RequestHelp() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    request_type: "other",
    contact_name: "",
    contact_phone: "",
    ciudad: "",
    direccion: "",
    lat: null,
    lng: null,
  });

  const [items, setItems] = useState([
    { item_name: "", quantity: 1, unit: "unidades" }
  ]);

  const [loading, setLoading] = useState(false);

  // Check authentication
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      toast.error("Debes iniciar sesión para solicitar ayuda");
      navigate("/login");
    }
  }, [navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleLocationChange = (loc) => {
    setFormData((prev) => ({
      ...prev,
      lat: loc.lat,
      lng: loc.lng,
      direccion: loc.direccion || prev.direccion,
      ciudad: loc.ciudad || prev.ciudad,
    }));
  };

  // Dynamic items logic
  const handleItemChange = (index, field, value) => {
    const updatedItems = [...items];
    updatedItems[index][field] = value;
    setItems(updatedItems);
  };

  const addItemRow = () => {
    setItems((prev) => [...prev, { item_name: "", quantity: 1, unit: "unidades" }]);
  };

  const removeItemRow = (index) => {
    if (items.length === 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.title.trim() || !formData.description.trim() || !formData.contact_name.trim() || !formData.contact_phone.trim()) {
      toast.error("Por favor completa todos los campos obligatorios");
      return;
    }

    if (!formData.ciudad.trim() || !formData.direccion.trim()) {
      toast.error("Por favor define una ubicación (ciudad y dirección)");
      return;
    }

    setLoading(false);
    
    // Prepare payload
    const payload = {
      ...formData,
      items: formData.request_type === "supplies" ? items : [],
    };

    setLoading(true);
    try {
      await helpRequestService.createRequest(payload);
      toast.success("Solicitud de ayuda registrada con éxito");
      
      // Wait slightly and redirect to activity page
      setTimeout(() => {
        navigate("/my-activity");
      }, 2000);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.error || "Error al enviar la solicitud de ayuda");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="request-help-page">
      <InteractiveBackground />
      <Navbar />
      <Toaster position="top-right" reverseOrder={false} />

      <div className="request-help-container">
        <button className="back-btn" onClick={() => navigate(-1)}>
          <ArrowLeft size={18} /> Volver
        </button>

        <header className="request-help-header">
          <div className="icon-wrapper">
            <HandHelping size={32} />
          </div>
          <h1>Solicitud de Ayuda</h1>
          <p>
            ¿Necesitas apoyo de la fundación? Registra tu caso y un supervisor
            será asignado para verificar tu situación y coordinar la ayuda.
          </p>
        </header>

        <form className="request-help-form" onSubmit={handleSubmit}>
          {/* SECCIÓN 1: DATOS BÁSICOS */}
          <div className="form-section">
            <h3>1. Información de la Solicitud</h3>
            
            <div className="form-group">
              <label htmlFor="title">Título de la Solicitud *</label>
              <input
                type="text"
                id="title"
                name="title"
                placeholder="Ej. Ayuda para albergue inundado en zona sur"
                value={formData.title}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="request_type">Tipo de Ayuda *</label>
                <select
                  id="request_type"
                  name="request_type"
                  value={formData.request_type}
                  onChange={handleChange}
                >
                  <option value="other">Otro / Ayuda General</option>
                  <option value="volunteers">Necesito Voluntarios</option>
                  <option value="supplies">Necesito Víveres / Suministros</option>
                  <option value="disaster_victim">Ayuda para Persona Damnificada</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="contact_name">Nombre de Contacto *</label>
                <input
                  type="text"
                  id="contact_name"
                  name="contact_name"
                  placeholder="Nombre de la persona en el sitio"
                  value={formData.contact_name}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="contact_phone">Teléfono de Contacto *</label>
                <input
                  type="text"
                  id="contact_phone"
                  name="contact_phone"
                  placeholder="Número de celular"
                  value={formData.contact_phone}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="description">Descripción Detallada *</label>
              <textarea
                id="description"
                name="description"
                rows="4"
                placeholder="Describe a detalle la situación, las personas afectadas y el tipo de soporte que se necesita..."
                value={formData.description}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          {/* SECCIÓN DINÁMICA DE VÍVERES (SÓLO SI TIPO === SUPPLIES) */}
          {formData.request_type === "supplies" && (
            <div className="form-section supplies-section">
              <div className="supplies-header">
                <h3>2. Lista de Víveres Requeridos</h3>
                <button type="button" className="btn-add-item" onClick={addItemRow}>
                  <Plus size={16} /> Añadir Artículo
                </button>
              </div>

              <div className="items-list">
                {items.map((item, idx) => (
                  <div key={idx} className="item-row">
                    <div className="form-group flex-3">
                      <label>Nombre del Artículo *</label>
                      <input
                        type="text"
                        placeholder="Ej. Arroz, Agua embotellada, Leche"
                        value={item.item_name}
                        onChange={(e) => handleItemChange(idx, "item_name", e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-group flex-1">
                      <label>Cantidad *</label>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => handleItemChange(idx, "quantity", parseInt(e.target.value) || 1)}
                        required
                      />
                    </div>
                    <div className="form-group flex-1">
                      <label>Unidad</label>
                      <input
                        type="text"
                        placeholder="Ej. kg, litros, unids"
                        value={item.unit}
                        onChange={(e) => handleItemChange(idx, "unit", e.target.value)}
                      />
                    </div>
                    {items.length > 1 && (
                      <button
                        type="button"
                        className="delete-item-btn"
                        onClick={() => removeItemRow(idx)}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SECCIÓN 3: UBICACIÓN */}
          <div className="form-section">
            <h3>{formData.request_type === "supplies" ? "3" : "2"}. Ubicación del Suceso</h3>
            
            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="ciudad">Ciudad *</label>
                <input
                  type="text"
                  id="ciudad"
                  name="ciudad"
                  placeholder="Ciudad del incidente"
                  value={formData.ciudad}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="direccion">Dirección Exacta *</label>
                <input
                  type="text"
                  id="direccion"
                  name="direccion"
                  placeholder="Calle, Número, Zona, Referencias"
                  value={formData.direccion}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="map-picker-wrapper">
              <label><MapPin size={16} /> Mapa de Ubicación (Opcional)</label>
              <LocationPicker
                lat={formData.lat}
                lng={formData.lng}
                onChange={handleLocationChange}
              />
            </div>
          </div>

          {/* BOTÓN DE ENVÍO */}
          <div className="submit-wrapper">
            <button type="submit" className="btn-submit" disabled={loading}>
              {loading ? "Registrando solicitud..." : "Enviar Solicitud"}
            </button>
            <span className="privacy-badge">
              <ShieldCheck size={14} /> Tu solicitud será procesada de forma privada
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}

export default RequestHelp;
