import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import Navbar from "../../components/Navbar";
import { jwtDecode } from "jwt-decode";
import { useNavigate } from "react-router-dom";
import {
  getCampaign,
} from "../../services/campaignService";
import { GoogleMap, LoadScript, Marker } from "@react-google-maps/api";

import {
  createDonation,
} from "../../services/donationService";
import ConfirmModal from "../../components/ConfirmModal/ConfirmModal";
import CopilotModal from "../../components/agents/CopilotModal";
import toast from "react-hot-toast";

import {
  MapPin,
  Users,
  Target,
  DollarSign,
  Heart,
  Plus,
  Trash2,
  Send,
  FileImage,
  MessageSquare,
  Package,
  Sparkles,
  CheckCircle,
  Loader2,
  Lock
} from "lucide-react";

import "./DonateCampaign.css";

function DonateCampaign() {
  const { id } = useParams();
  const [images, setImages] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const token = localStorage.getItem("token");
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const navigate = useNavigate();
  const [isDragging, setIsDragging] = useState(false);
  const [confirmState, setConfirmState] = useState({ open: false, onConfirm: null, title: "", message: "", confirmText: "", variant: "danger", showCancel: false });
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);

  const handleCopilotGenerate = (data) => {
    if (data.items && Array.isArray(data.items)) {
      setItems(data.items);
      toast.success("¡Ítems extraídos correctamente!");
    }
  };
  
  const openConfirm = ({ title, message, confirmText, variant, showCancel, onConfirm }) => {
    setConfirmState({ open: true, title, message, confirmText, variant, showCancel, onConfirm });
  };
  const closeConfirm = () => setConfirmState(s => ({ ...s, open: false, onConfirm: null }));
  
  let currentUserId = null;
  let permissions = [];
  try {
    permissions = JSON.parse(localStorage.getItem("userPermissions") || "[]");
  } catch (e) {
    permissions = [];
  }
  const canDonate = permissions.includes("make_donations");

  if (token) {
    const decoded = jwtDecode(token);
    currentUserId = decoded.user_id;
  }

  const [campaign, setCampaign] = useState(null);
  const [moneyAmount, setMoneyAmount] = useState("");
  const [notes, setNotes] = useState("");
  
  const [requiresPickup, setRequiresPickup] = useState(false);
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupLat, setPickupLat] = useState(-17.3935); // Cochabamba default
  const [pickupLng, setPickupLng] = useState(-66.1570);

  const [items, setItems] = useState([
    { name: "", quantity: 1, condition: "good" },
  ]);

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadCampaign();
  }, []);

  const handleImages = (e) => {
    const files = Array.from(e.target.files);

    setImages((prev) => {
      const combined = [...prev, ...files];

      // evitar duplicados por nombre + size
      const unique = combined.filter(
        (file, index, self) =>
          index === self.findIndex(
            (f) => f.name === file.name && f.size === file.size
          )
      );

      return unique;
    });

    const newPreviews = files.map((file) =>
      URL.createObjectURL(file)
    );

    setImagePreviews((prev) => [...prev, ...newPreviews]);
    };


    const addFiles = (files) => {
    const newFiles = Array.from(files);

    setImages((prev) => {
      const combined = [...prev, ...newFiles];

      const unique = combined.filter(
        (file, index, self) =>
          index === self.findIndex(
            (f) => f.name === file.name && f.size === file.size
          )
      );

      return unique;
    });

    const newPreviews = newFiles.map((file) =>
      URL.createObjectURL(file)
    );

    setImagePreviews((prev) => [...prev, ...newPreviews]);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    addFiles(files);
  };


  const loadCampaign = async () => {
    try {
      setLoading(true);
      const res = await getCampaign(id);
      setCampaign(res.data);
    } catch (err) {
      console.error("Error cargando campaña", err);
    } finally {
      setLoading(false);
    }
  };
  
  const handleMapClick = (e) => {
    setPickupLat(e.latLng.lat());
    setPickupLng(e.latLng.lng());
  };

  const handleItemChange = (index, field, value) => {
    const updated = [...items];
    updated[index][field] = value;
    setItems(updated);
  };

  const addItem = () => {
    setItems([...items, { name: "", quantity: 1, condition: "good" }]);
  };

  const removeItem = (index) => {
    const updated = items.filter((_, i) => i !== index);
    setItems(updated);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      setSending(true);

      const formData = new FormData();

      formData.append("donor_id", currentUserId);
      formData.append("destination_type", "campaign");
      formData.append("campaign_id", id);
      formData.append("money_amount", moneyAmount || "");
      formData.append("notes", notes);
      formData.append("requires_pickup", requiresPickup);
      if (requiresPickup) {
        formData.append("pickup_address", pickupAddress);
        formData.append("pickup_lat", pickupLat);
        formData.append("pickup_lng", pickupLng);
      }
      formData.append("items", JSON.stringify(items));

      images.forEach((img) => {
        formData.append("images", img);
      });

      await createDonation(formData);

      // 👇 transición visual
      setSubmitted(true);

    } catch (err) {
      console.error(err);
      openConfirm({
        title: "Error de donación",
        message: "Error al procesar la donación. Por favor verifica tus datos e intenta de nuevo.",
        confirmText: "Entendido",
        variant: "danger",
        showCancel: false,
        onConfirm: closeConfirm
      });
    } finally {
      setSending(false);
    }
  };

  if (loading || !campaign)
    return <div className="donate-loading">Cargando campaña...</div>;

  return (
    <div className="donate-page">
      <Navbar />

      {/* 🔥 HERO */}
      <div className="donate-hero">
        <img src={campaign.image} alt={campaign.title} />

        <div className="donate-overlay">
          <h1>{campaign.title}</h1>
          <p>{campaign.description}</p>

          <div className="donate-stats">
            <div><MapPin size={18} /> {campaign.city}</div>
            <div><Users size={18} /> {campaign.total_volunteers}</div>
            <div><Target size={18} /> Meta: {campaign.goal_amount} Bs</div>
            <div><DollarSign size={18} /> Recaudado: {campaign.collected_amount} Bs</div>
          </div>
        </div>
      </div>

      {/* 💰 DONACIÓN */}
      <div className="donate-container">

        {/* 💰 FORMULARIO */}
        {!token ? (
          <div className="donate-formBox text-center" style={{ padding: "40px 20px" }}>
            <div style={{ color: "var(--primary)", marginBottom: "16px" }}>
              <Lock size={48} style={{ margin: "0 auto" }} />
            </div>
            <h2 style={{ fontSize: "1.5rem", color: "var(--text)" }}>Inicia sesión</h2>
            <p style={{ color: "var(--text-light)", marginTop: "8px" }}>
              Debes iniciar sesión con una cuenta autorizada para realizar una donación.
            </p>
            <button className="primary-btn" onClick={() => navigate("/login")} style={{ marginTop: "20px", display: "inline-flex", marginInline: "auto" }}>
              Iniciar Sesión
            </button>
          </div>
        ) : !canDonate ? (
          <div className="donate-formBox text-center" style={{ padding: "40px 20px" }}>
            <div style={{ color: "#f59e0b", marginBottom: "16px" }}>
              <Lock size={48} style={{ margin: "0 auto" }} />
            </div>
            <h2 style={{ fontSize: "1.5rem", color: "var(--text)" }}>Acceso Restringido</h2>
            <p style={{ color: "var(--text-light)", marginTop: "8px", fontSize: "0.95rem" }}>
              No cuentas con los permisos necesarios (`make_donations`) para registrar y realizar donaciones a las campañas.
            </p>
            <button className="primary-btn" onClick={() => navigate("/explore-campaigns")} style={{ marginTop: "20px", display: "inline-flex", marginInline: "auto" }}>
              Explorar Campañas
            </button>
          </div>
        ) : !submitted && (
          <div className="donate-formBox animate-form">
            <h2><Heart size={18} /> Realizar donación</h2>
            
            <form onSubmit={handleSubmit}>

              <label>
                <DollarSign size={16} /> Monto monetario (opcional)
              </label>
              <input
                type="number"
                placeholder="Ej: 50"
                value={moneyAmount}
                onChange={(e) => setMoneyAmount(e.target.value)}
              />

              <label>
                <MessageSquare size={16} /> Notas
              </label>
              <textarea
                placeholder="Mensaje opcional..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              
              <div className="pickup-section">
                <label className="checkbox-label">
                  <input 
                    type="checkbox" 
                    checked={requiresPickup}
                    onChange={(e) => setRequiresPickup(e.target.checked)}
                  />
                  ¿Necesitas que un voluntario recoja esta donación en tu domicilio?
                </label>
                
                {requiresPickup && (
                  <div className="pickup-address-container animate-fade-in">
                    <label>
                      <MapPin size={16} /> Ubica tu domicilio en el mapa
                    </label>
                    <p style={{ fontSize: "0.85rem", color: "var(--muted)", margin: "4px 0 10px 0" }}>
                      Haz clic en el mapa para colocar el marcador exacto de donde deberíamos recoger tu donación.
                    </p>
                    
                    <div style={{ height: "300px", width: "100%", borderRadius: "12px", overflow: "hidden", marginBottom: "16px", border: "1px solid var(--border)" }}>
                      <LoadScript googleMapsApiKey="AIzaSyD2GCanK5Gxm26zDyPrKc7MNy7WhAJZK7M">
                        <GoogleMap
                          mapContainerStyle={{ width: "100%", height: "100%" }}
                          center={{ lat: -17.3935, lng: -66.1570 }}
                          zoom={13}
                          onClick={handleMapClick}
                        >
                          <Marker position={{ lat: pickupLat, lng: pickupLng }} />
                        </GoogleMap>
                      </LoadScript>
                    </div>

                    <label>
                      <MapPin size={16} /> Detalles o referencias de la dirección (Opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Casa verde con rejas negras, frente a un parque..."
                      value={pickupAddress}
                      onChange={(e) => setPickupAddress(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <label>
                <FileImage size={16} /> Imágenes de la donación
              </label>

              <label
                className={`file-upload-box drop-zone ${isDragging ? "dragging" : ""}`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(e) => addFiles(e.target.files)}
                />

                <div className="file-upload-ui">
                  <Plus size={18} />
                  <span>
                    {isDragging
                      ? "Suelta las imágenes aquí"
                      : "Arrastra o selecciona imágenes"}
                  </span>
                </div>
              </label>

              {imagePreviews.length > 0 && (
                <div className="img-preview-grid">
                  {imagePreviews.map((img, i) => (
                    <img key={i} src={img} alt="preview" />
                  ))}
                </div>
              )}

              <button
                type="button"
                className="btn-clear-images"
                onClick={() => {
                  setImages([]);
                  setImagePreviews([]);
                }}
              >
                Limpiar imágenes
              </button>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px', flexWrap: 'wrap', gap: '10px' }}>
                <h3 style={{ margin: 0 }}>
                  <Package size={16} /> Artículos a donar
                </h3>
                <button 
                  type="button" 
                  className="copilot-trigger-btn"
                  onClick={() => setIsCopilotOpen(true)}
                  style={{ background: "linear-gradient(135deg, #4f46e5 0%, #8b5cf6 100%)", color: "white", border: "none", borderRadius: "8px", padding: "8px 16px", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontWeight: "700", fontSize: "0.9rem", boxShadow: "0 4px 10px rgba(139, 92, 246, 0.3)" }}
                >
                  <Sparkles size={16} /> Auto-completar con IA
                </button>
              </div>

              {items.map((item, index) => (
                <div key={index} className="donate-item">

                  <input
                    placeholder="Nombre del artículo"
                    value={item.name}
                    onChange={(e) =>
                      handleItemChange(index, "name", e.target.value)
                    }
                  />

                  <input
                    type="number"
                    min="1"
                    value={item.quantity}
                    onChange={(e) =>
                      handleItemChange(index, "quantity", e.target.value)
                    }
                  />

                  <select
                    value={item.condition}
                    onChange={(e) =>
                      handleItemChange(index, "condition", e.target.value)
                    }
                  >
                    <option value="new">Nuevo</option>
                    <option value="good">Buen estado</option>
                    <option value="used">Usado</option>
                  </select>

                  <button type="button" onClick={() => removeItem(index)} className="btn-remove">
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}

              <button type="button" onClick={addItem} className="btn-add">
                <Plus size={16} /> Agregar item
              </button>

              <button type="submit" className="btn-donate" disabled={sending}>
                {sending ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
                {sending ? "Enviando..." : "Confirmar donación"}
              </button>

            </form>
          </div>
        )}

        {/* 🎉 PANTALLA DE ÉXITO (FIJA, NO DESAPARECE) */}
        {submitted && (
          <div className="donate-success-screen">
            <div className="donate-success animate-success">
              <div className="success-icon">
                <CheckCircle size={48} />
              </div>

              <h2>¡Gracias por tu donación!</h2>
              <p>
                Tu aporte fue registrado correctamente y está en revisión por el equipo.
              </p>

              <button
                className="btn-donate"
                onClick={() => window.location.reload()}
              >
                Recargar página
              </button>
              <button className="btn-activity" onClick={() => navigate("/my-activity")}>
                Mi actividad
              </button>
            </div>
          </div>
        )}

        {/* 📊 RESUMEN */}
        <div className="donate-summary">
          <h3>Resumen</h3>

          <p><strong>Campaña:</strong> {campaign.title}</p>
          <p><strong>Items:</strong> {items.length}</p>
          <p><strong>Monto:</strong> Bs {moneyAmount || 0}</p>

          <div className="summary-box">
            <Sparkles size={16} />
            <span>Tu donación ayuda directamente a esta campaña</span>
          </div>
        </div>

      </div>
      <ConfirmModal
        isOpen={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmText={confirmState.confirmText}
        variant={confirmState.variant}
        showCancel={confirmState.showCancel}
        onConfirm={confirmState.onConfirm}
        onCancel={closeConfirm}
      />
      <CopilotModal 
        isOpen={isCopilotOpen} 
        onClose={() => setIsCopilotOpen(false)} 
        contextType="donation_extraction" 
        onGenerate={handleCopilotGenerate} 
      />
    </div>
  );
}

export default DonateCampaign;