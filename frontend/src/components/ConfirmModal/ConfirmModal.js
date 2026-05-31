import React from "react";
import { AlertTriangle, Trash2, LogOut, X, CheckCircle, Info, ShieldAlert } from "lucide-react";
import "./ConfirmModal.css";

/**
 * ConfirmModal — reusable confirmation dialog.
 *
 * Props:
 *  isOpen       {boolean}
 *  onConfirm    {function}
 *  onCancel     {function}
 *  title        {string}
 *  message      {string}
 *  confirmText  {string}   default "Confirmar"
 *  cancelText   {string}   default "Cancelar"
 *  variant      {string}   "danger" | "warning" | "info" | "success"  default "danger"
 *  icon         {string}   "trash" | "logout" | "shield" | "check" | "info" | "warning"  (optional override)
 */
function ConfirmModal({
  isOpen,
  onConfirm,
  onCancel,
  title = "¿Estás seguro?",
  message = "Esta acción no se puede deshacer.",
  confirmText = "Confirmar",
  cancelText = "Cancelar",
  variant = "danger",
  icon,
  showCancel = true,
}) {
  if (!isOpen) return null;

  const icons = {
    trash: Trash2,
    logout: LogOut,
    shield: ShieldAlert,
    check: CheckCircle,
    info: Info,
    warning: AlertTriangle,
  };

  const defaultIcons = {
    danger: Trash2,
    warning: AlertTriangle,
    info: Info,
    success: CheckCircle,
  };

  const IconComponent = icons[icon] || defaultIcons[variant] || AlertTriangle;

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) {
      if (showCancel && onCancel) {
        onCancel();
      } else if (onConfirm) {
        onConfirm();
      }
    }
  };

  return (
    <div className="confirm-overlay" onClick={handleOverlayClick}>
      <div className={`confirm-card confirm-${variant}`} role="dialog" aria-modal="true">
        {/* Icon */}
        <div className={`confirm-icon-ring confirm-icon-${variant}`}>
          <IconComponent size={26} />
        </div>

        {/* Content */}
        <div className="confirm-body">
          <h3 className="confirm-title">{title}</h3>
          <p className="confirm-message">{message}</p>
        </div>

        {/* Actions */}
        <div className="confirm-actions">
          {showCancel && onCancel && (
            <button className="confirm-btn-cancel" onClick={onCancel}>
              <X size={16} />
              {cancelText}
            </button>
          )}
          <button className={`confirm-btn-ok confirm-btn-ok-${variant}`} onClick={onConfirm}>
            <IconComponent size={16} />
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmModal;
