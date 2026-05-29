// Force webpack refresh
import { useEffect, useState } from "react";
import Navbar from "../../components/Navbar";
import Sidebar from "../../components/Sidebar";
import { API_URL } from "../../services/api";
import InteractiveBackground from "../../components/InteractiveBackground";
import { createVolunteerApplication } from "../../services/volunteerService";
import { motion } from "framer-motion";
import "../home.css";
import "./Volunteers.css";
import Tilt from "react-parallax-tilt";
import { useNavigate } from "react-router-dom";
import { Check, X } from "lucide-react";

function Volunteers() {
    const [volunteers, setVolunteers] = useState([]);

    const [hasPendingRequest, setHasPendingRequest] = useState(false);
    const centerIndex = Math.floor(volunteers.length / 2);
    const [showModal, setShowModal] = useState(false);
    const [user, setUser] = useState(null);
    const [loadingUser, setLoadingUser] = useState(true);
    const isVolunteer = user?.role?.name === "Voluntario";
    const [profileImage, setProfileImage] = useState(null);
    const [fileErrors, setFileErrors] = useState({});
    const [submitError, setSubmitError] = useState("");
    const [submitSuccess, setSubmitSuccess] = useState("");

    const navigate = useNavigate();


    const [formDataState, setFormDataState] = useState({
      nombre: "",
      apellido: "",
      ci: "",
      telefono: "",
      fecha_nacimiento: "",
      genero: "",
      ciudad: "",
      ocupacion: "",
      direccion: "",
      disponibilidad: "",
      experiencia: "",
      motivacion: "",
      contacto_emergencia: "",
      telefono_emergencia: "",
      salud: "",
      accepted_terms: false,
      accepted_verification: false
    });

    
    const [errors, setErrors] = useState({});
    const [touched, setTouched] = useState({});

    const [previewImage, setPreviewImage] = useState(null);
    const [documentFile, setDocumentFile] = useState(null);
    const [previewDoc, setPreviewDoc] = useState(null);

const validateField = (name, value) => {

  let error = "";

  switch (name) {

    case "nombre":
      if (!value.trim()) {
        error = "El nombre es obligatorio";
      } else if (value.trim().length < 3) {
        error = "Debe tener al menos 3 caracteres";
      }
      break;

    case "apellido":
      if (!value.trim()) {
        error = "El apellido es obligatorio";
      } else if (value.trim().length < 3) {
        error = "Debe tener al menos 3 caracteres";
      }
      break;

    case "ci":
      if (!value.trim()) {
        error = "El CI es obligatorio";
      } else if (!/^[0-9]{5,15}$/.test(value)) {
        error = "CI inválido";
      }
      break;

    case "telefono":
    case "telefono_emergencia":

      if (!value.trim()) {
        error = "El teléfono es obligatorio";
      } else if (!/^[0-9]{7,8}$/.test(value)) {
        error = "Teléfono inválido";
      }

      break;

    case "fecha_nacimiento":

      if (!value) {
        error = "La fecha es obligatoria";
        break;
      }

      const birthDate = new Date(value);
      const today = new Date();

      let age =
        today.getFullYear() - birthDate.getFullYear();

      const month =
        today.getMonth() - birthDate.getMonth();

      if (
        month < 0 ||
        (month === 0 &&
          today.getDate() < birthDate.getDate())
      ) {
        age--;
      }

      if (age < 16) {
        error = "Debes tener al menos 16 años";
      }

      break;

    case "genero":
      if (!value) {
        error = "Selecciona un género";
      }
      break;

    case "ciudad":
      if (!value.trim()) {
        error = "La ciudad es obligatoria";
      }
      break;

    case "ocupacion":
      if (!value.trim()) {
        error = "La ocupación es obligatoria";
      }
      break;

    case "direccion":
      if (!value.trim()) {
        error = "La dirección es obligatoria";
      }
      break;

    case "disponibilidad":
      if (!value) {
        error = "Selecciona disponibilidad";
      }
      break;

    case "motivacion":
      if (!value.trim()) {
        error = "La motivación es obligatoria";
      } else if (value.trim().length < 20) {
        error = "Describe mejor tu motivación";
      }
      break;

    case "contacto_emergencia":
      if (!value.trim()) {
        error = "Contacto obligatorio";
      }
      break;

    default:
      break;
  }

  return error;
};

const handleChange = (e) => {

  const { name, value, type, checked } = e.target;

  let finalValue =
    type === "checkbox"
      ? checked
      : value;

  // =========================================
  // SOLO NÚMEROS
  // =========================================

  if (
    name === "telefono" ||
    name === "telefono_emergencia" ||
    name === "ci"
  ) {

    if (!/^\d*$/.test(finalValue)) {
      return;
    }
  }

  // =========================================
  // SOLO LETRAS
  // =========================================

  if (
    name === "nombre" ||
    name === "apellido" ||
    name === "ciudad" ||
    name === "contacto_emergencia" ||
    name === "ocupacion"
  ) {

    if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]*$/.test(finalValue)) {
      return;
    }
  }

  setFormDataState(prev => ({
    ...prev,
    [name]: finalValue
  }));

  setTouched(prev => ({
    ...prev,
    [name]: true
  }));

  const error =
    validateField(name, finalValue);

  setErrors(prev => ({
    ...prev,
    [name]: error
  }));
};

