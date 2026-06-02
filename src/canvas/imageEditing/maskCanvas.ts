const MASK_IMAGE_LOAD_TIMEOUT_MS = 15000;

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      image.onload = null;
      image.onerror = null;
      reject(new Error('蒙版图像解码超时。'));
    }, MASK_IMAGE_LOAD_TIMEOUT_MS);

    image.onload = () => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timeoutId);
      resolve(image);
    };
    image.onerror = () => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timeoutId);
      reject(new Error('蒙版图像无法解码。'));
    };
    image.decoding = 'async';
    image.src = dataUrl;
  });
}

export function canvasHasPaint(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context || !canvas.width || !canvas.height) {
    return false;
  }

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] > 8) {
      return true;
    }
  }
  return false;
}

export async function createOpenAIEditMaskFromPaint({
  paintDataUrl,
  width,
  height,
}: {
  paintDataUrl: string;
  width: number;
  height: number;
}) {
  const source = await loadImage(paintDataUrl);
  const paintCanvas = document.createElement('canvas');
  paintCanvas.width = width;
  paintCanvas.height = height;
  const paintContext = paintCanvas.getContext('2d', { willReadFrequently: true });
  if (!paintContext) {
    throw new Error('当前浏览器无法读取蒙版画布。');
  }
  paintContext.clearRect(0, 0, width, height);
  paintContext.drawImage(source, 0, 0, width, height);

  const paintPixels = paintContext.getImageData(0, 0, width, height).data;
  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = width;
  outputCanvas.height = height;
  const outputContext = outputCanvas.getContext('2d', { willReadFrequently: true });
  if (!outputContext) {
    throw new Error('当前浏览器无法创建 API 蒙版。');
  }

  const output = outputContext.createImageData(width, height);
  for (let index = 0; index < paintPixels.length; index += 4) {
    const alpha = paintPixels[index + 3];
    output.data[index] = 255;
    output.data[index + 1] = 255;
    output.data[index + 2] = 255;
    output.data[index + 3] = alpha > 8 ? 0 : 255;
  }
  outputContext.putImageData(output, 0, 0);
  return outputCanvas.toDataURL('image/png');
}

export async function invertMaskPaintDataUrl({
  paintDataUrl,
  width,
  height,
}: {
  paintDataUrl: string;
  width: number;
  height: number;
}) {
  const source = await loadImage(paintDataUrl);
  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const sourceContext = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!sourceContext) {
    throw new Error('当前浏览器无法读取蒙版画布。');
  }
  sourceContext.clearRect(0, 0, width, height);
  sourceContext.drawImage(source, 0, 0, width, height);

  const pixels = sourceContext.getImageData(0, 0, width, height).data;
  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = width;
  outputCanvas.height = height;
  const outputContext = outputCanvas.getContext('2d', { willReadFrequently: true });
  if (!outputContext) {
    throw new Error('当前浏览器无法创建反选蒙版。');
  }
  const output = outputContext.createImageData(width, height);
  for (let index = 0; index < pixels.length; index += 4) {
    const selected = pixels[index + 3] > 8;
    output.data[index] = 76;
    output.data[index + 1] = 143;
    output.data[index + 2] = 255;
    output.data[index + 3] = selected ? 0 : 150;
  }
  outputContext.putImageData(output, 0, 0);
  return outputCanvas.toDataURL('image/png');
}
