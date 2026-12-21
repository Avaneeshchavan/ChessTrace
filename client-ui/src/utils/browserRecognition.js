import { SQUARES, reviewPosition } from './screenshotPosition';
import { fitCrop } from './boardCrop';

async function decode(file) {
  if (file.size > 8 * 1024 * 1024) throw new Error('Image upload exceeds 8 MiB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (Math.min(image.naturalWidth, image.naturalHeight) < 64) throw new Error('Choose a screenshot at least 64 pixels wide and tall.');
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function sample(image, crop, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, ...crop, 0, 0, width, height);
  return context.getImageData(0, 0, width, height).data;
}

function runWorker(data, signal, transfer) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./recognition.worker.js', import.meta.url), { type: 'module' });
    const finish = (callback, value) => {
      clearTimeout(timer);
      worker.terminate();
      signal.removeEventListener('abort', abort);
      callback(value);
    };
    const abort = () => finish(reject, signal.reason);
    const timer = setTimeout(() => finish(reject, new Error('Browser scan timed out. Try again or use the server scanner.')), 20000);
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data: answer }) => answer.error
      ? finish(reject, new Error(answer.error)) : finish(resolve, answer.result);
    worker.onerror = () => finish(reject, new Error('Browser recognition failed. Try the server scanner.'));
    worker.postMessage(data, transfer);
  });
}

export async function locateScreenshot(file, signal) {
  const image = await decode(file);
  const width = image.naturalWidth, height = image.naturalHeight;
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const w = Math.round(width * scale), h = Math.round(height * scale);
  const pixels = sample(image, [0, 0, width, height], w, h);
  const { crop, fallback } = await runWorker({ kind: 'locate', pixels, width: w, height: h }, signal, [pixels.buffer]);
  return { width, height, crop: fitCrop({ x: crop.x / scale, y: crop.y / scale, size: crop.size / scale }, width, height), fallback };
}

export async function recognizeScreenshot(file, crop, signal) {
  const image = await decode(file);
  const region = [crop.x, crop.y, crop.size, crop.size];
  const coarse = sample(image, region, 112, 112), detail = sample(image, region, 224, 224);
  const result = await runWorker({ kind: 'recognize', coarse, detail }, signal, [coarse.buffer, detail.buffer]);
  const orientation = crop.orientation || 'white_bottom';
  const weak = result.score < .65;
  const squares = result.squares.map((square, i) => ({
    ...square, square: SQUARES[orientation === 'black_bottom' ? 63 - i : i],
    needs_review: square.needs_review || (weak && (square.piece || square.detailed)) || false,
  }));
  const mapped = Object.fromEntries(squares.map(tile => [tile.square, tile]));
  const { fen, error } = reviewPosition(mapped, 'w', '-', '-');
  const warnings = [];
  if (!crop.orientation) warnings.push('No coordinate labels were confidently read. Check the board orientation.');
  if (weak || error) warnings.push('The piece set or crop could not be matched reliably. Review the squares or try the server scanner.');
  return {
    fen, fen_valid: !error, orientation, orientation_method: crop.orientation ? 'coordinate_label_ocr' : 'default_no_labels_found',
    theme_used: result.theme, theme_match_confidence: result.score, squares,
    low_confidence_squares: squares.filter(square => square.needs_review).map(square => square.square),
    warnings, local: true,
  };
}
