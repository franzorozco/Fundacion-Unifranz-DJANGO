import api from "./api";

export const getCampaignResourcesSummary = async (campaignId) => {
  const res = await api.get(`/campaigns/${campaignId}/resources-summary/`);
  return res.data;
};

export const getCampaignExpenses = async (campaignId) => {
  const res = await api.get("/expenses/", { params: { campaign_id: campaignId } });
  return res.data?.results || res.data || [];
};

export const createCampaignExpense = async (payload) => {
  const res = await api.post("/expenses/", payload);
  return res.data;
};

export const setCampaignExpenseStatus = async (expenseId, status) => {
  const res = await api.patch(`/expenses/${expenseId}/set_status/`, { status });
  return res.data;
};

export const deleteCampaignExpense = async (expenseId) => {
  const res = await api.delete(`/expenses/${expenseId}/`);
  return res.data;
};

export const getCampaignAllocations = async (campaignId) => {
  const res = await api.get("/allocations/", { params: { campaign_id: campaignId } });
  return res.data?.results || res.data || [];
};

export const createCampaignAllocation = async (payload) => {
  const res = await api.post("/allocations/", payload);
  return res.data;
};

export const setCampaignAllocationStatus = async (allocationId, status) => {
  const res = await api.patch(`/allocations/${allocationId}/set_status/`, { status });
  return res.data;
};

export const confirmDonationReceptionInCampaign = async (donationId, campaignId) => {
  const res = await api.patch(`/donations/${donationId}/status/`, {
    status: "distributed",
    campaign_id: campaignId,
    description: "Recepción física confirmada en almacén de sede de campaña.",
  });
  return res.data;
};

export const updateTaskStatus = async (taskId, status) => {
  const res = await api.patch(`/tasks/${taskId}/`, { status });
  return res.data;
};