const handleImageChange = (e) => {

  const file = e.target.files[0];

  if (!file) return;

  if (!file.type.startsWith("image/")) {

    setFileErrors(prev => ({
      ...prev,
      profile: "Solo imágenes"
    }));

    return;
  }

  if (file.size > 5 * 1024 * 1024) {

    setFileErrors(prev => ({
      ...prev,
      profile: "Máximo 5MB"
    }));

    return;
  }

  setFileErrors(prev => ({
    ...prev,
    profile: ""
  }));

  setProfileImage(file);

  setPreviewImage(URL.createObjectURL(file));
};

const handleBlur = (e) => {

  const { name } = e.target;

  const error =
    validateField(name, formDataState[name]);

  setTouched(prev => ({
    ...prev,
    [name]: true
  }));

  setErrors(prev => ({
    ...prev,
    [name]: error
  }));
};

    const handleDocChange = (e) => {

      const file = e.target.files[0];

      if (!file) return;

      const isImage =
        file.type.startsWith("image/");

      const isPdf =
        file.type === "application/pdf";

      if (!isImage && !isPdf) {

        setFileErrors(prev => ({
          ...prev,
          document: "Solo imágenes o PDF"
        }));

        return;
      }

      if (file.size > 5 * 1024 * 1024) {

        setFileErrors(prev => ({
          ...prev,
          document: "Máximo 5MB"
        }));

        return;
      }

      setFileErrors(prev => ({
        ...prev,
        document: ""
      }));

      setDocumentFile(file);

      // =====================================
      // PREVIEW
      // =====================================

      if (isImage) {

        const imageUrl =
          URL.createObjectURL(file);

        setPreviewDoc(imageUrl);

      } else {

        setPreviewDoc(file.name);
      }
    };


