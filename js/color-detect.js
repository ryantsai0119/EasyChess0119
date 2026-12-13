import { nearestColor } from "./cube-state.js";

/**
 * Sample a 3×3 sticker grid from an image / video frame.
 * region is {x,y,w,h} in source pixel coords (the square over the face).
 */
export function sampleFaceColors(source, region, grid = 3) {
  const n = grid === 4 ? 4 : 3;
  const canvas = document.createElement("canvas");
  const size = n === 4 ? 320 : 240;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { x, y, w, h } = region;
  ctx.drawImage(source, x, y, w, h, 0, 0, size, size);

  const colors = [];
  const cell = size / n;
  const inset = cell * 0.28;
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const sx = col * cell + inset;
      const sy = row * cell + inset;
      const sw = cell - inset * 2;
      const sh = cell - inset * 2;
      const img = ctx.getImageData(sx, sy, sw, sh);
      const avg = averageRgb(img.data);
      colors.push(nearestColor(avg.r, avg.g, avg.b));
    }
  }
  return colors;
}

function averageRgb(data) {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 20) continue;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    n += 1;
  }
  if (!n) return { r: 128, g: 128, b: 128 };
  return { r: r / n, g: g / n, b: b / n };
}

/** Default square region centered on the media element. */
export function defaultSquareRegion(width, height, pad = 0.12) {
  const side = Math.min(width, height) * (1 - pad * 2);
  return {
    x: (width - side) / 2,
    y: (height - side) / 2,
    w: side,
    h: side
  };
}
