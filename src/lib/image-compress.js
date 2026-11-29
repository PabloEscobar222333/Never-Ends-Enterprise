// Shrink photos in the browser before upload: longest side ≤ 1,200 px, JPEG quality 0.8 on white.
// Keeps the original if it is already small, or if the browser cannot decode it (e.g. HEIC).
const MAX_SIDE = 1200;
const QUALITY = 0.8;
const SMALL_ENOUGH = 250 * 1024;

const readAsDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('Could not read that photo.'));
  reader.readAsDataURL(blob);
});

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode'));
    img.src = src;
  });
}

/** Returns a data URL. */
export async function compressImage(file) {
  if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) {
    throw new Error(`"${file.name}" is not a photo.`);
  }
  const original = await readAsDataUrl(file);
  let img;
  try {
    img = await loadImage(original);
  } catch {
    return original; // cannot decode here (e.g. HEIC on desktop): keep the original
  }
  const { naturalWidth: w, naturalHeight: h } = img;
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  if (scale === 1 && file.size <= SMALL_ENOUGH && file.type === 'image/jpeg') return original;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // transparent PNGs would otherwise turn black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
  if (!blob) return original;
  if (blob.size >= file.size && scale === 1) return original;
  return readAsDataUrl(blob);
}

export const dataUrlBytes = (dataUrl) => Math.floor(((String(dataUrl).split(',')[1] || '').length * 3) / 4);
