import api from "./api";

export const sendMessage = async (message, sessionId = "default") => {
  const response = await api.post("/agents/chat/", { message, session_id: sessionId });
  return response.data;
};

export const requestRecommendation = async (recommendationType, targetId = null) => {
  const response = await api.post("/agents/recommend/", {
    recommendation_type: recommendationType,
    target_id: targetId
  });
  return response.data;
};

export const getKnowledgeList = async () => {
  const response = await api.get("/agents/knowledge/");
  return response.data;
};

export const uploadKnowledgeFile = async (formData) => {
  const response = await api.post("/agents/knowledge/", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return response.data;
};

export const uploadKnowledgeManual = async (title, content) => {
  const response = await api.post("/agents/knowledge/", { title, content });
  return response.data;
};

export const deleteKnowledgeItem = async (id) => {
  const response = await api.delete(`/agents/knowledge/${id}/`);
  return response.data;
};
