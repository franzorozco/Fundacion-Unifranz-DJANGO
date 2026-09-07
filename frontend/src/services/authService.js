import { API_URL } from "./api";

export const loginUser = async (email, password) => {
  try {
    const response = await fetch(`${API_URL}/api/token/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await response.json();
    if (!response.ok) return { error: "Usuario o contraseña incorrectos" };
    return data;
  } catch (error) {
    return { error: "Error de conexión con el servidor" };
  }
};

export const getCurrentUser = async (token) => {
  try {
    const res = await fetch(`${API_URL}/api/users/me/`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    return null;
  }
};

export const registerUser = async ({ username, email, password }) => {
  try {
    const response = await fetch(`${API_URL}/api/users/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, email, password }),
    });
    const data = await response.json();
    if (!response.ok) {
      // Extraer primer mensaje de error del backend
      const firstError = Object.values(data)?.[0];
      return {
        error: Array.isArray(firstError) ? firstError[0] : firstError || "Error al registrar"
      };
    }
    return data;
  } catch (err) {
    return { error: "Error de conexión con el servidor" };
  }
};


const API = `${API_URL}/api/users/`;

export const getUsers = async (token) => {
  const res = await fetch(API, {
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await res.json();
  console.log("USERS RESPONSE:", data); // 🔥 DEBUG

  return data.results || data;
};

export const createUser = async (user, token) => {
  const res = await fetch(API, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(user),
  });

  const data = await res.json();

  if (!res.ok) {
    return { error: data };
  }

  return data;
};

export const updateUser = async (id, user, token) => {
  const res = await fetch(`${API_URL}/api/users/${id}/`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(user),
  });

  const data = await res.json();
  if (!res.ok) {
    return { error: data };
  }
  return data;
};

export const deleteUser = async (id, token) => {
  await fetch(`${API}${id}/`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
};

export const restoreUser = async (id, token) => {
  const res = await fetch(`${API}${id}/restore/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return res;
};

export const dischargeVolunteer = async (id, token) => {
  const res = await fetch(`${API}${id}/discharge-volunteer/`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return res;
};


