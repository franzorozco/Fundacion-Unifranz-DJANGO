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
