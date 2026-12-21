// Shared dimensions and thresholds with vision-engine's sprite matcher.
export const PIECES = [...'wb'].flatMap(side => [...'KQRBNP'].map(role => side + role));
const COARSE = 12;
const DETAIL = 24;

function median(values) {
  values.sort((a, b) => a - b);
  const middle = values.length >> 1;
  return (values[middle] + values[(values.length - 1) >> 1]) / 2;
}

function sample(pixels, side, border, row, col) {
  const n = side - 2 * border;
  const patch = n === COARSE ? 2 : 3;
  const background = [];
  for (let c = 0; c < 3; c++) {
    const values = [];
    for (const y of [0, n - patch]) for (const x of [0, n - patch]) {
      for (let dy = 0; dy < patch; dy++) for (let dx = 0; dx < patch; dx++) {
        values.push(pixels[((row * side + border + y + dy) * side * 8 + col * side + border + x + dx) * 4 + c]);
      }
    }
    background.push(median(values));
  }
  const residual = new Float32Array(n * n * 3);
  let energy = 0, offset = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let start = ((row * side + border + y) * side * 8 + col * side + border + x) * 4;
    for (let c = 0; c < 3; c++) {
      const value = residual[offset++] = pixels[start + c] - background[c];
      energy += value * value;
    }
  }
  return { background, residual, baseline: energy / residual.length };
}

function boardSamples(pixels, side, border) {
  return Array.from({ length: 64 }, (_, i) => sample(pixels, side, border, i >> 3, i & 7));
}

// Premultiplied RGB and alpha. Compare the predicted raster over the
// measured square color instead of comparing raw RGB against a fixed theme.
function errorAt(templates, start, { background, residual }, fade = 1) {
  let energy = 0, i = 0;
  const [r, g, b] = background;
  for (let k = start; i < residual.length; k += 4) {
    const a = templates[k + 3] / 255;
    const dr = residual[i++] - fade * (templates[k] - a * r);
    const dg = residual[i++] - fade * (templates[k + 1] - a * g);
    const db = residual[i++] - fade * (templates[k + 2] - a * b);
    energy += dr * dr + dg * dg + db * db;
  }
  return energy / residual.length;
}

export function rankThemes(pixels, atlas, count) {
  const samples = boardSamples(pixels, 14, 1);
  const stride = COARSE * COARSE * 4;
  const variants = 36;
  const scores = Array.from({ length: count }, (_, index) => ({ index, score: 0 }));
  for (const square of samples) {
    if (square.baseline < 144) continue;
    for (const theme of scores) {
      const begin = theme.index * variants * stride;
      let best = square.baseline;
      for (let i = 0; i < variants; i++) best = Math.min(best, errorAt(atlas, begin + i * stride, square));
      theme.score += 1 - best / square.baseline;
    }
  }
  return scores.sort((a, b) => b.score - a.score).slice(0, 6).map(theme => theme.index);
}

export function classifyTheme(pixels, atlas) {
  const samples = boardSamples(pixels, 28, 2);
  const stride = DETAIL * DETAIL * 4;
  const variants = 13;
  let score = 0, detail = 0;
  const squares = samples.map(square => {
    const { baseline } = square;
    if (baseline < 36) return { piece: null, confidence: 1 - baseline / 100, needs_review: false };
    let best = Infinity, second = Infinity, winner = -1, winningOffset = 0;
    for (let p = 0; p < PIECES.length; p++) {
      let error = Infinity, offset = 0;
      for (let v = 0; v < variants; v++) {
        const start = (p * variants + v) * stride;
        const value = errorAt(atlas, start, square);
        if (value < error) { error = value; offset = start; }
      }
      if (error < best) {
        second = best; best = error; winner = p; winningOffset = offset;
      } else second = Math.min(second, error);
    }
    const confidence = Math.max(0, 1 - best / baseline);
    const margin = (second - best) / baseline;
    const faded = confidence < .34 && baseline >= 144 && margin >= .12 &&
      1 - errorAt(atlas, winningOffset, square, .65) / baseline >= .34;
    const piece = confidence >= .34 || faded ? PIECES[winner] : null;
    if (baseline >= 144 || piece) {
      detail++;
      if (piece) score += confidence;
    }
    return {
      piece, confidence,
      needs_review: piece ? faded || confidence < .60 || margin < .08 : baseline >= 441,
      detailed: baseline >= 144,
    };
  });
  return { squares, score: score / Math.max(1, detail) };
}

