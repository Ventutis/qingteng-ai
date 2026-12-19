/** Local-only Canvas transforms. Inputs are never mutated or uploaded. */
const MAX_SIZE = 1400;
const JPEG_QUALITY = 0.85;

async function loadImage(source: string | Blob): Promise<HTMLImageElement> {
  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('图片尺寸无效');
    return image;
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(url);
  }
}

async function imageCanvas(source: string | Blob, rotate = false): Promise<HTMLCanvasElement> {
  const image = await loadImage(source);
  const scale = Math.min(1, MAX_SIZE / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = rotate ? height : width;
  canvas.height = rotate ? width : height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持图片处理');
  // Flatten transparent PNGs onto white before JPEG encoding.
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (rotate) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(image, 0, 0, width, height);
  return canvas;
}

export async function compressImage(source: string | Blob): Promise<string> {
  return (await imageCanvas(source)).toDataURL('image/jpeg', JPEG_QUALITY);
}

export async function rotateImage90(source: string | Blob): Promise<string> {
  return (await imageCanvas(source, true)).toDataURL('image/jpeg', JPEG_QUALITY);
}

/** O(width × height) separable maximum filter estimates local paper brightness. */
function localMaximum(input: Float32Array, width: number, height: number, radius: number): Float32Array {
  const horizontal = new Float32Array(input.length);
  const output = new Float32Array(input.length);
  const queue = new Int32Array(Math.max(width, height));
  for (const vertical of [false, true]) {
    const source = vertical ? horizontal : input;
    const target = vertical ? output : horizontal;
    const lines = vertical ? width : height;
    const length = vertical ? height : width;
    for (let line = 0; line < lines; line++) {
      let head = 0, tail = 0, next = 0;
      const index = (position: number) => vertical ? position * width + line : line * width + position;
      for (let position = 0; position < length; position++) {
        const end = Math.min(length - 1, position + radius);
        while (next <= end) {
          while (tail > head && source[index(queue[tail - 1])] <= source[index(next)]) tail--;
          queue[tail++] = next++;
        }
        while (queue[head] < position - radius) head++;
        target[index(position)] = source[index(queue[head])];
      }
    }
  }
  return output;
}

export async function whitenDocument(source: string | Blob): Promise<string> {
  const canvas = await imageCanvas(source);
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = pixels.data[i * 4] * 0.299 + pixels.data[i * 4 + 1] * 0.587 + pixels.data[i * 4 + 2] * 0.114;
  }
  const radius = Math.max(8, Math.round(Math.max(width, height) / 40));
  const background = localMaximum(gray, width, height, radius);
  for (let i = 0; i < gray.length; i++) {
    // Normalize against nearby paper, then stretch contrast. Keep antialiased
    // pencil/ink edges instead of a hard binary threshold that erases thin marks.
    const ratio = gray[i] / Math.max(1, background[i]);
    const contrast = Math.max(0, Math.min(1, (ratio - 0.45) / 0.5));
    const value = Math.round(255 * Math.pow(contrast, 1.5));
    pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = value;
    pixels.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
}
