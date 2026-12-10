import React, { useEffect, useState } from "react";
import {
  Users,
  MapPin,
  Heart,
  HandHelping,
  Globe,
  Search,
  Filter,
  SlidersHorizontal,
  Calendar,
  X,
  Sparkles,
  Info,
  DollarSign,
  CheckCircle,
  AlertCircle,
  ChevronRight,
  Target
} from "lucide-react";
import { Link } from "react-router-dom";
import Navbar from "../../components/Navbar";
import InteractiveBackground from "../../components/InteractiveBackground";
import { getCampaigns, getCampaignActivities, applyToActivity } from "../../services/campaignService";
import "./ExploreCampaigns.css";
import GlobeMap from "../../components/GlobeMap";

function ExploreCampaigns() {
  const [campaigns, setCampaigns] = useState([]);
  const [filteredCampaigns, setFilteredCampaigns] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState("campaigns");

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedCity, setSelectedCity] = useState("all");
  const [sortBy, setSortBy] = useState("default"); // default | progress | goal | volunteers | recent

  // Modal & Activities Detail
  const [selectedCampaign, setSelectedCampaign] = useState(null);
  const [activities, setActivities] = useState([]);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [toast, setToast] = useState(null);

  // AI Recommender State
  const [isAiActive, setIsAiActive] = useState(false);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);

  // Authentication & Permissions
  const token = localStorage.getItem("token");
  let permissions = [];
  try {
    permissions = JSON.parse(localStorage.getItem("userPermissions") || "[]");
  } catch (e) {
    permissions = [];
  }
  const canParticipate = permissions.includes("participate_activities");

  const [userData, setUserData] = useState(null);

  useEffect(() => {
    loadCampaigns();
    try {
      const ud = JSON.parse(localStorage.getItem("userData"));
      setUserData(ud);
    } catch(e) {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    applyFilters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaigns, searchQuery, selectedCategory, selectedCity, sortBy, isAiActive]);

  const showToast = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadCampaigns = async () => {
    setIsLoading(true);
    try {
      const res = await getCampaigns();
      let data = res.data;
      data = Array.isArray(data) ? data : data.results || [];

      const visible = data.filter(
        (c) => c.status === "active" && c.is_public
      );

      // Sort initially by priority
      const sorted = [...visible].sort((a, b) => b.priority - a.priority);
      setCampaigns(sorted);
    } catch (error) {
      console.error("Error cargando campañas", error);
      showToast("Error al cargar campañas de la base de datos", "error");
    } finally {
      setIsLoading(false);
    }
  };

  const loadActivities = async (campaignId) => {
    setActivitiesLoading(true);
    try {
      const res = await getCampaignActivities(campaignId);
      let data = res.data;
      data = Array.isArray(data) ? data : data.results || [];
      setActivities(data);
    } catch (error) {
      console.error("Error cargando actividades", error);
    } finally {
      setActivitiesLoading(false);
    }
  };

  const handleOpenDetail = (campaign) => {
    setSelectedCampaign(campaign);
    loadActivities(campaign.id);
  };

  const handleApplyActivity = async (activityId) => {
    if (!token) {
      showToast("Debes iniciar sesión para participar en actividades", "error");
      return;
    }
    if (!canParticipate) {
      showToast("No tienes el permiso necesario ('participate_activities') para participar", "error");
      return;
    }
    try {
      await applyToActivity(activityId);
      showToast("¡Te has postulado con éxito a la actividad!", "success");
      // Refresh activities list
      if (selectedCampaign) {
        loadActivities(selectedCampaign.id);
      }
    } catch (error) {
      if (error.response?.data?.error) {
        showToast(error.response.data.error, "error");
      } else if (error.response?.data?.message) {
        showToast(error.response.data.message, "error");
      } else {
        showToast("Error al postularte a la actividad. Inténtalo de nuevo.", "error");
      }
    }
  };

  const applyFilters = () => {
    let result = [...campaigns];

    // Search query
    if (searchQuery.trim() !== "") {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        (c) =>
          c.title.toLowerCase().includes(query) ||
          (c.description && c.description.toLowerCase().includes(query)) ||
          (c.city && c.city.toLowerCase().includes(query))
      );
    }

    // Category filter
    if (selectedCategory !== "all") {
      result = result.filter(
        (c) => c.category && c.category.toLowerCase() === selectedCategory.toLowerCase()
      );
    }

    // City filter
    if (selectedCity !== "all") {
      result = result.filter(
        (c) => c.city && c.city.toLowerCase() === selectedCity.toLowerCase()
      );
    }

    // Sorting
    if (sortBy === "progress") {
      result.sort((a, b) => {
        const progA = a.goal_amount ? (a.collected_amount / a.goal_amount) * 100 : 0;
        const progB = b.goal_amount ? (b.collected_amount / b.goal_amount) * 100 : 0;
        return progB - progA;
      });
    } else if (sortBy === "goal") {
      result.sort((a, b) => (parseFloat(b.goal_amount) || 0) - (parseFloat(a.goal_amount) || 0));
    } else if (sortBy === "volunteers") {
      result.sort((a, b) => (b.total_volunteers || 0) - (a.total_volunteers || 0));
    } else if (sortBy === "recent") {
      result.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    } else if (sortBy === "default") {
      result.sort((a, b) => b.priority - a.priority);
    }

    if (isAiActive && userData) {
      result.sort((a, b) => (b.aiMatchScore || 0) - (a.aiMatchScore || 0));
    }

    setFilteredCampaigns(result);
  };

  const handleAiRecommend = () => {
    if (isAiActive) {
      setIsAiActive(false);
      
      const reset = campaigns.map(c => {
        const { aiMatchScore, ...rest } = c;
        return rest;
      });
      setCampaigns(reset);
      return;
    }

    setAiAnalyzing(true);
    
    // Simulate AI processing delay
    setTimeout(() => {
      let userCity = userData?.ciudad || "";
      const isBolivia = userCity.toLowerCase() === "bolivia" || userCity === "";

      const evaluatedCampaigns = campaigns.map(c => {
        let score = 50; 
        
        // Location Match (Heuristic)
        if (c.city && userCity && !isBolivia && c.city.toLowerCase() === userCity.toLowerCase()) {
          score += 40;
        } else if (c.city && userCity && !isBolivia) {
          score -= 10;
        }

        // Add some random variation to simulate complex matching
        score += Math.floor(Math.random() * 10);
        score = Math.min(score, 99); // Max 99%
        
        return {
          ...c,
          aiMatchScore: score
        };
      });

      setCampaigns(evaluatedCampaigns);
      setIsAiActive(true);
      setAiAnalyzing(false);
      showToast("Agente Inteligente aplicó el ordenamiento por compatibilidad", "success");
    }, 1500);
  };

  // Extract unique categories & cities dynamically
  const uniqueCategories = Array.from(
    new Set(
      campaigns
        .map((c) => c.category)
        .filter((cat) => cat && cat.trim() !== "")
    )
  ).sort();

  const uniqueCities = Array.from(
    new Set(
      campaigns
        .map((c) => c.city)
        .filter((city) => city && city.trim() !== "")
    )
  ).sort();

  // Determine hero campaign: The featured campaign matching current sorting/filters (or first overall if no filters active)
  const isFiltering = searchQuery !== "" || selectedCategory !== "all" || selectedCity !== "all";
  const heroCampaign = !isFiltering && filteredCampaigns.length > 0 ? filteredCampaigns[0] : null;
  const remainingCampaigns = heroCampaign ? filteredCampaigns.slice(1) : filteredCampaigns;

  // Stats summary counts
  const totalCampaigns = campaigns.length;
  const totalVolunteersCount = campaigns.reduce((acc, curr) => acc + (curr.total_volunteers || 0), 0);
  const totalCollectedFunds = campaigns.reduce((acc, curr) => acc + (parseFloat(curr.collected_amount) || 0), 0);

  return (
    <div className="explore">
      <InteractiveBackground />
      <Navbar />

      {/* 🔥 HERO SIEMPRE VISIBLE CUANDO NO HAY FILTROS ACTIVOS */}
      {heroCampaign && (
        <section
          className="hero animate-fade-in"
          style={{
            backgroundImage: `linear-gradient(to right, rgba(0,0,0,0.85) 40%, rgba(0,0,0,0.3)), url(${heroCampaign.image || "/default.jpg"})`,
          }}
        >
          <div className="hero-content glass-hero-card">
            <span className="badge-highlight pulse-badge">
              <Sparkles size={13} style={{ marginRight: 5 }} />
              Campaña Destacada
            </span>

            <h1>{heroCampaign.title}</h1>
            <p className="hero-description">{heroCampaign.description?.slice(0, 180)}...</p>

            <div className="hero-progress-container">
              <div className="hero-progress-labels">
                <span>Progreso de Recaudación</span>
                <span className="percentage">
                  {Math.round(heroCampaign.goal_amount ? (heroCampaign.collected_amount / heroCampaign.goal_amount) * 100 : 0)}%
                </span>
              </div>
              <div className="hero-progress-bar">
                <div
                  className="hero-progress-fill"
                  style={{
                    width: `${Math.min(heroCampaign.goal_amount ? (heroCampaign.collected_amount / heroCampaign.goal_amount) * 100 : 0, 100)}%`
                  }}
                />
              </div>
              <div className="hero-progress-details">
                <span>Recaudado: <strong>Bs {heroCampaign.collected_amount}</strong></span>
                <span>Meta: <strong>Bs {heroCampaign.goal_amount || 0}</strong></span>
              </div>
            </div>

            <div className="hero-info">
              <span>
                <MapPin size={16} /> {heroCampaign.city || "Bolivia"}
              </span>
              <span>
                <Users size={16} /> {heroCampaign.total_volunteers} Voluntarios
              </span>
              {heroCampaign.category && (
                <span className="hero-category-tag">
                  <Target size={16} /> {heroCampaign.category}
                </span>
              )}
            </div>

            <div className="hero-cta-group">
              <button
                onClick={() => handleOpenDetail(heroCampaign)}
                className="btn-primary"
              >
                <Info size={18} />
                Ver Detalles
              </button>
              <Link
                to={`/campaigns/${heroCampaign.id}/participate`}
                className="btn-secondary"
              >
                <HandHelping size={18} />
                Participar
              </Link>
              <Link
                to={`/campaigns/${heroCampaign.id}/donate`}
                className="btn-accent"
              >
                <Heart size={18} />
                Donar
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* 🔥 TABS */}
      <div className="tabs-container">
        <button
          className={tab === "campaigns" ? "tab active" : "tab"}
          onClick={() => setTab("campaigns")}
        >
          <Heart size={16} /> Campañas Activas ({filteredCampaigns.length})
        </button>

        <button
          className={tab === "global" ? "tab active" : "tab"}
          onClick={() => setTab("global")}
        >
          <Globe size={16} /> Actividades globales
        </button>
      </div>

      {/* 📦 SOLO CAMPAÑAS CAMBIAN */}
      {tab === "campaigns" && (
        <section className="campaigns-section">
          {/* STATS OVERVIEW CARD ROW */}
          <div className="stats-row animate-fade-in">
            <div className="stat-card">
              <div className="stat-icon-wrapper blue">
                <Heart size={20} />
              </div>
              <div className="stat-info">
                <span className="stat-val">{totalCampaigns}</span>
                <span className="stat-lbl">Campañas Activas</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-icon-wrapper green">
                <DollarSign size={20} />
              </div>
              <div className="stat-info">
                <span className="stat-val">Bs {totalCollectedFunds.toLocaleString("es-ES")}</span>
                <span className="stat-lbl">Fondos Recaudados</span>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-icon-wrapper purple">
                <Users size={20} />
              </div>
              <div className="stat-info">
                <span className="stat-val">{totalVolunteersCount}</span>
                <span className="stat-lbl">Voluntarios Totales</span>
              </div>
            </div>
          </div>

          <div className="toolbar-section">
            <div className="search-box">
              <Search size={18} className="search-icon" />
              <input
                type="text"
                placeholder="Buscar campañas..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button className="clear-search" onClick={() => setSearchQuery("")}>
                  <X size={16} />
                </button>
              )}
            </div>

            <div className="filter-select-group">
              <div className="select-wrapper">
                <Filter size={15} className="select-icon" />
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="filter-select"
                >
                  <option value="all">Todas las categorías</option>
                  {uniqueCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="select-wrapper">
                <MapPin size={15} className="select-icon" />
                <select
                  value={selectedCity}
                  onChange={(e) => setSelectedCity(e.target.value)}
                  className="filter-select"
                >
                  <option value="all">Todas las ciudades</option>
                  {uniqueCities.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>

              <div className="select-wrapper">
                <SlidersHorizontal size={15} className="select-icon" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="filter-select"
                >
                  <option value="default">Prioridad / Destacado</option>
                  <option value="progress">Mayor Progreso (%)</option>
                  <option value="goal">Mayor Meta Financiera</option>
                  <option value="volunteers">Más Voluntarios</option>
                  <option value="recent">Más Recientes</option>
                </select>
              </div>
            </div>
          </div>

          {/* CATEGORIES PILLS SLIDER */}
          {uniqueCategories.length > 0 && (
            <div className="category-pills">
              <button
                className={`pill-btn ${selectedCategory === "all" ? "active" : ""}`}
                onClick={() => setSelectedCategory("all")}
              >
                Todos
              </button>
              {uniqueCategories.map((cat) => (
                <button
                  key={cat}
                  className={`pill-btn ${selectedCategory.toLowerCase() === cat.toLowerCase() ? "active" : ""}`}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {isFiltering && !isAiActive && (
            <div className="filter-results-header">
              <h3>Resultados Encontrados ({filteredCampaigns.length})</h3>
              <button
                className="reset-filters"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("all");
                  setSelectedCity("all");
                  setSortBy("default");
                }}
              >
                Limpiar Filtros
              </button>
            </div>
          )}

          {/* AI Recommender Bar */}
          {token && canParticipate && (
            <div className="ai-recommendation-bar animate-fade-in">
              <div className="ai-recommendation-info">
                <div className="ai-recommendation-icon">
                  <Sparkles size={24} />
                </div>
                <div className="ai-recommendation-text">
                  <h4>Agente Recomendador IA</h4>
                  <p>Descubre qué campañas son ideales para tu perfil, ciudad y habilidades.</p>
                </div>
              </div>
              <button 
                className="btn-ai-recommend" 
                onClick={handleAiRecommend}
                disabled={aiAnalyzing}
              >
                {aiAnalyzing ? (
                  <><div className="custom-loader sm" style={{width: 20, height: 20}} /> Analizando Perfil...</>
                ) : isAiActive ? (
                  <><X size={18} /> Apagar IA</>
                ) : (
                  <><Target size={18} /> Encontrar mi Campaña Ideal</>
                )}
              </button>
            </div>
          )}

          {isLoading ? (
            <div className="loader-container">
              <div className="custom-loader" />
              <p>Cargando campañas solidarias...</p>
            </div>
          ) : (
            <div className="campaign-grid">
              {remainingCampaigns.map((c) => {
                const progress = c.goal_amount
                  ? (c.collected_amount / c.goal_amount) * 100
                  : 0;

                return (
                  <div className="campaign-card glass-card" key={c.id}>
                    <div
                      className="card-image"
                      style={{
                        backgroundImage: `url(${c.image || "/default.jpg"})`,
                      }}
                    >
                      <div className="card-badge-row">
                        <span className="card-category-badge">{c.category || "Campaña"}</span>
                        {isAiActive && c.aiMatchScore >= 70 ? (
                          <span className="ai-match-badge"><Sparkles size={11} /> Match: {c.aiMatchScore}%</span>
                        ) : c.is_featured ? (
                          <span className="card-featured-badge"><Sparkles size={11} /> Destacada</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="card-content">
                      <h3>{c.title}</h3>
                      <p>{c.description}</p>

                      <div className="card-bottom">
                        <div className="meta">
                          <span>
                            <MapPin size={14} /> {c.city || "Bolivia"}
                          </span>
                          <span>
                            <Users size={14} /> {c.total_volunteers}
                          </span>
                        </div>

                        <div className="progress-section">
                          <div className="progress-bar">
                            <div
                              className="progress"
                              style={{ width: `${Math.min(progress, 100)}%` }}
                            />
                          </div>

                          <div className="progress-info">
                            <span>{Math.round(progress)}% Recaudado</span>
                            <span>Bs {c.collected_amount} / {c.goal_amount || "Sin límite"}</span>
                          </div>
                        </div>
                      </div>

                      <div className="card-actions-row">
                        <button
                          onClick={() => handleOpenDetail(c)}
                          className="btn-card-detail"
                        >
                          Detalles
                        </button>
                        <Link
                          to={`/campaigns/${c.id}/participate`}
                          className="btn-secondary"
                        >
                          <HandHelping size={16} />
                          Participar
                        </Link>
                        <Link
                          to={`/campaigns/${c.id}/donate`}
                          className="btn-card-donate"
                        >
                          <Heart size={16} />
                          Donar
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredCampaigns.length === 0 && (
                <div className="empty-state-container glass-card">
                  <AlertCircle size={48} className="empty-icon" />
                  <h3>No se encontraron campañas</h3>
                  <p>Intenta cambiar las palabras clave de tu búsqueda o limpiar los filtros seleccionados.</p>
                  <button
                    className="btn-primary"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("all");
                      setSelectedCity("all");
                      setSortBy("default");
                    }}
                  >
                    Mostrar todas las campañas
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 🌍 SOLO MAPA CAMBIA */}
      {tab === "global" && (
        <section className="map-section container animate-fade-in">
          <div className="map-header">
            <h2>Mapa global de actividades en vivo</h2>
            <p>Visualiza geográficamente cada una de las actividades donde nuestros voluntarios están cambiando realidades.</p>
          </div>
          <div className="map-grid-layout">
            <div className="map-canvas-container">
              <GlobeMap />
            </div>
            <div className="map-stats-panel glass-card">
              <h3>Impacto Colectivo</h3>
              <p className="impact-subtitle">Estadísticas globales de Fundación Solidaria</p>
              
              <div className="map-stat-item">
                <span className="lbl">Cobertura de Ciudades</span>
                <span className="val">{uniqueCities.length || 3}</span>
              </div>
              <div className="map-stat-item">
                <span className="lbl">Campañas en Progreso</span>
                <span className="val">{totalCampaigns}</span>
              </div>
              <div className="map-stat-item">
                <span className="lbl">Héroes Voluntarios</span>
                <span className="val">{totalVolunteersCount}</span>
              </div>
              <div className="map-stat-item">
                <span className="lbl">Habilitados para Donación</span>
                <span className="val">100% Seguro</span>
              </div>

              <div className="map-panel-footer">
                <p>Nuestra red crece cada día gracias a personas comprometidas como tú.</p>
                <button className="btn-primary" onClick={() => setTab("campaigns")}>
                  Explorar Campañas Activas <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      <footer className="footer">
        <h3>Fundación Solidaria</h3>
        <p>Conectando ayuda con quienes más lo necesitan</p>
        <span className="copyright">© 2026 Fundación Solidaria Bolivia. Todos los derechos reservados.</span>
      </footer>

      {/* ── CAMPAIGN DETAIL MODAL ── */}
      {selectedCampaign && (
        <div className="campaign-modal-overlay" onClick={() => setSelectedCampaign(null)}>
          <div className="campaign-modal-content" onClick={(e) => e.stopPropagation()}>
            {/* Top Header */}
            <div className="modal-header-nav">
              <span className="category-pill">{selectedCampaign.category || "General"}</span>
              <button className="close-icon-btn" onClick={() => setSelectedCampaign(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="modal-body-scroll">
              {/* Campaign Image */}
              <div
                className="modal-banner"
                style={{ backgroundImage: `url(${selectedCampaign.image || "/default.jpg"})` }}
              >
                <div className="modal-banner-overlay">
                  <h2>{selectedCampaign.title}</h2>
                </div>
              </div>

              {/* Progress Summary inside modal */}
              <div className="modal-progress-box glass-card">
                <div className="progress-header">
                  <h4>Recaudación Solidaria</h4>
                  <span className="pct">
                    {Math.round(selectedCampaign.goal_amount ? (selectedCampaign.collected_amount / selectedCampaign.goal_amount) * 100 : 0)}%
                  </span>
                </div>
                <div className="progress-bar-bg">
                  <div
                    className="progress-bar-fill"
                    style={{
                      width: `${Math.min(selectedCampaign.goal_amount ? (selectedCampaign.collected_amount / selectedCampaign.goal_amount) * 100 : 0, 100)}%`
                    }}
                  />
                </div>
                <div className="progress-details-text">
                  <span>Recaudado: <strong>Bs {selectedCampaign.collected_amount}</strong></span>
                  <span>Meta: <strong>Bs {selectedCampaign.goal_amount || "Sin límite"}</strong></span>
                </div>
              </div>

              {/* Description */}
              <div className="modal-section description-sec">
                <h3>Acerca de esta Campaña</h3>
                <p>{selectedCampaign.description || "No hay una descripción detallada disponible."}</p>
              </div>

              {/* Details grid */}
              <div className="modal-meta-grid">
                <div className="meta-card">
                  <MapPin size={16} />
                  <div>
                    <span className="lbl">Ubicación</span>
                    <span className="val">{selectedCampaign.city || "Bolivia"}</span>
                  </div>
                </div>
                <div className="meta-card">
                  <Users size={16} />
                  <div>
                    <span className="lbl">Voluntarios</span>
                    <span className="val">{selectedCampaign.total_volunteers} Inscritos</span>
                  </div>
                </div>
                <div className="meta-card">
                  <Calendar size={16} />
                  <div>
                    <span className="lbl">Fecha de Inicio</span>
                    <span className="val">{selectedCampaign.start_date ? new Date(selectedCampaign.start_date).toLocaleDateString() : "N/A"}</span>
                  </div>
                </div>
                {selectedCampaign.end_date && (
                  <div className="meta-card">
                    <Calendar size={16} />
                    <div>
                      <span className="lbl">Fecha de Cierre</span>
                      <span className="val">{new Date(selectedCampaign.end_date).toLocaleDateString()}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Integrated Activities Section */}
              <div className="modal-section activities-sec">
                <h3>Actividades Programadas ({activities.length})</h3>
                {activitiesLoading ? (
                  <div className="activities-loader">
                    <div className="custom-loader sm" />
                    <span>Cargando actividades del voluntariado...</span>
                  </div>
                ) : activities.length > 0 ? (
                  <div className="activities-list">
                    {activities.map((act) => {
                      const isFull = act.assigned_volunteers >= act.required_volunteers;
                      return (
                        <div key={act.id} className="activity-item-card glass-card">
                          <div className="activity-item-header">
                            <h4>{act.title}</h4>
                            <span className={`activity-status-badge ${act.status}`}>
                              {act.status === "pending" ? "Pendiente" : act.status === "in_progress" ? "En Progreso" : act.status === "done" ? "Completada" : "Cancelada"}
                            </span>
                          </div>
                          <p className="activity-desc">{act.description || "Sin descripción detallada."}</p>

                          <div className="activity-meta-row">
                            <span><Users size={13} /> {act.assigned_volunteers} / {act.required_volunteers} Cupos</span>
                            {act.start_time && (
                              <span><Calendar size={13} /> {new Date(act.start_time).toLocaleDateString()} {new Date(act.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            )}
                            {act.reward_points > 0 && (
                              <span className="reward-badge">+{act.reward_points} Pts</span>
                            )}
                          </div>

                          <div className="activity-actions">
                            <button
                              className="btn-apply-activity"
                              disabled={isFull || (act.status !== "pending" && act.status !== "in_progress")}
                              onClick={() => handleApplyActivity(act.id)}
                            >
                              {isFull ? "Cupos Llenos" : "Postularme como Voluntario"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="no-activities-box">
                    <Info size={20} />
                    <span>No hay actividades específicas planificadas en esta campaña en este momento.</span>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="modal-footer-actions">
              <button className="btn-modal-close" onClick={() => setSelectedCampaign(null)}>
                Cerrar
              </button>
              <Link
                to={`/campaigns/${selectedCampaign.id}/participate`}
                onClick={() => setSelectedCampaign(null)}
                className="btn-secondary"
              >
                <HandHelping size={18} /> Participar General
              </Link>
              <Link
                to={`/campaigns/${selectedCampaign.id}/donate`}
                onClick={() => setSelectedCampaign(null)}
                className="btn-accent"
              >
                <Heart size={18} /> Donar Fondos
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className={`toast-notification ${toast.type}`}>
          {toast.type === "success" ? (
            <CheckCircle size={18} className="toast-icon success" />
          ) : (
            <AlertCircle size={18} className="toast-icon error" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default ExploreCampaigns;