// Find square contours with the same approximate geometry as the server.
// Work at a bounded resolution and score the 8x8 pattern before proposing a crop.
export function locateGrid(pixels, width, height) {
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = (pixels[4*i] + 2*pixels[4*i+1] + pixels[4*i+2]) / 4;
  const edges = new Uint8Array(gray.length);
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    if (Math.abs(gray[i+1] - gray[i-1]) + Math.abs(gray[i+width] - gray[i-width]) < 32) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) edges[i + dy*width + dx] = 1;
  }
  const candidates = [];
  const queue = new Int32Array(gray.length);
  for (let i = 0; i < edges.length; i++) {
    if (!edges[i]) continue;
    edges[i] = 0;
    queue[0] = i;
    let head = 0, tail = 1, minX = width, minY = height, maxX = 0, maxY = 0;
    while (head < tail) {
      const p = queue[head++], x = p % width, y = Math.floor(p / width);
      minX = Math.min(x, minX); maxX = Math.max(x, maxX);
      minY = Math.min(y, minY); maxY = Math.max(y, maxY);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const next = ny*width + nx;
        if (edges[next]) { edges[next] = 0; queue[tail++] = next; }
      }
    }
    const w = maxX - minX + 1, h = maxY - minY + 1;
    if (w * h < width * height * .08 || w/h < .88 || w/h > 1.12) continue;
    const size = Math.min(w,h) - 2;
    const x = Math.round((minX + maxX + 1 - size)/2), y = Math.round((minY + maxY + 1 - size)/2);
    candidates.push({ x, y, size });
  }
  const side = Math.min(width, height);
  const center = { x: Math.round((width-side)/2), y: Math.round((height-side)/2), size: side };
  candidates.push(center);

  function checker(crop) {
    const colors = [[], []];
    const cell = crop.size / 8;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const x = Math.min(width-1, Math.floor(crop.x + (c+.14)*cell));
      const y = Math.min(height-1, Math.floor(crop.y + (r+.14)*cell));
      colors[(r+c)%2].push(gray[y*width+x]);
    }
    const means = colors.map(v => median(v));
    const within = colors.reduce((sum, values, i) => sum + median(values.map(v => Math.abs(v-means[i]))), 0);
    return Math.abs(means[0]-means[1]) - within*2;
  }
  const sorted = candidates.map(crop => ({ crop, score: checker(crop) })).sort((a,b) => b.score-a.score);
  const fallback = sorted[0].score < 8;
  return { crop: fallback ? center : refineGrid(gray, width, height, sorted[0].crop), fallback };
}

// Fit all seven interior boundaries. The median checker score finds the
// neighborhood, while the repeated straight edges correct contour padding.
function refineGrid(gray, width, height, crop) {
  const pad = Math.max(4, Math.round(crop.size * .055));
  function projection(vertical) {
    const extent = vertical ? width : height;
    const along = vertical ? height : width;
    const origin = vertical ? crop.y : crop.x;
    const values = new Float32Array(extent);
    const start = Math.max(0, Math.round(origin + crop.size * .05));
    const end = Math.min(along, Math.round(origin + crop.size * .95));
    for (let i = 1; i < extent; i++) {
      let score = 0;
      for (let j = start; j < end; j += 2) {
        const p = vertical ? j * width + i : i * width + j;
        score += Math.min(80, Math.abs(gray[p] - gray[p - (vertical ? 1 : width)]));
      }
      values[i] = score / Math.max(1, end - start);
    }
    return values;
  }
  const axes = [projection(true), projection(false)];
  function fit(values, origin, size) {
    let best = { origin, score: -Infinity };
    for (let start = Math.max(0, origin-pad); start <= Math.min(values.length-size, origin+pad); start++) {
      let score = 0;
      for (let k = 1; k < 8; k++) {
        const at = start + size * k / 8;
        const left = Math.floor(at), fraction = at - left;
        score += values[left] * (1-fraction) + values[left+1] * fraction;
      }
      if (score > best.score) best = { origin: start, score };
    }
    return best;
  }
  let best = { ...crop, score: -Infinity };
  for (let size = Math.max(64,crop.size-pad); size <= Math.min(width,height,crop.size+pad); size++) {
    const x = fit(axes[0], crop.x, size), y = fit(axes[1], crop.y, size);
    const score = x.score+y.score;
    if (score > best.score) best = { x:x.origin, y:y.origin, size, score };
  }
  return { x:best.x, y:best.y, size:best.size };
}
