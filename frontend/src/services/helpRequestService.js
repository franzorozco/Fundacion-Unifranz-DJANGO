import api from "./api";

const helpRequestService = {
  createRequest: async (data) => {
    const response = await api.post("/help-requests/", data);
    return response.data;
  },

  getMyRequests: async () => {
    const response = await api.get("/help-requests/");
    return response.data;
  },

  getAllRequests: async () => {
    const response = await api.get("/help-requests/");
    return response.data;
  },

  getRequestDetails: async (id) => {
    const response = await api.get(`/help-requests/${id}/`);
    return response.data;
  },

  assignVerifiers: async (id, verifierIds) => {
    const response = await api.post(`/help-requests/${id}/assign/`, {
      verifier_ids: verifierIds,
    });
    return response.data;
  },

  setStatus: async (id, status, reason = "") => {
    const response = await api.post(`/help-requests/${id}/set-status/`, {
      status,
      reason,
    });
    return response.data;
  },

  submitVerificationReport: async (id, formData) => {
    const response = await api.post(`/help-requests/${id}/report/`, formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });
    return response.data;
  },
};

export default helpRequestService;
