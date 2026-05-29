import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { LogIn, LayoutDashboard, Menu, X, User } from "lucide-react";
import "./navbar.css";

function Navbar() {
  const [isLogged, setIsLogged] = useState(false);
  const [userRole, setUserRole] = useState("");
  const [userPermissions, setUserPermissions] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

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

  const renderAuthButtons = () => {
    if (isLogged) {
      return (
        <>
          <Link to="/profile" className="profile-btn">
            <User size={18} />
            Mi perfil
          </Link>
          <Link to="/dashboard" className="dashboard-btn">
            <LayoutDashboard size={18} />
            Panel
          </Link>
        </>
      );
    }
    return (
      <Link to="/login" className="login-btn">
        <LogIn size={18} />
        Iniciar sesión
      </Link>
    );
  };

  return (
    <nav className="navbar">
      <Link to="/" className="logo">
        <img src="/logo_fundacion.png" alt="Fundación Solidaria" />
      </Link>

      <div className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)}>
        {menuOpen ? <X size={24} /> : <Menu size={24} />}
      </div>

      <ul className={`menu ${menuOpen ? "active" : ""}`}>
        <li><Link to="/">Inicio</Link></li>
        <li><Link to="/explore-campaigns">Campañas</Link></li>
        <li><Link to="/explore-tasks">¿Como Ayudo?</Link></li>
        <li><a href="#contacto">Contacto</a></li>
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