
import {
  useEffect,
  useState
} from "react";


import {
  approveVolunteerApplication,
  rejectVolunteerApplication,
  updateUserProfile
} from "../../services/volunteerService";

import {
  Calendar,
  Clock,
  MapPin,
  User,
  CheckCircle,
  XCircle,
  Eye,
  X,
  FileText,
  Phone,
  MapPinned
} from "lucide-react";

import { motion, AnimatePresence } from "framer-motion";

import {
  Sparkles,
  BadgeCheck,
  ShieldCheck
} from "lucide-react";

import Sidebar from "../Sidebar";
import "./VolunteerInterviews.css";
import "../Users.css"; // Heredamos los estilos premium
import api from "../../services/api";
import LocationPicker from "../LocationPicker";


function VolunteerInterviews() {

  const [interviews, setInterviews] =
    useState([]);
    
  const [loadingAction, setLoadingAction] =
    useState(null);

  const [removingCard, setRemovingCard] =
    useState(null);

  const [selectedApplication, setSelectedApplication] =
    useState(null);

  const [showModal, setShowModal] =
    useState(false);

  const [showProfileModal, setShowProfileModal] =
    useState(false);

  const [savingProfile, setSavingProfile] =
    useState(false);

  const [profileCompleted, setProfileCompleted] =
    useState(false);

  const [shakeApprove, setShakeApprove] =
    useState(false);
    
  const [availableSkills, setAvailableSkills] =
    useState([]);

  const [profileForm, setProfileForm] =
    useState({
      telefono: "",
      direccion: "",
      bio: "",
      ciudad: "",
      pais: "",
      available_hours_per_week: "",
      max_distance_km: "",
      experience_level: 1,
      is_available: true,
      skills: [],
      lat: "",
      lng: ""
    });
    
  const [selectedInterviewId, setSelectedInterviewId] =
    useState(null);
    
  // =====================================================
  // NOTIFICATIONS
  // ============================================
  const [notification, setNotification] =
    useState({
      show: false,
      type: "success",
      message: ""
    });
    
  const showNotification = (
    message,
    type = "success"
  ) => {

    setNotification({
      show: true,
      type,
      message
    });

    setTimeout(() => {

      setNotification((prev) => ({
        ...prev,
        show: false
      }));

    }, 3500);
  };
  // ============================================
  // LOAD
  // ============================================

  const loadSkills = async () => {
  try {

    const res =
      await api.get("/skills/");

    setAvailableSkills(res.data);

  } catch (err) {

    console.error(err);
  }
};

  const loadInterviews = async () => {

    try {

      const res = await api.get(
        "/volunteer-interviews/"
      );

      setInterviews(res.data);

    } catch (err) {

      console.error(err);

    }
  };

    useEffect(() => {
      loadInterviews();
      loadSkills();
    }, []);

    // ============================================
    // APPROVE
    // ============================================

    const handleApprove = async (
      applicationId,
      interviewId
    ) => {

      if (!profileCompleted) {

        setShakeApprove(true);

        setTimeout(() => {
          setShakeApprove(false);
        }, 600);

        showNotification(
          "Debes completar el perfil del voluntario antes de aprobarlo",
          "warning"
        );

        return;
      }

      try {

        setLoadingAction(interviewId);

        await approveVolunteerApplication(
          applicationId
        );

        setRemovingCard(interviewId);

        setShowModal(false);

        setTimeout(() => {

          setInterviews((prev) =>
            prev.filter(
              (item) =>
                item.id !== interviewId
            )
          );

        }, 400);

      } catch (err) {

        console.error(err);

        showNotification(
          "Error al aprobar voluntario",
          "error"
        );

      } finally {

        setLoadingAction(null);
      }
    };

    // ============================================
    // REJECT
    // ============================================
    const handleReject = async (
      applicationId,
      interviewId
    ) => {

      const reason = prompt(
        "Motivo del rechazo"
      );
      if (!reason) return;
      try {
        setLoadingAction(interviewId);
        await rejectVolunteerApplication(
          applicationId,
          reason
        );
        setRemovingCard(interviewId);
        setTimeout(() => {
          setInterviews((prev) =>
            prev.filter(
              (item) =>
                item.id !== interviewId
            )
          );
        }, 400);
      } catch (err) {
        console.error(err);
        showNotification(
          "Error al rechazar voluntario",
          "error"
        );

      } finally {
        setLoadingAction(null);
      }
    };

    // ============================================
    // OPEN PROFILE FORM
    // ============================================
    const openProfileForm = () => {

      const existingProfile =
        selectedApplication?.user_profile;

      setProfileCompleted(
        !!existingProfile
      );

      setProfileForm({

        telefono:
          selectedApplication?.telefono || "",

        direccion:
          existingProfile?.direccion || "",

        bio:
          existingProfile?.bio ||
          selectedApplication?.motivacion ||
          "",

        ciudad:
          existingProfile?.ciudad ||
          selectedApplication?.ciudad ||
          "",

        pais:
          existingProfile?.pais || "Bolivia",

        available_hours_per_week:
          existingProfile?.available_hours_per_week || "",

        max_distance_km:
          existingProfile?.max_distance_km || 10,

        experience_level:
          existingProfile?.experience_level || 1,

        is_available:
          existingProfile?.is_available ?? true,

        lat:
          existingProfile?.lat || "",

        lng:
          existingProfile?.lng || "",

        skills:
          selectedApplication?.skills?.map(
            (s) => ({
              skill: s.skill,
              level: s.level,
              years_experience:
                s.years_experience || 0,
              is_certified:
                s.is_certified || false
            })
          ) || []
      });
      setShowProfileModal(true);
    };

    // ============================================
    // HANDLE INPUT
    // ============================================
    const handleProfileChange = (e) => {
      const {
        name,
        value,
        type,
        checked
      } = e.target;

      setProfileForm((prev) => ({
        ...prev,
        [name]:
          type === "checkbox"
            ? checked
            : value
      }));
    };


    const addSkill = () => {

      setProfileForm((prev) => ({
        ...prev,
        skills: [
          ...prev.skills,
          {
            skill: "",
            level: 50,
            years_experience: 0,
            is_certified: false
          }
        ]
      }));
    };

    const removeSkill = (index) => {

      setProfileForm((prev) => ({
        ...prev,
        skills: prev.skills.filter(
          (_, i) => i !== index
        )
      }));
    };

    const handleSkillChange = (
      index,
      field,
      value
    ) => {

      setProfileForm((prev) => {

        const updatedSkills =
          [...prev.skills];

        updatedSkills[index] = {
          ...updatedSkills[index],
          [field]: value
        };

        return {
          ...prev,
          skills: updatedSkills
        };
      });
    };

    // ============================================
    // SAVE PROFILE
    // ============================================
    const handleSaveProfile = async () => {
      try {
        setSavingProfile(true);
        await updateUserProfile(
          selectedApplication.user_id,
          {

            telefono:
              profileForm.telefono,

            direccion:
              profileForm.direccion,

            bio:
              profileForm.bio,

            skills:
              profileForm.skills,

            profile: {

              ciudad:
                profileForm.ciudad,

              pais:
                profileForm.pais,

              available_hours_per_week:
                Number(
                  profileForm.available_hours_per_week
                ),

              max_distance_km:
                Number(
                  profileForm.max_distance_km
                ),

              experience_level:
                Number(
                  profileForm.experience_level
                ),

              is_available:
                profileForm.is_available,
              
              lat: profileForm.lat,
              lng: profileForm.lng
            }
          }
        );
        showNotification(
          "Perfil guardado correctamente",
          "success"
        );
        setShowProfileModal(false);
        setProfileCompleted(true);
      } catch (err) {
        console.error(err);
        showNotification(
          "Error al guardar perfil",
          "error"
        );
      } finally {
        setSavingProfile(false);
      }
    };

  return (
    <div className="layout">
      <Sidebar />
      <div className="users-container">
        {/* HEADER */}
        <div className="users-header">
          <div>
            <h1>
              Entrevistas de voluntarios
            </h1>
            <p className="subtitle">
              Gestión de entrevistas y
              verificaciones
            </p>
          </div>
        </div>

        {/* LIST */}
        <div className="interviews-grid">
          {
            interviews
            .filter(
              (item) =>
                item.status === "scheduled"
            )
            .map((item) => (
              <div
                key={item.id}
                className={`
                  interview-card
                  ${
                    removingCard === item.id
                      ? "card-removing"
                      : ""
                  }
                `}
              >

                {/* TOP */}
                <div className="interview-top">
                  <div className="interview-user">
                    <div className="user-avatar">
                      <User size={18} />
                    </div>
                    <div>
                      <strong>
                        {
                          item.volunteer_name
                        }
                      </strong>
                      <span>
                        {
                          item.volunteer_email
                        }
                      </span>
                    </div>
                  </div>
                </div>

                {/* INFO */}
                <div className="interview-info">
                  <div className="info-row">
                    <Calendar size={16} />
                    <span>
                      {
                        item.interview_date
                      }
                    </span>

                  </div>
                  <div className="info-row">
                    <Clock size={16} />
                    <span>
                      {
                        item.interview_time
                      }
                    </span>
                  </div>
                  <div className="info-row">
                    <MapPin size={16} />
                    <span>
                      {
                        item.location
                      }
                    </span>
                  </div>
                </div>

                {/* NOTES */}
                {
                  item.notes && (

                    <div className="interview-notes">

                      <strong>
                        Indicaciones:
                      </strong>

                      <p>
                        {item.notes}
                      </p>

                    </div>
                  )
                }

                {/* ACTIONS */}
                {
                item.status === "scheduled" && (

                    <div className="interview-actions">

                    <button
                      className="info-btn"
                      onClick={() => {

                        setSelectedApplication(
                          item.volunteer_application
                        );

                        setSelectedInterviewId(
                          item.id
                        );

                        setShowModal(true);
                      }}
                    >
                      <Eye size={16} />
                      Información
                    </button>

                    <button
                        className="reject-btn"
                        disabled={
                          loadingAction === item.id
                        }
                        onClick={() =>
                          handleReject(
                            item.volunteer_application_id,
                            item.id
                          )
                        }
                    >
                        <XCircle size={16} />
                        Rechazar
                    </button>

                    </div>
                )
                }
              </div>
            ))
          }
        </div>
          <AnimatePresence>
          {
            showModal &&
              selectedApplication && (

                <motion.div
                  className="modal-overlay"
                  initial={{
                    opacity: 0
                  }}
                  animate={{
                    opacity: 1
                  }}
                  exit={{
                    opacity: 0
                  }}
                >

                  <motion.div
                    className="application-modal"
                    initial={{
                      scale: 0.85,
                      opacity: 0,
                      y: 30
                    }}
                    animate={{
                      scale: 1,
                      opacity: 1,
                      y: 0
                    }}
                    exit={{
                      scale: 0.9,
                      opacity: 0
                    }}
                    transition={{
                      duration: 0.25
                    }}
                  >

                    {/* CLOSE */}
                    <button
                      className="modal-close"
                      onClick={() =>
                        setShowModal(false)
                      }
                    >
                      <X size={20} />
                    </button>

                    <h2 className="modal-title">
                      Información del voluntario
                    </h2>

                    {/* FOTO */}
                    {
                      selectedApplication.foto_actual && (
                        <img
                          src={
                            selectedApplication.foto_actual
                          }
                          alt=""
                          className="volunteer-photo"
                        />
                      )
                    }

                    {/* GRID */}
                    <div className="modal-grid">

                      <div className="modal-card">
                        <strong>
                          Nombre
                        </strong>

                        <p>
                          {
                            selectedApplication.nombre
                          }{" "}
                          {
                            selectedApplication.apellido
                          }
                        </p>
                      </div>

                      <div className="modal-card">
                        <strong>
                          Correo
                        </strong>

                        <p>
                          {
                            selectedApplication.user_email
                          }
                        </p>
                      </div>

                      <div className="modal-card">
                        <strong>
                          CI
                        </strong>

                        <p>
                          {
                            selectedApplication.ci
                          }
                        </p>
                      </div>

                      <div className="modal-card">
                        <strong>
                          Teléfono
                        </strong>

                        <p>
                          {
                            selectedApplication.telefono
                          }
                        </p>
                      </div>

                      <div className="modal-card">
                        <strong>
                          Ciudad
                        </strong>

                        <p>
                          {
                            selectedApplication.ciudad
                          }
                        </p>
                      </div>

                      <div className="modal-card">
                        <strong>
                          Ocupación
                        </strong>

                        <p>
                          {
                            selectedApplication.ocupacion
                          }
                        </p>
                      </div>

                      <div className="modal-card">
                        <strong>
                          Disponibilidad
                        </strong>

                        <p>
                          {
                            selectedApplication.disponibilidad
                          }
                        </p>
                      </div>
                      <div className="modal-card">
                        <strong>
                          Género
                        </strong>

                        <p>
                          {
                            selectedApplication.genero
                          }
                        </p>
                      </div>
                    </div>

                    {/* MOTIVACION */}
                    <div className="modal-section">
                      <h3>
                        Motivación
                      </h3>
                      <p>
                        {
                          selectedApplication.motivacion
                        }
                      </p>
                    </div>

                    {/* EXPERIENCIA */}
                    <div className="modal-section">
                      <h3>
                        Experiencia
                      </h3>

                      <p>
                        {
                          selectedApplication.experiencia
                        }
                      </p>
                    </div>

                    {/* DOCUMENTO */}
                    <div className="document-actions">
                      {
                        selectedApplication.carnet_identidad && (
                          <a
                            href={
                              selectedApplication
                              .carnet_identidad
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="document-btn"
                          >
                            <FileText size={18} />
                            Ver carnet identidad
                          </a>
                        )
                      }
                      <button
                        className="fill-profile-btn"
                        onClick={openProfileForm}
                      >
                        <User size={18} />
                        Llenar formulario
                      </button>
                    </div>

                    {/* ACTIONS */}
                    <div className="modal-actions">
                      <motion.button
                        whileHover={{
                          scale: profileCompleted ? 1.03 : 1
                        }}

                        whileTap={{
                          scale: profileCompleted ? 0.97 : 1
                        }}

                        animate={
                          shakeApprove
                            ? {
                                x: [-6, 6, -6, 6, 0]
                              }
                            : {}
                        }

                        className={`
                          approve-btn
                          ${
                            !profileCompleted
                              ? "approve-disabled"
                              : ""
                          }
                        `}

                        disabled={
                          loadingAction ===
                          selectedApplication.id
                        }

                        onClick={() =>
                          handleApprove(
                            selectedApplication.id,
                            selectedInterviewId
                          )
                        }
                      >
                        <CheckCircle size={16} />

                        {
                          profileCompleted
                            ? "Aprobar voluntario"
                            : "Completa el perfil primero"
                        }
                      </motion.button>
                      <button
                        className="reject-btn"
                        disabled={
                          loadingAction ===
                          selectedApplication.id
                        }
                        onClick={() =>
                        handleReject(
                          selectedApplication.id,
                          selectedInterviewId
                        )
                        }
                      >
                        <XCircle size={16} />
                        Rechazar
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )
          }
          </AnimatePresence>
          
          {
          showProfileModal && (
            <div className="modal-overlay">
              <div className="application-modal">
                <button
                  className="modal-close"
                  onClick={() =>
                    setShowProfileModal(false)
                  }
                >
                  <X size={20} />
                </button>

                <div
                  className={
                    profileCompleted
                      ? "profile-status success"
                      : "profile-status pending"
                  }
                >
                  {
                    profileCompleted
                      ? <BadgeCheck size={18} />
                      : <ShieldCheck size={18} />
                  }
                  <span>
                    {
                      profileCompleted
                        ? "Perfil completado"
                        : "Perfil pendiente"
                    }
                  </span>
                </div>

                <div className="modal-grid">
                  <div className="modal-card">
                    <strong>Teléfono</strong>
                    <input
                      type="text"
                      name="telefono"
                      value={profileForm.telefono}
                      onChange={handleProfileChange}
                    />
                  </div>

                  <div className="modal-card">
                    <strong>Dirección</strong>
                    <input
                      type="text"
                      name="direccion"
                      value={profileForm.direccion}
                      onChange={handleProfileChange}
                    />
                  </div>

                  <div className="modal-card" style={{ gridColumn: "1 / -1" }}>
                    <strong>Ubicación (Mapa)</strong>
                    <LocationPicker 
                      lat={profileForm.lat} 
                      lng={profileForm.lng} 
                      onChange={(location) => {
                        setProfileForm(prev => ({
                          ...prev,
                          lat: location.lat,
                          lng: location.lng,
                          ...(location.ciudad && { ciudad: location.ciudad }),
                          ...(location.direccion && { direccion: location.direccion })
                        }));
                      }} 
                    />
                  </div>

                  <div className="modal-card">
                    <strong>Latitud</strong>
                    <input
                      type="text"
                      name="lat"
                      value={profileForm.lat || ""}
                      onChange={handleProfileChange}
                    />
                  </div>

                  <div className="modal-card">
                    <strong>Longitud</strong>
                    <input
                      type="text"
                      name="lng"
                      value={profileForm.lng || ""}
                      onChange={handleProfileChange}
                    />
                  </div>

                  <div className="modal-card">
                    <strong>Ciudad</strong>
                    <input
                      type="text"
                      name="ciudad"
                      value={profileForm.ciudad}
                      onChange={handleProfileChange}
                    />
                  </div>

                  <div className="modal-card">
                    <strong>País</strong>
                    <input
                      type="text"
                      name="pais"
                      value={profileForm.pais}
                      onChange={handleProfileChange}
                    />
                  </div>

                  <div className="modal-card">
                    <strong>
                      Horas disponibles
                    </strong>

                    <input
                      type="number"
                      name="available_hours_per_week"
                      value={
                        profileForm.available_hours_per_week
                      }
                      onChange={handleProfileChange}
                    />
                  </div>

                  <div className="modal-card">
                    <strong>
                      Distancia máxima KM
                    </strong>

                    <input
                      type="number"
                      name="max_distance_km"
                      value={
                        profileForm.max_distance_km
                      }
                      onChange={handleProfileChange}
                    />
                  </div>

                  <div className="modal-card">
                    <strong>
                      Nivel experiencia
                    </strong>

                    <select
                      name="experience_level"
                      value={
                        profileForm.experience_level
                      }
                      onChange={handleProfileChange}
                    >
                      <option value={1}>1</option>
                      <option value={2}>2</option>
                      <option value={3}>3</option>
                      <option value={4}>4</option>
                      <option value={5}>5</option>
                    </select>
                  </div>
                </div>

                <div className="modal-section">
                  <h3>Biografía</h3>
                  <textarea
                    name="bio"
                    rows="5"
                    value={profileForm.bio}
                    onChange={handleProfileChange}
                  />
                </div>

                <div className="modal-section">
                  <div className="skills-header">
                    <h3>
                      Habilidades
                    </h3>

                    <button
                      type="button"
                      className="add-skill-btn"
                      onClick={addSkill}
                    >
                      + Agregar skill
                    </button>
                  </div>

                  {
                    profileForm.skills.map(
                      (skillItem, index) => (

                      <div
                        key={index}
                        className="skill-card"
                      >

                        {/* SKILL */}
                        <div className="modal-card">

                          <strong>
                            Skill
                          </strong>

                          <select
                            value={skillItem.skill}
                            onChange={(e) =>
                              handleSkillChange(
                                index,
                                "skill",
                                e.target.value
                              )
                            }
                          >

                            <option value="">
                              Seleccionar
                            </option>

                            {
                              availableSkills.map(
                                (skill) => (
                                  <option
                                    key={skill.id}
                                    value={skill.id}
                                  >
                                    {skill.name}
                                  </option>
                                )
                              )
                            }
                          </select>
                        </div>

                        {/* NIVEL */}
                        <div className="modal-card">
                          <strong>
                            Nivel
                          </strong>

                          <input
                            type="range"
                            min="0"
                            max="100"
                            value={skillItem.level}
                            onChange={(e) =>
                              handleSkillChange(
                                index,
                                "level",
                                Number(
                                  e.target.value
                                )
                              )
                            }
                          />

                          <span>
                            {skillItem.level}%
                          </span>

                        </div>

                        {/* AÑOS */}
                        <div className="modal-card">

                          <strong>
                            Años experiencia
                          </strong>

                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={
                              skillItem.years_experience
                            }
                            onChange={(e) =>
                              handleSkillChange(
                                index,
                                "years_experience",
                                Number(
                                  e.target.value
                                )
                              )
                            }
                          />

                        </div>

                        {/* CERTIFICADO */}
                        <div className="modal-card">

                          <strong>
                            Certificado
                          </strong>

                          <input
                            type="checkbox"
                            checked={
                              skillItem.is_certified
                            }
                            onChange={(e) =>
                              handleSkillChange(
                                index,
                                "is_certified",
                                e.target.checked
                              )
                            }
                          />

                        </div>

                        {/* REMOVE */}
                        <button
                          className="reject-btn"
                          type="button"
                          onClick={() =>
                            removeSkill(index)
                          }
                        >
                          <X size={16} />
                          Eliminar
                        </button>
                      </div>
                    ))
                  }
                </div>

                <div className="modal-actions">
                  <motion.button
                    whileHover={{
                      scale: 1.03
                    }}
                    whileTap={{
                      scale: 0.97
                    }}

                    className="approve-btn"
                    disabled={savingProfile}
                    onClick={handleSaveProfile}
                  >
                    {
                      savingProfile
                        ? "Guardando..."
                        : "Guardar perfil"
                    }
                  </motion.button>
                </div>
              </div>
            </div>
            )
          }

          <AnimatePresence>
          {
            notification.show && (

              <motion.div
                className={`
                  notification-toast
                  ${notification.type}
                `}
                initial={{
                  opacity: 0,
                  y: -40,
                  scale: 0.9
                }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1
                }}
                exit={{
                  opacity: 0,
                  y: -30,
                  scale: 0.9
                }}
                transition={{
                  duration: 0.25
                }}
              >

                {
                  notification.type === "success"
                    ? <CheckCircle size={20} />
                    : notification.type === "error"
                    ? <XCircle size={20} />
                    : <ShieldCheck size={20} />
                }

                <span>
                  {notification.message}
                </span>
              </motion.div>
            )
          }
          </AnimatePresence>
      </div>
    </div>
  );
}
export default VolunteerInterviews;