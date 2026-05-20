import api from "./api";

// Obtener todas las tareas
export const getTasks = async () => {
    try {
        const response = await api.get("/tasks/");
        return response.data;
    } catch (error) {
        console.error("Error al obtener tareas:", error);
        throw error;
    }
};

// Crear una tarea
export const createTask = async (taskData) => {
    try {
        const response = await api.post("/tasks/", taskData);
        return response.data;
    } catch (error) {
        console.error("Error al crear tarea:", error);
        throw error;
    }
};

// Actualizar una tarea
export const updateTask = async (id, taskData) => {
    try {
        const response = await api.put(`/tasks/${id}/`, taskData);
        return response.data;
    } catch (error) {
        console.error("Error al actualizar tarea:", error);
        throw error;
    }
};

// Eliminar (soft delete) una tarea
export const deleteTask = async (id) => {
    try {
        const response = await api.delete(`/tasks/${id}/`);
        return response.data;
    } catch (error) {
        console.error("Error al eliminar tarea:", error);
        throw error;
    }
};

// Postular a una tarea
export const applyTask = async (id) => {
    try {
        const response = await api.post(`/tasks/${id}/apply/`);
        return response.data;
    } catch (error) {
        console.error("Error al postular a tarea:", error);
        throw error;
    }
};

// Aceptar a un voluntario
export const acceptTaskVolunteer = async (taskId, volunteerId) => {
    try {
        const response = await api.post(`/tasks/${taskId}/accept/`, { volunteer_id: volunteerId });
        return response.data;
    } catch (error) {
        console.error("Error al aceptar voluntario:", error);
        throw error;
    }
};

// Rechazar a un voluntario
export const rejectTaskVolunteer = async (taskId, volunteerId) => {
    try {
        const response = await api.post(`/tasks/${taskId}/reject/`, { volunteer_id: volunteerId });
        return response.data;
    } catch (error) {
        console.error("Error al rechazar voluntario:", error);
        throw error;
    }
};

// Obtener tareas recomendadas por el agente (ordenadas por compatibilidad)
export const recommendTasks = async () => {
    try {
        const response = await api.get("/tasks/recommend/");
        return response.data;
    } catch (error) {
        console.error("Error al obtener recomendaciones:", error);
        throw error;
    }
};

// Obtener voluntarios recomendados para recoger una donación
export const getPickupAssignments = async (donationId) => {
    try {
        const response = await api.get(`/tasks/pickup-assign/?donation_id=${donationId}`);
        return response.data;
    } catch (error) {
        console.error("Error al obtener candidatos de recojo:", error);
        throw error;
    }
};
