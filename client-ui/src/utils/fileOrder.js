// Compare printed file labels only. A piece layout alone cannot prove orientation.
function median(values) {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

// Distances are measured up from the bottom of the board. In lowercase
// abcdefgh, b/d/f/h rise above a/c/e/g and only g goes below the baseline.
export function fileOrder(labels, cell) {
  const tolerance = Math.max(1, Math.round(cell * .018));
  function matches(row) {
    const present = row.filter(Boolean);
    if (!row[6] || present.length < 7) return false;
    const base = median(present.map(box => box.bottom));
    if (base - row[6].bottom < tolerance) return false;
    const heights = parity => row.filter((box, i) => box && i % 2 === parity).map(box => box.top);
    const short = median(heights(0)), tall = median(heights(1));
    if (tall - short < tolerance) return false;
    return row.filter((box, i) => box && (i === 6 || Math.abs(box.bottom - base) <= tolerance)
      && (i % 2 ? box.top > (short + tall) / 2 : box.top < (short + tall) / 2)).length >= 7;
  }
  if (matches(labels)) return 'white_bottom';
  if (matches([...labels].reverse())) return 'black_bottom';
  return null;
}

// Isolate a small connected glyph against the local square colour. Ignore
// texture, grid lines and larger shapes extending outside the corner.
function glyph(data, width, height, cell) {
  const gray = [];
  for (let i = 0; i < data.length; i += 4) gray.push((data[i] + 2 * data[i + 1] + data[i + 2]) / 4);
  const background = median(gray);
  const ink = gray.map(v => Math.abs(v - background) >= 24);
  let best = null;
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    const pending = [i];
    ink[i] = false;
    let left = width, right = 0, top = height, bottom = 0, area = 0;
    while (pending.length) {
      const p = pending.pop(), x = p % width, y = Math.floor(p / width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      area++;
      for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= width) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const next = p + dx + dy * width;
          if (ink[next]) { ink[next] = false; pending.push(next); }
        }
      }
    }
    const w = right - left + 1, h = bottom - top + 1;
    if (!top || w < 2 || h < 3 || h > cell * .22 || w > cell * .18 || area < 5) continue;
    // A rook base can be larger than a label. Prefer ink close to the baseline.
    const gap = height - bottom - 1;
    if (!best || gap < best.bottom || (gap === best.bottom && area > best.area)) {
      best = { top: height - top, bottom: gap, area };
    }
  }
  return best;
}

export function readFileOrder(image, { x, y, size }, width, height) {
  if (!image?.complete || image.naturalWidth !== width || image.naturalHeight !== height || size < 240) return null;
  // Only read a thin strip of the already decoded preview, even on high-DPI phones.
  try {
    const first = readStrip(image, { x, y, size });
    if (first) return first;
    const votes = new Set();
    const step = Math.max(1, Math.round(size / 350));
    for (const dy of [-step*2, -step, step, step*2]) {
      const adjusted = y + dy;
      if (adjusted < 0 || adjusted + size > height) continue;
      const order = readStrip(image, { x, y: adjusted, size });
      if (order) votes.add(order);
    }
    return votes.size === 1 ? [...votes][0] : null;
  } catch {
    // A blocked canvas must never prevent a normal server scan.
    return null;
  }
}

function readStrip(image, { x, y, size }) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(1024, size);
  const cell = canvas.width / 8, corner = Math.round(cell * .23);
  canvas.height = Math.round(cell * .31);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  const strip = canvas.height * size / canvas.width;
  context.drawImage(image, x, y + size - strip, size, strip, 0, 0, canvas.width, canvas.height);
  const orders = [0, cell - corner].map(offset => fileOrder(Array.from({ length: 8 }, (_, i) => {
    const patch = context.getImageData(Math.round(i * cell + offset), 0, corner, canvas.height);
    return glyph(patch.data, corner, canvas.height, cell);
  }), cell));
  return orders[0] && orders[1] && orders[0] !== orders[1] ? null : orders[0] || orders[1];
}
