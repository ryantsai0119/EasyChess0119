/** Facelet cube: 54 stickers in Kociemba order U R F D L B (9 each). */

export const FACES = ["U", "R", "F", "D", "L", "B"];
export const FACE_NAMES = {
  U: "上面（白）",
  R: "右面（紅）",
  F: "前面（綠）",
  D: "下面（黃）",
  L: "左面（橘）",
  B: "後面（藍）"
};

export const COLOR_HEX = {
  U: "#f4f4f0",
  R: "#d63b2f",
  F: "#2f9e4a",
  D: "#f0d12a",
  L: "#e07a22",
  B: "#2b6fd6",
  "?": "#3a4250"
};

export const SOLVED = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";

const FACE_INDEX = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };

function getCube() {
  const Cube = globalThis.Cube;
  if (!Cube) {
    throw new Error("Cube engine missing — load vendor/cubejs/cube.js first");
  }
  return Cube;
}

export function createSolvedFacelets() {
  return SOLVED.split("");
}

export function faceletsToString(facelets) {
  return facelets.join("");
}

export function cloneFacelets(facelets) {
  return facelets.slice();
}

/** Apply one move using cubejs cubie model (facelet-accurate). */
export function applyMove(facelets, move) {
  const Cube = getCube();
  const str = faceletsToString(facelets);
  if (str.includes("?")) {
    throw new Error("Cannot turn a partially painted cube");
  }
  return Cube.fromString(str).move(move).asString().split("");
}

export function applyMoves(facelets, moves) {
  const Cube = getCube();
  const clean = moves.filter(Boolean);
  if (!clean.length) return facelets.slice();
  const str = faceletsToString(facelets);
  if (str.includes("?")) {
    throw new Error("Cannot turn a partially painted cube");
  }
  return Cube.fromString(str).move(clean.join(" ")).asString().split("");
}

export function parseMoves(solution) {
  if (!solution || !String(solution).trim()) return [];
  return String(solution)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function setSticker(facelets, face, cell, color) {
  const idx = FACE_INDEX[face] * 9 + cell;
  const next = facelets.slice();
  next[idx] = color;
  return next;
}

export function getFaceStickers(facelets, face) {
  const base = FACE_INDEX[face] * 9;
  return facelets.slice(base, base + 9);
}

export function setFaceStickers(facelets, face, nine) {
  const next = facelets.slice();
  const base = FACE_INDEX[face] * 9;
  for (let i = 0; i < 9; i++) next[base + i] = nine[i];
  return next;
}

/** Lock centers to standard western scheme. */
export function lockCenters(facelets) {
  const next = facelets.slice();
  for (const f of FACES) {
    next[FACE_INDEX[f] * 9 + 4] = f;
  }
  return next;
}

export function countColors(facelets) {
  const counts = { U: 0, R: 0, F: 0, D: 0, L: 0, B: 0, "?": 0 };
  for (const c of facelets) {
    if (counts[c] === undefined) counts["?"] += 1;
    else counts[c] += 1;
  }
  return counts;
}

export function validateColorCounts(facelets) {
  const counts = countColors(facelets);
  const errors = [];
  if (counts["?"] > 0) errors.push(`還有 ${counts["?"]} 格未上色`);
  for (const f of FACES) {
    if (counts[f] !== 9) errors.push(`${FACE_NAMES[f]}色出現 ${counts[f]} 次（應為 9）`);
  }
  return errors;
}

export function isSolved(facelets) {
  return faceletsToString(facelets) === SOLVED;
}

export function scrambleMoves(n = 25) {
  const faces = FACES.slice();
  const mods = ["", "'", "2"];
  const moves = [];
  let last = null;
  let lastAxis = null;
  const axisOf = { U: "UD", D: "UD", R: "RL", L: "RL", F: "FB", B: "FB" };
  while (moves.length < n) {
    const f = faces[Math.floor(Math.random() * faces.length)];
    if (f === last) continue;
    if (axisOf[f] === lastAxis && Math.random() < 0.5) continue;
    const m = f + mods[Math.floor(Math.random() * 3)];
    moves.push(m);
    last = f;
    lastAxis = axisOf[f];
  }
  return moves;
}

/** Map sampled RGB to nearest sticker color letter. */
export function nearestColor(r, g, b) {
  const samples = [
    ["U", 244, 244, 240],
    ["R", 214, 59, 47],
    ["F", 47, 158, 74],
    ["D", 240, 209, 42],
    ["L", 224, 122, 34],
    ["B", 43, 111, 214]
  ];
  // Prefer HSV-ish distance so lighting shifts hurt less.
  const toHsv = (rr, gg, bb) => {
    rr /= 255;
    gg /= 255;
    bb /= 255;
    const max = Math.max(rr, gg, bb);
    const min = Math.min(rr, gg, bb);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === rr) h = ((gg - bb) / d) % 6;
      else if (max === gg) h = (bb - rr) / d + 2;
      else h = (rr - gg) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    const s = max === 0 ? 0 : d / max;
    const v = max;
    return [h, s, v];
  };

  const [h, s, v] = toHsv(r, g, b);
  if (s < 0.18 && v > 0.55) return "U";
  if (s < 0.2 && v <= 0.55) return "U";

  let best = "U";
  let bestScore = Infinity;
  for (const [letter, rr, gg, bb] of samples) {
    const [hh, ss, vv] = toHsv(rr, gg, bb);
    let dh = Math.abs(h - hh);
    if (dh > 180) dh = 360 - dh;
    const score = dh * 1.2 + Math.abs(s - ss) * 80 + Math.abs(v - vv) * 40;
    // White/yellow special cases already partly handled
    if (letter === "D" && h > 40 && h < 75 && s > 0.25 && v > 0.45) {
      const yScore = score * 0.7;
      if (yScore < bestScore) {
        bestScore = yScore;
        best = letter;
      }
      continue;
    }
    if (score < bestScore) {
      bestScore = score;
      best = letter;
    }
  }
  return best;
}
