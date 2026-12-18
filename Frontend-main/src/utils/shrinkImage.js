/*
 * A phone photo is 3-8 MB: on a normal connection that is the whole "delay" when you send one.
 * This shrinks it to at most 2400 px on the long side (JPEG quality 92: text and fine detail stay readable) BEFORE it
 * is uploaded. Photos under about 900 KB are sent exactly as they are. Anything that is not a normal photo (GIF, PDF, voice note, a small
 * picture, a format this browser cannot read such as HEIC on a laptop) is sent exactly as it is.
 */
export async function shrinkImage(file, { maxSide = 2400, quality = 0.92, minBytes = 900 * 1024 } = {}) {
  try {
    if (!file?.type?.startsWith("image/") || /gif|svg/.test(file.type) || file.size < minBytes) return file;

    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); // keeps the photo the right way up
    } catch {
      bitmap = await createImageBitmap(file);
    }

    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `${(file.name || "photo").replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}
