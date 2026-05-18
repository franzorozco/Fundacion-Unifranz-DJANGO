import api from "./api";

export const getApplications = () =>
  api.get("/activity-volunteers/");

export const updateApplication = (id, data) =>
  api.put(`/activity-volunteers/${id}/`, data);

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