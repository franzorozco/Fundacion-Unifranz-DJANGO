import axios from "axios";

export const API_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
export const FRONTEND_URL = process.env.REACT_APP_FRONTEND_URL || "http://localhost:3000";

const api = axios.create({
  baseURL: `${API_URL}/api`,
});

// interceptor automático
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export default api;