const handleSubmit = async (e) => {

  e.preventDefault();

  setSubmitError("");
  setSubmitSuccess("");

  const newErrors = {};

  // =====================================
  // VALIDAR CAMPOS
  // =====================================

  Object.entries(formDataState).forEach(([key, value]) => {

    // ignorar booleans
    if (
      key === "accepted_terms" ||
      key === "accepted_verification"
    ) {
      return;
    }

    const error = validateField(key, value);

    if (error) {
      newErrors[key] = error;
    }
  });

  // =====================================
  // CHECKBOXES
  // =====================================

  if (!formDataState.accepted_terms) {
    newErrors.accepted_terms =
      "Debes aceptar los términos";
  }

  if (!formDataState.accepted_verification) {
    newErrors.accepted_verification =
      "Debes aceptar la verificación";
  }

  // =====================================
  // DOCUMENTO
  // =====================================

  if (!documentFile) {
    newErrors.document =
      "Debes subir tu carnet";
  }

  // =====================================
  // MOSTRAR ERRORES
  // =====================================

  if (Object.keys(newErrors).length > 0) {

    setErrors(newErrors);

    setTouched(
      Object.keys(formDataState).reduce((acc, key) => {
        acc[key] = true;
        return acc;
      }, {})
    );

    setSubmitError(
      "Completa correctamente el formulario"
    );

    console.log(newErrors);

    return;
  }

  try {

    const formData = new FormData();

    Object.entries(formDataState).forEach(([key, value]) => {
      formData.append(key, value);
    });

    if (profileImage) {
      formData.append(
        "foto_actual",
        profileImage
      );
    }

    formData.append(
      "carnet_identidad",
      documentFile
    );

    // DEBUG
    for (let pair of formData.entries()) {
      console.log(pair[0], pair[1]);
    }

    const res =
      await createVolunteerApplication(formData);

    console.log(res);

    setSubmitSuccess(
      "Solicitud enviada correctamente"
    );

    setHasPendingRequest(true);

  } catch (err) {

    console.error(err);

    if (err.response?.data) {

      console.log(err.response.data);

      setSubmitError(
        JSON.stringify(err.response.data)
      );

    } else {

      setSubmitError(
        "Error al enviar solicitud"
      );
    }
  }
};

    useEffect(() => {
      if (showModal) {
        document.body.style.overflow = "hidden";
      } else {
        document.body.style.overflow = "auto";
      }

      return () => {
        document.body.style.overflow = "auto";
      };
    }, [showModal]);

    useEffect(() => {
      const token = localStorage.getItem("token") || localStorage.getItem("access");
      const headers = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      fetch("http://localhost:8000/api/users/?role=Voluntario", { headers })
          .then(res => res.json())
          .then(data => {
            setVolunteers(Array.isArray(data) ? data : (data.results || []));
          })
          .catch(err => console.error("ERROR:", err));
      }, []);
            
      useEffect(() => {

        const token =
          localStorage.getItem("token") ||
          localStorage.getItem("access");

        if (!token) {
          setUser(null);
          setLoadingUser(false);
          return;
        }

        // =====================================
        // OBTENER USUARIO
        // =====================================

        fetch("http://localhost:8000/api/users/me/", {
          headers: {
            Authorization: `Bearer ${token}`
          }
        })
          .then(res => {
            if (!res.ok) {
              throw new Error("No autenticado");
            }

            return res.json();
          })
          .then(data => {
            setUser(data);
          })
          .catch(() => {
            setUser(null);
          });

        // =====================================
        // VALIDAR SI YA TIENE SOLICITUD
        // =====================================

        fetch(`${API_URL}/api/volunteer-applications/`, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        })
          .then(res => {
            if (!res.ok) {
              throw new Error("Error");
            }

            return res.json();
          })
          .then(data => {

            const hasActiveRequest = data.some(app =>
              ["pending", "under_review", "approved"]
                .includes(app.status?.toLowerCase())
            );

            setHasPendingRequest(hasActiveRequest);
          })
          .catch(err => {
            console.error(err);
          })
          .finally(() => {
            setLoadingUser(false);
          });

      }, []);



  const renderError = (field) => {

    if (!touched[field]) return null;
    if (!errors[field]) return null;

    return (
      <span className="error-text">
        {errors[field]}
      </span>
    );
  };

  return (
    <div className="volunteers-page">
      <InteractiveBackground />
      <Navbar />

      {/* HERO SIMPLE */}
      <motion.section
        className="volunteers-hero"
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="hero-text">
          <h1>Voluntarios</h1>
          <p>
            Personas comprometidas que están generando impacto en la comunidad.
          </p>
        </div>
      </motion.section>

      {/* LISTA DE VOLUNTARIOS */}
      <section className="volunteers-section">
        <h2>Lista de voluntarios</h2>

        <motion.div
          className="volunteers-grid"
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          variants={{
            hidden: {},
            visible: {
              transition: {
                staggerChildren: 0.15
              }
            }
          }}
        >
          {volunteers.length === 0 ? (
            <p>No hay voluntarios aún</p>
          ) : (
          volunteers.map((v, i) => (
            <Tilt
              key={v.id}
              glareEnable={true}
              glareMaxOpacity={0.3}
              scale={1.05}
              transitionSpeed={2500}
              tiltMaxAngleX={10}
              tiltMaxAngleY={10}
            >
              <motion.div
                className="volunteer-card"
                initial={{
                  opacity: 0,
                  scale: 0.5,
                  y: 50
                }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  y: 0
                }}
                whileHover={{
                  scale: 1.08,
                  rotate: 1
                }}
                whileTap={{
                  scale: 0.95
                }}
                transition={{
                  delay: Math.abs(i - centerIndex) * 0.1,
                  type: "spring",
                  stiffness: 120
                }}
              >
                <div className="card-glow"></div>

                  <img
                  src={
                      v.profile_image
                      ? `http://localhost:8000${v.profile_image}`
                      : `https://ui-avatars.com/api/?name=${v.username}`
                  }
                  alt={v.username}
                  />

                <h3>{v.username}</h3>
                <p>{v.email}</p>

                {v.profile && (
                  <span className="badge">
                    {v.profile.ciudad}, {v.profile.pais}
                  </span>
                )}
              </motion.div>
            </Tilt>
          ))
        )}
        </motion.div>
      </section>

      {/* CTA IGUAL QUE HOME */}
        <section className="volunteers-cta">
          <h2>¿Quieres unirte como voluntario?</h2>
          <p>Forma parte del cambio.</p>

          <button
            className="btn-primary"
            disabled={loadingUser || hasPendingRequest}

            onClick={() => {

              if (loadingUser) return;

              const token =
                localStorage.getItem("token") ||
                localStorage.getItem("access");

              if (!token) {
                navigate("/login");
                return;
              }

              if (hasPendingRequest) {
                setShowModal(true);
                return;
              }

              setShowModal(true);
            }}
          >
            {loadingUser
            ? "Cargando..."
            : hasPendingRequest
              ? "Solicitud pendiente"
              : "Convertirme en Voluntario"}
          </button>
        </section>

      {/* FOOTER */}
      <footer className="volunteers-footer">
        <div>
          <h3>Fundación Solidaria</h3>
          <p>Ayudando a comunidades vulnerables con tecnología.</p>
        </div>
      </footer>

      {showModal && (
        <div className="modal-overlay">
          <motion.div
            className="modal modern-modal"
            initial={{ opacity: 0, scale: 0.8, y: 50 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <button className="close-btn" onClick={() => setShowModal(false)}>
              <X size={20} />
            </button>

            {/* HEADER */}
            <div className="volunteer-modal-header">
              <img
              src={
                  user?.profile_image
                  ? `http://localhost:8000${user.profile_image}`
                  : `https://ui-avatars.com/api/?name=${user?.username}`
              }
              alt="perfil"
              />
              <div>
                <h2>{user?.username}</h2>
                <p>{user?.email}</p>
              </div>
            </div>

            {isVolunteer ? (
              <div className="modal-content">
                <h3>Perfil de voluntario</h3>

                <div className="info-grid">
                  <div>
                    <span>Ciudad</span>
                    <p>{user.profile?.ciudad || "-"}</p>
                  </div>

                  <div>
                    <span>País</span>
                    <p>{user.profile?.pais || "-"}</p>
                  </div>

                  <div>
                    <span>Horas disponibles</span>
                    <p>{user.profile?.available_hours_per_week || 0}</p>
                  </div>
                </div>
              </div>
            ): hasPendingRequest ? (
            <div className="request-success-container">

              <div className="success-check">
                <Check size={48} />
              </div>

              <h2>Solicitud enviada</h2>

              <p>
                Tu solicitud de voluntariado ya fue enviada y está
                pendiente de revisión por un administrador.
              </p>

              <div className="verification-badge">
                Estado:
                <span className="pending-badge">
                  {" "}Pendiente de revisión
                </span>
              </div>

            </div>) : (
              <form className="modal-form" onSubmit={handleSubmit}>
                <h3>Solicitud de voluntariado</h3>

                <p className="verification-text">
                  Tu solicitud será revisada por un administrador. 
                  Una vez aprobada, deberás presentarte físicamente 
                  en Fundación Unifranz para completar la verificación.
                </p>

                <div className="verification-badge">
                  Estado de solicitud:
                  <span className="pending-badge"> Pendiente de revisión</span>
                </div>

                <div className="form-grid">

                  {/* NOMBRES */}
                  <div className="form-group">
                    <label>Nombres</label>

                    <input
                      type="text"
                      name="nombre"
                      placeholder="Tus nombres"
                      value={formDataState.nombre}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    />

                    {renderError("nombre")}
                  </div>

                  {/* APELLIDOS */}
                  <div className="form-group">
                    <label>Apellidos</label>

                    <input
                      type="text"
                      name="apellido"
                      placeholder="Tus apellidos"
                      value={formDataState.apellido}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    />

                    {renderError("apellido")}
                  </div>

                  {/* CI */}
                  <div className="form-group">
                    <label>Carnet de identidad</label>

                    <input
                      type="text"
                      name="ci"
                      placeholder="Ej: 12345678"
                      value={formDataState.ci}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      maxLength={15}
                    />

                    {renderError("ci")}
                  </div>

                  {/* TELÉFONO */}
                  <div className="form-group">
                    <label>Teléfono</label>

                    <input
                      type="text"
                      name="telefono"
                      placeholder="77777777"
                      value={formDataState.telefono}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      maxLength={8}
                    />

                    {renderError("telefono")}
                  </div>

                  {/* FECHA NACIMIENTO */}
                  <div className="form-group">
                    <label>Fecha de nacimiento</label>

                    <input
                      type="date"
                      name="fecha_nacimiento"
                      value={formDataState.fecha_nacimiento}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      min="1930-01-01"
                      max={
                        new Date(
                          new Date().setFullYear(
                            new Date().getFullYear() - 16
                          )
                        )
                          .toISOString()
                          .split("T")[0]
                      }
                    />

                    {renderError("fecha_nacimiento")}
                  </div>

                  {/* GÉNERO */}
                  <div className="form-group">
                    <label>Género</label>

                    <select
                      name="genero"
                      value={formDataState.genero}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    >
                      <option value="">Seleccionar</option>
                      <option value="Masculino">Masculino</option>
                      <option value="Femenino">Femenino</option>
                      <option value="Otro">Otro</option>
                    </select>

                    {renderError("genero")}
                  </div>

                  {/* CIUDAD */}
                  <div className="form-group">
                    <label>Ciudad</label>

                    <input
                      type="text"
                      name="ciudad"
                      placeholder="Tu ciudad"
                      value={formDataState.ciudad}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    />

                    {renderError("ciudad")}
                  </div>

                  {/* OCUPACIÓN */}
                  <div className="form-group">
                    <label>Ocupación</label>

                    <input
                      type="text"
                      name="ocupacion"
                      placeholder="Ej: Estudiante"
                      value={formDataState.ocupacion}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    />

                    {renderError("ocupacion")}
                  </div>

                  {/* DIRECCIÓN */}
                  <div className="form-group full">
                    <label>Dirección</label>

                    <input
                      type="text"
                      name="direccion"
                      placeholder="Tu dirección"
                      value={formDataState.direccion}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    />

                    {renderError("direccion")}
                  </div>

                  {/* DISPONIBILIDAD */}
                  <div className="form-group full">
                    <label>Disponibilidad</label>

                    <select
                      name="disponibilidad"
                      value={formDataState.disponibilidad}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    >
                      <option value="">Seleccionar</option>
                      <option value="Mañana">Mañana</option>
                      <option value="Tarde">Tarde</option>
                      <option value="Noche">Noche</option>
                      <option value="Fines de semana">
                        Fines de semana
                      </option>
                    </select>

                    {renderError("disponibilidad")}
                  </div>

                  {/* EXPERIENCIA */}
                  <div className="form-group full">
                    <label>Experiencia en voluntariado</label>

                    <textarea
                      name="experiencia"
                      rows="3"
                      placeholder="Cuéntanos si ya realizaste voluntariado antes..."
                      value={formDataState.experiencia}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    />

                    {renderError("experiencia")}
                  </div>

                  {/* MOTIVACIÓN */}
                  <div className="form-group full">
                    <label>¿Por qué deseas ser voluntario?</label>

                    <textarea
                      name="motivacion"
                      rows="4"
                      placeholder="Escribe tu motivación..."
                      value={formDataState.motivacion}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    />

                    {renderError("motivacion")}
                  </div>

                  {/* CONTACTO EMERGENCIA */}
                  <div className="form-group">
                    <label>Contacto de emergencia</label>

                    <input
                      type="text"
                      name="contacto_emergencia"
                      placeholder="Nombre completo"
                      value={formDataState.contacto_emergencia}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    />

                    {renderError("contacto_emergencia")}
                  </div>

                  {/* TELÉFONO EMERGENCIA */}
                  <div className="form-group">
                    <label>Teléfono de emergencia</label>

                    <input
                      type="text"
                      name="telefono_emergencia"
                      placeholder="77777777"
                      value={formDataState.telefono_emergencia}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      maxLength={8}
                    />

                    {renderError("telefono_emergencia")}
                  </div>

                  {/* ALERGIAS */}
                  <div className="form-group full">
                    <label>Alergias o condiciones médicas</label>

                    <textarea
                      name="salud"
                      rows="2"
                      placeholder="Opcional"
                      value={formDataState.salud}
                      onChange={handleChange}
                      onBlur={handleBlur}
                    />

                    {renderError("salud")}
                  </div>

                </div>

                {/* SUBIDAS */}
                <div className="upload-section">

                  {/* FOTO PERFIL */}
                  <label className="upload-box">
                    {previewImage ? (
                      <img
                        src={previewImage}
                        className="preview-img"
                        alt=""
                      />
                      
                    ) : (
                      "Fotografía actual"
                    )}
                    {
                      fileErrors.profile && (
                        <span className="error-text">
                          {fileErrors.profile}
                        </span>
                      )
                    }
                    <input
                      type="file"
                      hidden
                      accept="image/*"
                      onChange={handleImageChange}
                    />
                  </label>

                  {/* DOCUMENTO */}
                  <label className="upload-box">

                    {previewDoc ? (

                      typeof previewDoc === "string" &&
                      previewDoc.startsWith("blob:")
                        ? (
                          <img
                            src={previewDoc}
                            className="preview-img"
                            alt="Carnet"
                          />
                        )
                        : (
                          <span className="file-name">
                            {previewDoc}
                          </span>
                        )

                    ) : (
                      "Fotografía de carnet"
                    )}

                    <input
                      type="file"
                      hidden
                      accept="image/*,.pdf"
                      onChange={handleDocChange}
                    />

                  </label>

                  {
                    fileErrors.document && (
                      <span className="error-text">
                        {fileErrors.document}
                      </span>
                    )
                  }
                </div>

                {/* CHECKBOXES */}
                <div className="checkbox-section">

                  <label className="checkbox-item">
                    <input
                      type="checkbox"
                      name="accepted_terms"
                      checked={formDataState.accepted_terms || false}
                      onChange={(e) =>
                        setFormDataState(prev => ({
                          ...prev,
                          accepted_terms: e.target.checked
                        }))
                      }
                    />

                    Confirmo que la información proporcionada es real.
                  </label>

                  <label className="checkbox-item">
                    <input
                      type="checkbox"
                      name="accepted_verification"
                      checked={
                        formDataState.accepted_verification || false
                      }
                      onChange={(e) =>
                        setFormDataState(prev => ({
                          ...prev,
                          accepted_verification: e.target.checked
                        }))
                      }
                    />

                    Acepto asistir presencialmente a Fundación Unifranz
                    para completar la verificación.
                  </label>

                </div>
                {
                  submitError && (
                    <span className="error-text">
                      {submitError}
                    </span>
                  )
                }

                {
                  submitSuccess && (
                    <span className="success-text">
                      {submitSuccess}
                    </span>
                  )
                }

                <button type="submit" className="btn-primary submit-btn">
                  Enviar solicitud
                </button>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
}
export default Volunteers;