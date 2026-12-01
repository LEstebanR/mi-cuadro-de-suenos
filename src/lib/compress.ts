/**
 * Comprime en el navegador antes de subir: lado mayor ≤ 1600 px (sobra para un lienzo de 1920 px
 * donde cada foto ocupa una fracción) y WebP calidad 0,85, visualmente sin pérdida apreciable.
 * Si el navegador no codifica WebP, usa JPEG 0,88. También elimina EXIF (ubicación, cámara…).
 */
export const MAX_SIDE = 1600;

const toBlob = (c: HTMLCanvasElement, type: string, q: number) =>
  new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, q));

export async function compressImage(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  let blob = await toBlob(canvas, "image/webp", 0.85);
  if (!blob || blob.type !== "image/webp") {
    // JPEG no tiene transparencia: fondo blanco debajo
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    blob = await toBlob(canvas, "image/jpeg", 0.88);
  }
  if (!blob) throw new Error("No se pudo comprimir la imagen.");
  // si la original ya era más liviana y del tamaño adecuado, se usa tal cual
  if (scale === 1 && file.size <= blob.size && /^image\/(jpeg|webp)$/.test(file.type)) {
    return { blob: file, width, height };
  }
  return { blob, width, height };
}

export const formatBytes = (n: number) =>
  n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
