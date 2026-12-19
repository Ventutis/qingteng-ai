/** Only embedded raster images: no remote tracking URLs or SVG content. */
export function isWechatQrCode(value: unknown): value is string {
  return typeof value === 'string' && (value === '' ||
    (value.length <= 1_000_000 && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)));
}

/** Preserve aspect ratio and quiet zones; never upscale or blur QR modules. */
export async function compressWechatQrCode(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('请选择 PNG、JPG 或 WebP 二维码图片。');
  }
  if (file.size > 10 * 1024 * 1024) throw new Error('图片请小于 10 MB。');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 420 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器无法处理图片，请更换浏览器重试。');
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL('image/png');
    if (!isWechatQrCode(result)) throw new Error('图片处理失败，请使用清晰的二维码原图。');
    return result;
  } catch (error) {
    if (error instanceof Error && !(error instanceof DOMException)) throw error;
    throw new Error('无法读取图片，请选择有效的二维码图片。');
  } finally {
    URL.revokeObjectURL(url);
  }
}
