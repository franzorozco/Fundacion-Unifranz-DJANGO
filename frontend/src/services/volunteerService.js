import api from "./api";

export const getApplications = () =>
  api.get("/activity-volunteers/");

export const updateApplication = (id, data) =>
  api.patch(`/activity-volunteers/${id}/`, data);

export const bulkDecideApplications = (ids, status, admin_comment) =>
  api.post("/activity-volunteers/bulk_decide/", {
    ids,
    status,
    admin_comment,
  });

export const createVolunteerApplication = (data) =>
  api.post("/volunteer-applications/", data);

export const getVolunteerApplications = () =>
  api.get("/volunteer-applications/");

export const approveVolunteerApplication = (
  id,
  admin_comment = ""
) =>
  api.patch(
    `/volunteer-applications/${id}/approve/`,
    {
      admin_comment
    }
  );

export const rejectVolunteerApplication = (
  id,
  admin_comment = ""
) =>
  api.patch(
    `/volunteer-applications/${id}/reject/`,
    {
      admin_comment
    }
  );

export const reviewVolunteerApplication = (
  id
) =>
  api.patch(
    `/volunteer-applications/${id}/under_review/`
  );

export const scheduleInterview = (
  id,
  data
) =>
  api.post(
    `/volunteer-applications/${id}/schedule_interview/`,
    data
  );

// =====================================================
// INTERVIEWS
// =====================================================

export const getVolunteerInterviews = () =>
  api.get("/volunteer-interviews/");



// =====================================================
// UPDATE USER PROFILE
// =====================================================

export const updateUserProfile = (
  userId,
  data
) =>
  api.patch(
    `/users/${userId}/`,
    data
  );