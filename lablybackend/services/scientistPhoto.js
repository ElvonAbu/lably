import ScientistPhoto from "../models/ScientistPhoto.js";

/** Shared by the scientist's own upload (routes/scientistOps.js) and the dev console (routes/matchDev.js). */
export const PHOTO_MAX = 3 * 1024 * 1024;
export const PHOTO_TYPES = /^image\/(jpeg|png|webp)$/;

export async function saveScientistPhoto(scientist, mime, buf) {
  const photo = await ScientistPhoto.create({ scientistId: scientist._id, mime, size: buf.length, data: buf });
  await ScientistPhoto.deleteMany({ scientistId: scientist._id, _id: { $ne: photo._id } }); // keep only the newest
  scientist.photoUrl = `/scientist-photos/${photo._id}`;
  await scientist.save();
  return scientist.photoUrl;
}

export async function removeScientistPhoto(scientist) {
  await ScientistPhoto.deleteMany({ scientistId: scientist._id });
  scientist.photoUrl = null;
  await scientist.save();
}
