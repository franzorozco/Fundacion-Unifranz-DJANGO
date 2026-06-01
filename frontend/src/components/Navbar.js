import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LogIn, LayoutDashboard, Menu, X, User } from "lucide-react";
import "./navbar.css";

function Navbar() {
  const [isLogged, setIsLogged] = useState(false);
  const [userRole, setUserRole] = useState("");
  const [userPermissions, setUserPermissions] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const checkAuth = () => {
      const token = localStorage.getItem("token");
      setIsLogged(!!token);
      setUserRole(localStorage.getItem("userRole") || "");
      try {
        setUserPermissions(JSON.parse(localStorage.getItem("userPermissions") || "[]"));
      } catch (e) {
        setUserPermissions([]);
      }
    };

    checkAuth();
    window.addEventListener("storage", checkAuth);

    return () => {
      window.removeEventListener("storage", checkAuth);
    };
  }, []);

  // Close menu when route changes
  useEffect(() => {
    setMenuOpen(false);
  }, [location]);

  // Prevent background scroll when mobile menu is open
  useEffect(() => {
    if (menuOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [menuOpen]);

  const handleContactoClick = (e) => {
    e.preventDefault();
    if (location.pathname === "/") {
      const element = document.getElementById("contacto");
      if (element) {
        element.scrollIntoView({ behavior: "smooth" });
      }
    } else {
      navigate("/#contacto");
    }
    setMenuOpen(false);
  };

  const handleInicioClick = (e) => {
    if (location.pathname === "/") {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    setMenuOpen(false);
  };

  const handleLogoClick = (e) => {
    if (location.pathname === "/") {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const renderAuthButtons = () => {
    if (isLogged) {
      const hasDashboard = userPermissions.includes("view_admin_dashboard");
      return (
        <>
          <Link to="/profile" className="profile-btn">
            <User size={18} />
            Mi perfil
          </Link>
          {hasDashboard && (
            <Link to="/dashboard" className="dashboard-btn">
              <LayoutDashboard size={18} />
              Panel
            </Link>
          )}
        </>
      );
    }
    return (
      <>
        <Link to="/login" className="login-btn">
          <LogIn size={18} />
          Iniciar sesión
        </Link>
        <Link to="/register" className="register-btn">
          <User size={18} />
          Registrarse
        </Link>
      </>
    );
  };

  return (
    <nav className="navbar">
      <Link to="/" className="logo" onClick={handleLogoClick}>
        <img src="/logo_fundacion.png" alt="Fundación Solidaria" />
      </Link>

      <div className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)}>
        {menuOpen ? <X size={24} /> : <Menu size={24} />}
      </div>

      <ul className={`menu ${menuOpen ? "active" : ""}`}>
        <li><Link to="/" onClick={handleInicioClick}>Inicio</Link></li>
        <li><Link to="/explore-campaigns">Campañas</Link></li>
        <li><Link to="/explore-tasks">¿Como Ayudo?</Link></li>
        <li><a href="#contacto" onClick={handleContactoClick}>Contacto</a></li>
        <li className="mobile-auth">
          {renderAuthButtons()}
        </li>
      </ul>

      <div className="auth-buttons desktop-auth">
        {renderAuthButtons()}
      </div>
    </nav>
  );
}

export default Navbar;