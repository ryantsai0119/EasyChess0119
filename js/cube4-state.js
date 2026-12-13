/** 4×4 facelet cube: 96 stickers, URFDLB × 16 (row-major). */

export const N4 = 4;
export const SOLVED4 =
  "UUUUUUUUUUUUUUUURRRRRRRRRRRRRRRRFFFFFFFFFFFFFFFFDDDDDDDDDDDDDDDDLLLLLLLLLLLLLLLLBBBBBBBBBBBBBBBB";

const FACE_INDEX = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };
export const FACES4 = ["U", "R", "F", "D", "L", "B"];

export function createSolvedFacelets4() {
  return SOLVED4.split("");
}

function faceBase(face) {
  return FACE_INDEX[face] * 16;
}

function idx(face, r, c) {
  return faceBase(face) + r * 4 + c;
}

function rotateFaceCW(f, face) {
  const base = faceBase(face);
  const old = f.slice(base, base + 16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      f[base + c * 4 + (3 - r)] = old[r * 4 + c];
    }
  }
}

/** Cycle belt: newA=oldB, newB=oldC, newC=oldD, newD=oldA */
function cycleBelt(f, A, B, C, D) {
  const tmp = A.map((i) => f[i]);
  for (let i = 0; i < A.length; i++) f[A[i]] = f[B[i]];
  for (let i = 0; i < B.length; i++) f[B[i]] = f[C[i]];
  for (let i = 0; i < C.length; i++) f[C[i]] = f[D[i]];
  for (let i = 0; i < D.length; i++) f[D[i]] = tmp[i];
}

function row(face, r) {
  return [0, 1, 2, 3].map((c) => idx(face, r, c));
}
function col(face, c) {
  return [0, 1, 2, 3].map((r) => idx(face, r, c));
}
function rev(arr) {
  return arr.slice().reverse();
}

/**
 * Outer-layer clockwise turns matching cubejs 3×3 belt directions,
 * extended to 4×4 rows/cols. Wide moves also turn the adjacent inner slice.
 */
function turnOnce(f, face, wide) {
  rotateFaceCW(f, face);

  if (face === "U") {
    // 3×3 matched: F<-R<-B<-L<-F
    cycleBelt(f, row("F", 0), row("R", 0), row("B", 0), row("L", 0));
    if (wide) cycleBelt(f, row("F", 1), row("R", 1), row("B", 1), row("L", 1));
  } else if (face === "D") {
    // 3×3 D cycles were opposite belt sense vs U
    cycleBelt(f, row("F", 3), row("L", 3), row("B", 3), row("R", 3));
    if (wide) cycleBelt(f, row("F", 2), row("L", 2), row("B", 2), row("R", 2));
  } else if (face === "R") {
    // 3×3: U<-F<-D<-B(rev)<-U  with cycleLists [U,F,D,Brev] meaning U<-F<-D<-Brev
    cycleBelt(f, col("U", 3), col("F", 3), col("D", 3), rev(col("B", 0)));
    if (wide) cycleBelt(f, col("U", 2), col("F", 2), col("D", 2), rev(col("B", 1)));
  } else if (face === "L") {
    // 3×3: U<-B(rev)<-D<-F<-U
    cycleBelt(f, col("U", 0), rev(col("B", 3)), col("D", 0), col("F", 0));
    if (wide) cycleBelt(f, col("U", 1), rev(col("B", 2)), col("D", 1), col("F", 1));
  } else if (face === "F") {
    // 3×3 F: U<-L<-D<-R with orientations
    // Using: U bottom <- L right <- D top reversed <- R left reversed
    cycleBelt(f, row("U", 3), col("L", 3), rev(row("D", 0)), rev(col("R", 0)));
    if (wide) cycleBelt(f, row("U", 2), col("L", 2), rev(row("D", 1)), rev(col("R", 1)));
  } else if (face === "B") {
    cycleBelt(f, row("U", 0), col("R", 3), rev(row("D", 3)), rev(col("L", 0)));
    if (wide) cycleBelt(f, row("U", 1), col("R", 2), rev(row("D", 2)), rev(col("L", 1)));
  }
}

export function applyMove4(facelets, moveRaw) {
  const move = String(moveRaw).trim();
  if (!move) return facelets.slice();
  const f = facelets.slice();

  let i = 0;
  let axis = move[i++];
  if (axis >= "a" && axis <= "z") {
    axis = axis.toUpperCase();
  }
  let wide = false;
  if (move[i] === "w" || move[i] === "W") {
    wide = true;
    i++;
  }
  const suffix = move.slice(i);
  let turns = 1;
  if (suffix === "2") turns = 2;
  else if (suffix === "'" || suffix === "3") turns = 3;

  for (let t = 0; t < turns; t++) turnOnce(f, axis, wide);
  return f;
}

export function applyMoves4(facelets, moves) {
  let cur = facelets.slice();
  for (const m of moves) {
    if (!m) continue;
    cur = applyMove4(cur, m);
  }
  return cur;
}

export function parseMoves4(solution) {
  if (!solution || !String(solution).trim()) return [];
  return String(solution)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function invertMoves4(moves) {
  const out = [];
  for (let i = moves.length - 1; i >= 0; i--) {
    const m = moves[i];
    if (m.endsWith("'")) out.push(m.slice(0, -1));
    else if (m.endsWith("2")) out.push(m);
    else out.push(m + "'");
  }
  return out;
}

export function setSticker4(facelets, face, cell, color) {
  const next = facelets.slice();
  next[faceBase(face) + cell] = color;
  return next;
}

export function getFaceStickers4(facelets, face) {
  const base = faceBase(face);
  return facelets.slice(base, base + 16);
}

export function setFaceStickers4(facelets, face, sixteen) {
  const next = facelets.slice();
  const base = faceBase(face);
  for (let i = 0; i < 16; i++) next[base + i] = sixteen[i];
  return next;
}

export function lockCenters4(facelets) {
  const next = facelets.slice();
  for (const face of FACES4) {
    const base = faceBase(face);
    for (const r of [1, 2]) {
      for (const c of [1, 2]) next[base + r * 4 + c] = face;
    }
  }
  return next;
}

export function validateColorCounts4(facelets) {
  const counts = { U: 0, R: 0, F: 0, D: 0, L: 0, B: 0, "?": 0 };
  for (const c of facelets) {
    if (counts[c] === undefined) counts["?"] += 1;
    else counts[c] += 1;
  }
  const errors = [];
  if (counts["?"] > 0) errors.push(`還有 ${counts["?"]} 格未上色`);
  for (const face of FACES4) {
    if (counts[face] !== 16) errors.push(`${face} 色出現 ${counts[face]} 次（應為 16）`);
  }
  return errors;
}

export function scrambleMoves4(n = 28) {
  const faces = FACES4.slice();
  const mods = ["", "'", "2"];
  const moves = [];
  let lastAxis = null;
  const axisOf = { U: "UD", D: "UD", R: "RL", L: "RL", F: "FB", B: "FB" };
  while (moves.length < n) {
    const f = faces[Math.floor(Math.random() * faces.length)];
    if (axisOf[f] === lastAxis) continue;
    const wide = Math.random() < 0.42;
    moves.push(f + (wide ? "w" : "") + mods[Math.floor(Math.random() * 3)]);
    lastAxis = axisOf[f];
  }
  return moves;
}

export function isSolved4(facelets) {
  return facelets.join("") === SOLVED4;
}
