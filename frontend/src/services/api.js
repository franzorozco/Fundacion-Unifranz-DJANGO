import axios from "axios";

export const API_URL = process.env.REACT_APP_API_URL || "https://myrtle-stomach-carroll-welding.trycloudflare.com";
export const FRONTEND_URL = process.env.REACT_APP_FRONTEND_URL || "https://canberra-gbp-announcements-calendars.trycloudflare.com";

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