const LONGEST = 2000, SMALL = 1_500_000;

/** Phone photos are often too big to upload, so they are made smaller first. Rejects when the file is not a photo we can read. */
export async function readyPhoto(file) {
  if (file.type === "image/jpeg" && file.size <= SMALL) return file;
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height)), canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale); canvas.height = Math.round(picture.height * scale);
  const paint = canvas.getContext("2d");
  paint.fillStyle = "#fff"; paint.fillRect(0, 0, canvas.width, canvas.height); // a clear PNG would turn black
  paint.drawImage(picture, 0, 0, canvas.width, canvas.height); picture.close?.();
  const blob = await new Promise(done => canvas.toBlob(done, "image/jpeg", 0.88));
  if (!blob) throw new Error("photo_not_readable");
  return new File([blob], `${file.name.replace(/\.[^.]*$/, "") || "photo"}.jpg`, { type: "image/jpeg" });
}
