import { apiClient } from "./apiClient";

/*
 * For the scientist app (screen not built yet).
 * Upload the scientist's profile photo: pass the picture File/Blob (JPEG, PNG or WebP, max 3 MB).
 * Returns { photoUrl }. Patients see it on the Found card and in the chat from their next booking.
 */
export function uploadScientistPhoto(file) {
  return apiClient("/scientist-ops/photo", {
    method: "POST",
    headers: { "Content-Type": file.type || "image/jpeg" },
    body: file,
  });
}

export const removeScientistPhoto = () => apiClient("/scientist-ops/photo", { method: "DELETE" });
