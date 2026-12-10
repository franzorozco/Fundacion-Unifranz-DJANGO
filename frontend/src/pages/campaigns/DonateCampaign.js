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
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

      <div className="donate-shell">
        {/* 🔥 HERO COMPACTO */}
        <div className="donate-hero">
          <img src={campaign.image} alt={campaign.title} />

          <div className="donate-overlay">
            <h1>{campaign.title}</h1>
            <p>{campaign.description}</p>

            <div className="donate-stats">
              <div><MapPin size={14} /> {campaign.city}</div>
              <div><Users size={14} /> {campaign.total_volunteers} voluntarios</div>
              <div><Target size={14} /> Meta: {campaign.goal_amount} Bs</div>
              <div><DollarSign size={14} /> Recaudado: {campaign.collected_amount} Bs</div>
            </div>
          </div>
        </div>

        {/* 💰 DONACIÓN */}
        <div className="donate-container">
          {/* 💰 FORMULARIO */}
          {!token ? (
            <div className="donate-formBox donate-guard">
              <div className="donate-guard-icon">
                <Lock size={38} />
              </div>
              <h2>Inicia sesión</h2>
              <p>
                Debes iniciar sesión con una cuenta autorizada para realizar una donación.
              </p>
              <button className="primary-btn" onClick={() => navigate("/login")}>
                Iniciar Sesión
              </button>
            </div>
          ) : !canDonate ? (
            <div className="donate-formBox donate-guard">
              <div className="donate-guard-icon warn">
                <Lock size={38} />
              </div>
              <h2>Acceso Restringido</h2>
              <p>
                No cuentas con los permisos necesarios (`make_donations`) para registrar y realizar donaciones a las campañas.
              </p>
              <button className="primary-btn" onClick={() => navigate("/explore-campaigns")}>
                Explorar Campañas
              </button>
            </div>
          ) : !submitted && (
            <div className="donate-formBox animate-form">
              <h2><Heart size={18} /> Realizar donación</h2>

              <form onSubmit={handleSubmit}>
                <label>
                  <DollarSign size={15} /> Monto monetario (opcional)
                </label>
                <input
                  type="number"
                  placeholder="Ej: 50"
                  value={moneyAmount}
                  onChange={(e) => setMoneyAmount(e.target.value)}
                />

                <label>
                  <MessageSquare size={15} /> Notas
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
                        <MapPin size={15} /> Ubica tu domicilio en el mapa
                      </label>
                      <p className="pickup-hint">
                        Haz clic en el mapa para colocar el marcador exacto de recogida.
                      </p>

                      <div className="pickup-map-wrap">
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
                        <MapPin size={15} /> Referencias de la dirección (Opcional)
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
                  <FileImage size={15} /> Imágenes de la donación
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
                    <Plus size={16} />
                    <span>
                      {isDragging
                        ? "Suelta las imágenes aquí"
                        : "Arrastra o selecciona imágenes"}
                    </span>
                  </div>
                </label>

                {imagePreviews.length > 0 && (
                  <>
                    <div className="img-preview-grid">
                      {imagePreviews.map((img, i) => (
                        <img key={i} src={img} alt="preview" />
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn-clear-images"
                      onClick={() => {
                        setImages([]);
                        setImagePreviews([]);
                      }}
                    >
                      <Trash2 size={13} /> Limpiar imágenes ({imagePreviews.length})
                    </button>
                  </>
                )}

                <div className="items-header-row">
                  <h3>
                    <Package size={16} /> Artículos a donar
                  </h3>
                  <button
                    type="button"
                    className="copilot-trigger-btn"
                    onClick={() => setIsCopilotOpen(true)}
                  >
                    <Sparkles size={14} /> Auto-completar con IA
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

                    <button type="button" onClick={() => removeItem(index)} className="btn-remove" aria-label="Quitar ítem">
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}

                <div className="donate-form-actions">
                  <button type="button" onClick={addItem} className="btn-add">
                    <Plus size={15} /> Agregar ítem
                  </button>

                  <button type="submit" className="btn-donate" disabled={sending}>
                    {sending ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
                    {sending ? "Enviando..." : "Confirmar donación"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 🎉 PANTALLA DE ÉXITO */}
          {submitted && (
            <div className="donate-success-screen">
              <div className="donate-success animate-success">
                <div className="success-icon">
                  <CheckCircle size={42} />
                </div>

                <h2>¡Gracias por tu donación!</h2>
                <p>
                  Tu aporte fue registrado correctamente y está en revisión por el equipo.
                </p>

                <div className="donate-success-actions">
                  <button
                    className="btn-donate"
                    onClick={() => window.location.reload()}
                  >
                    Nueva donación
                  </button>
                  <button className="btn-activity" onClick={() => navigate("/my-activity")}>
                    Mi actividad
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 📊 RESUMEN */}
          <div className="donate-summary">
            <h3>Resumen</h3>

            <div className="summary-row">
              <span>Campaña</span>
              <strong>{campaign.title}</strong>
            </div>
            <div className="summary-row">
              <span>Ítems</span>
              <strong>{items.length}</strong>
            </div>
            <div className="summary-row">
              <span>Monto</span>
              <strong>Bs {moneyAmount || 0}</strong>
            </div>

            <div className="summary-box">
              <Sparkles size={15} />
              <span>Tu donación ayuda directamente a esta campaña</span>
            </div>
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