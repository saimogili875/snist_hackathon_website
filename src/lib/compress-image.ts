export const TARGET_SCREENSHOT_BYTES = 300 * 1024; // ~300 KB
export const MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024; // 2 MB server limit

/**
 * Compresses a PNG/JPEG payment screenshot in the browser to ~300 KB while
 * keeping the 12-digit UTR text sharp and readable.
 * Falls back to the original file if already <= 300 KB or if canvas APIs are unavailable.
 */
export async function compressPaymentScreenshot(file: File): Promise<File> {
  if (
    (file.type === "image/jpeg" || file.type === "image/png") &&
    file.size <= TARGET_SCREENSHOT_BYTES
  ) {
    return file;
  }

  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    return file;
  }

  const bitmap = await createImageBitmap(file);
  try {
    const maxDimensions = [1600, 1280, 1024];
    const qualities = [0.86, 0.76, 0.66, 0.55];

    let bestBlob: Blob | null = null;

    for (const maxDim of maxDimensions) {
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) break;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);

      for (const quality of qualities) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (!blob) continue;
        bestBlob = blob;
        if (blob.size <= TARGET_SCREENSHOT_BYTES) {
          const baseName = file.name.replace(/\.[^.]+$/, "") || "payment-proof";
          return new File([blob], `${baseName}.jpg`, {
            type: "image/jpeg",
            lastModified: Date.now(),
          });
        }
      }
    }

    if (bestBlob && bestBlob.size < file.size) {
      const baseName = file.name.replace(/\.[^.]+$/, "") || "payment-proof";
      return new File([bestBlob], `${baseName}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
    }
    return file;
  } finally {
    bitmap.close();
  }
}
