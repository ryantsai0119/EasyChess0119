import { Cube3D } from "./cube3d.js";
import {
  FACES,
  FACE_NAMES,
  COLOR_HEX,
  createSolvedFacelets,
  lockCenters,
  setSticker,
  setFaceStickers,
  getFaceStickers,
  validateColorCounts,
  faceletsToString,
  applyMoves,
  parseMoves,
  scrambleMoves,
  isSolved
} from "./cube-state.js";
import {
  createSolvedFacelets4,
  lockCenters4,
  setSticker4,
  setFaceStickers4,
  getFaceStickers4,
  validateColorCounts4,
  applyMoves4,
  parseMoves4,
  scrambleMoves4,
  invertMoves4,
  isSolved4,
} from "./cube4-state.js";
import { sampleFaceColors, defaultSquareRegion } from "./color-detect.js";

const MOVE_HINT = {
  U: "上面順時針", "U'": "上面逆時針", U2: "上面轉半圈",
  R: "右面順時針", "R'": "右面逆時針", R2: "右面轉半圈",
  F: "前面順時針", "F'": "前面逆時針", F2: "前面轉半圈",
  D: "下面順時針", "D'": "下面逆時針", D2: "下面轉半圈",
  L: "左面順時針", "L'": "左面逆時針", L2: "左面轉半圈",
  B: "後面順時針", "B'": "後面逆時針", B2: "後面轉半圈",
  Uw: "上兩層順時針", "Uw'": "上兩層逆時針", Uw2: "上兩層轉半圈",
  Rw: "右兩層順時針", "Rw'": "右兩層逆時針", Rw2: "右兩層轉半圈",
  Fw: "前兩層順時針", "Fw'": "前兩層逆時針", Fw2: "前兩層轉半圈",
  Dw: "下兩層順時針", "Dw'": "下兩層逆時針", Dw2: "下兩層轉半圈",
  Lw: "左兩層順時針", "Lw'": "左兩層逆時針", Lw2: "左兩層轉半圈",
  Bw: "後兩層順時針", "Bw'": "後兩層逆時針", Bw2: "後兩層轉半圈"
};

const CENTER4 = new Set([5, 6, 9, 10]);

const state = {
  size: 3,
  facelets: createSolvedFacelets(),
  activeFace: "F",
  brush: "F",
  mode: "manual",
  solution: [],
  step: 0,
  solutionFacelets: null,
  lastScramble: null,
  solving: false,
  stream: null,
  recording: false,
  recorder: null,
  recordedChunks: [],
  videoUrl: null
};

const els = {};
let cube3d = null;
let solver3 = null;
let solver3Ready = false;
let solver3Waiters = [];
let solveReqId = 0;

function $(id) {
  return document.getElementById(id);
}

function initDom() {
  [
    "stage", "face-tabs", "face-grid", "palette", "status", "solution-list",
    "solution-meta", "btn-solve", "btn-scramble", "btn-reset", "btn-play",
    "btn-step", "btn-prev", "btn-stop", "speed", "cam-panel", "video",
    "capture-canvas", "btn-cam-start", "btn-cam-stop", "btn-snap", "btn-record",
    "btn-use-frame", "mode-manual", "mode-photo", "mode-video", "hold-guide",
    "hold-copy", "file-photo", "size-3", "size-4", "cam-overlay"
  ].forEach((id) => {
    els[id] = $(id);
  });
}

function setStatus(msg, kind = "") {
  els.status.textContent = msg;
  els.status.dataset.kind = kind;
}

function is4() {
  return state.size === 4;
}

function syncCenters() {
  state.facelets = is4() ? lockCenters4(state.facelets) : lockCenters(state.facelets);
}

function makeSolved() {
  return is4() ? createSolvedFacelets4() : createSolvedFacelets();
}

function makeCleared() {
  if (is4()) {
    return lockCenters4(createSolvedFacelets4().map(() => "?"));
  }
  return lockCenters(createSolvedFacelets().map((c, i) => ((i % 9) === 4 ? c : "?")));
}

function applyMovesN(facelets, moves) {
  return is4() ? applyMoves4(facelets, moves) : applyMoves(facelets, moves);
}

function parseMovesN(sol) {
  return is4() ? parseMoves4(sol) : parseMoves(sol);
}

function paintUi() {
  renderSizeButtons();
  renderTabs();
  renderGrid();
  renderPalette();
  cube3d.setFacelets(state.facelets);
  updateSolutionUi();
  if (els["hold-copy"]) {
    els["hold-copy"].textContent = is4()
      ? "白心朝上、綠心朝自己。紅右橘左藍後黃下。每面正中央 2×2 中心色鎖定。"
      : "白心朝上、綠心朝自己。紅在右、橘在左、藍在後、黃在下。中心色不需改。";
  }
  document.body.dataset.size = String(state.size);
  if (els["cam-overlay"]) {
    els["cam-overlay"].dataset.n = String(state.size);
  }
}

function renderSizeButtons() {
  if (!els["size-3"]) return;
  els["size-3"].setAttribute("aria-pressed", state.size === 3 ? "true" : "false");
  els["size-4"].setAttribute("aria-pressed", state.size === 4 ? "true" : "false");
}

function renderTabs() {
  els["face-tabs"].innerHTML = "";
  for (const f of FACES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "face-tab" + (state.activeFace === f ? " is-active" : "");
    btn.innerHTML = `<span class="swatch" style="background:${COLOR_HEX[f]}"></span>${f}<small>${FACE_NAMES[f]}</small>`;
    btn.addEventListener("click", () => {
      state.activeFace = f;
      cube3d.highlightFace(f);
      paintUi();
    });
    els["face-tabs"].appendChild(btn);
  }
}

function isCenterCell(i) {
  if (is4()) return CENTER4.has(i);
  return i === 4;
}

function renderGrid() {
  const stickers = is4()
    ? getFaceStickers4(state.facelets, state.activeFace)
    : getFaceStickers(state.facelets, state.activeFace);
  const n = is4() ? 4 : 3;
  els["face-grid"].innerHTML = "";
  els["face-grid"].dataset.face = state.activeFace;
  els["face-grid"].dataset.n = String(n);
  els["face-grid"].style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
  stickers.forEach((color, i) => {
    const cell = document.createElement("button");
    cell.type = "button";
    const center = isCenterCell(i);
    cell.className = "sticker" + (center ? " is-center" : "");
    cell.style.background = COLOR_HEX[color] || COLOR_HEX["?"];
    cell.title = center ? "中心色固定（決定方位）" : "點一下上色";
    cell.disabled = center;
    cell.addEventListener("click", () => {
      if (center) return;
      state.facelets = is4()
        ? setSticker4(state.facelets, state.activeFace, i, state.brush)
        : setSticker(state.facelets, state.activeFace, i, state.brush);
      syncCenters();
      state.lastScramble = null;
      paintUi();
    });
    els["face-grid"].appendChild(cell);
  });
}

function renderPalette() {
  els.palette.innerHTML = "";
  for (const f of FACES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pal" + (state.brush === f ? " is-active" : "");
    btn.style.background = COLOR_HEX[f];
    btn.title = FACE_NAMES[f];
    btn.setAttribute("aria-label", FACE_NAMES[f]);
    btn.addEventListener("click", () => {
      state.brush = f;
      renderPalette();
    });
    els.palette.appendChild(btn);
  }
}

function setMode(mode) {
  state.mode = mode;
  document.body.dataset.mode = mode;
  ["manual", "photo", "video"].forEach((m) => {
    const btn = els[`mode-${m}`];
    if (btn) btn.setAttribute("aria-pressed", m === mode ? "true" : "false");
  });
  els["cam-panel"].hidden = mode === "manual";
  els["btn-record"].hidden = mode !== "video";
  els["btn-snap"].hidden = mode === "manual";
  els["file-photo"].hidden = mode !== "photo";
  const gridLabel = is4() ? "4×4" : "3×3";
  setStatus(
    mode === "manual"
      ? `手動模式：選顏色，再點 ${gridLabel} 格子。中心色已鎖定。`
      : mode === "photo"
        ? `拍照模式（${gridLabel}）：對準一面放進框內 → 擷取／上傳 → 自動讀 ${is4() ? "16" : "9"} 格，不對再手動改。`
        : `錄影模式（${gridLabel}）：開鏡頭或錄一段，停在要的畫面再按「讀取此面」。`
  );
}

function setSize(n) {
  if (n !== 3 && n !== 4) return;
  if (state.size === n) return;
  cube3d.stopPlayback();
  state.size = n;
  cube3d.setSize(n);
  state.facelets = makeSolved();
  state.solution = [];
  state.step = 0;
  state.solutionFacelets = null;
  state.lastScramble = null;
  paintUi();
  setStatus(n === 4
    ? "已切換 4×4。手動／拍照／錄影都會用 16 格讀色；打亂後可按「開始解」還原。"
    : "已切換 3×3。手動／拍照／錄影都會用 9 格讀色。", "ok");
}

function initSolver3() {
  solver3 = new Worker(new URL("./solver-worker.js", import.meta.url));
  solver3.onmessage = (ev) => {
    const data = ev.data || {};
    if (data.type === "ready") {
      solver3Ready = true;
      solver3Waiters.splice(0).forEach((fn) => fn());
      if (state.size === 3) setStatus("解法引擎就緒。右側可選 3×3／4×4。", "ok");
      return;
    }
    if (data.type === "error") setStatus("3×3 解法引擎啟動失敗：" + data.error, "bad");
  };
  solver3.onerror = (err) => setStatus("Worker 錯誤：" + err.message, "bad");
}

function whenSolver3Ready() {
  if (solver3Ready) return Promise.resolve();
  return new Promise((resolve) => solver3Waiters.push(resolve));
}

function solve3Facelets(facelets) {
  return whenSolver3Ready().then(
    () =>
      new Promise((resolve) => {
        const id = ++solveReqId;
        const onMsg = (ev) => {
          const data = ev.data || {};
          if (data.type !== "result" || data.id !== id) return;
          solver3.removeEventListener("message", onMsg);
          resolve(data);
        };
        solver3.addEventListener("message", onMsg);
        solver3.postMessage({ type: "solve", id, facelets: faceletsToString(facelets) });
      })
  );
}

async function onSolve() {
  syncCenters();
  if (is4()) {
    const errors = validateColorCounts4(state.facelets);
    if (errors.length) {
      setStatus(errors[0], "bad");
      return;
    }
    if (isSolved4(state.facelets)) {
      state.solution = [];
      updateSolutionUi();
      setStatus("已經是復原狀態！", "ok");
      return;
    }
    if (state.lastScramble && state.lastScramble.length) {
      state.solution = invertMoves4(state.lastScramble);
      state.step = 0;
      state.solutionFacelets = state.facelets.slice();
      cube3d.setFacelets(state.facelets);
      updateSolutionUi();
      setStatus(`4×4：依打亂反解，共 ${state.solution.length} 步。`, "ok");
      return;
    }
    setStatus("4×4 請先按「隨機打亂」再「開始解」（會依打亂公式反解）。手動／拍照可先上色預覽。", "bad");
    return;
  }

  const errors = validateColorCounts(state.facelets);
  if (errors.length) {
    setStatus(errors[0], "bad");
    return;
  }
  state.solving = true;
  els["btn-solve"].disabled = true;
  setStatus("計算解法中…");
  const result = await solve3Facelets(state.facelets);
  state.solving = false;
  els["btn-solve"].disabled = false;
  if (!result.ok) {
    setStatus("無法求解：" + (result.error || "狀態可能不合法"), "bad");
    return;
  }
  state.solution = parseMoves(result.solution);
  state.step = 0;
  state.solutionFacelets = state.facelets.slice();
  cube3d.setFacelets(state.facelets);
  updateSolutionUi();
  if (!state.solution.length) setStatus("已經是復原狀態！", "ok");
  else setStatus(`找到 ${state.solution.length} 步。跟著 3D 或逐步按鈕操作。`, "ok");
}

function updateSolutionUi() {
  const list = els["solution-list"];
  list.innerHTML = "";
  state.solution.forEach((m, i) => {
    const li = document.createElement("li");
    li.className = "move" + (i === state.step ? " is-current" : i < state.step ? " is-done" : "");
    li.innerHTML = `<strong>${m}</strong><span>${MOVE_HINT[m] || (is4() ? "兩層／單層轉動" : "")}</span>`;
    li.addEventListener("click", () => jumpToStep(i));
    list.appendChild(li);
  });
  const total = state.solution.length;
  els["solution-meta"].textContent = total
    ? `步驟 ${Math.min(state.step + 1, total)}／${total}`
    : "尚無解法";
}

function jumpToStep(target) {
  if (!state.solutionFacelets) return;
  const applied = applyMovesN(state.solutionFacelets, state.solution.slice(0, target));
  state.facelets = applied.slice();
  state.step = target;
  cube3d.setFacelets(state.facelets);
  updateSolutionUi();
}

async function onScramble() {
  cube3d.stopPlayback();
  const moves = is4() ? scrambleMoves4(28) : scrambleMoves(24);
  state.lastScramble = moves.slice();
  state.facelets = applyMovesN(makeSolved(), moves);
  state.solution = [];
  state.step = 0;
  state.solutionFacelets = null;
  setStatus("打亂動畫中…");
  const prevSpeed = cube3d.speed;
  cube3d.setSpeed(Math.max(prevSpeed, 2.2));
  cube3d.setFacelets(makeSolved());
  await cube3d.playMoves(moves);
  cube3d.setSpeed(prevSpeed);
  cube3d.setFacelets(state.facelets);
  paintUi();
  setStatus(is4()
    ? "4×4 已打亂。按「開始解」會依打亂公式逐步還原。"
    : "已打亂。可按「開始解」或繼續手動改色。");
}

function onReset() {
  state.facelets = makeSolved();
  state.solution = [];
  state.step = 0;
  state.solutionFacelets = null;
  state.lastScramble = null;
  cube3d.stopPlayback();
  paintUi();
  setStatus("已復原成完整方塊。");
}

function onClearPaint() {
  state.facelets = makeCleared();
  state.solution = [];
  state.step = 0;
  state.solutionFacelets = null;
  state.lastScramble = null;
  cube3d.stopPlayback();
  paintUi();
  setStatus("已清空貼色（中心保留）。");
}

async function stepForward() {
  if (!state.solution.length || state.step >= state.solution.length) return;
  if (!state.solutionFacelets) state.solutionFacelets = state.facelets.slice();
  const move = state.solution[state.step];
  state.facelets = applyMovesN(state.facelets, [move]);
  state.step += 1;
  updateSolutionUi();
  await cube3d.playMoves([move]);
  cube3d.setFacelets(state.facelets);
  const done = is4() ? isSolved4(state.facelets) : isSolved(state.facelets);
  if (state.step >= state.solution.length && done) setStatus("完成！方塊已復原。", "ok");
}

async function stepBack() {
  if (!state.solution.length || state.step <= 0 || !state.solutionFacelets) return;
  const target = state.step - 1;
  state.facelets = applyMovesN(state.solutionFacelets, state.solution.slice(0, target));
  state.step = target;
  cube3d.setFacelets(state.facelets);
  updateSolutionUi();
}

async function playAll() {
  if (!state.solution.length) return;
  if (!state.solutionFacelets) state.solutionFacelets = state.facelets.slice();
  const rest = state.solution.slice(state.step);
  for (let i = 0; i < rest.length; i++) {
    const move = rest[i];
    state.facelets = applyMovesN(state.facelets, [move]);
    state.step += 1;
    updateSolutionUi();
    await cube3d.playMoves([move]);
  }
  cube3d.setFacelets(state.facelets);
  setStatus("播放完畢。", "ok");
}

function stopPlay() {
  cube3d.stopPlayback();
  setStatus("已停止播放。");
}

async function startCamera() {
  try {
    if (state.stream) stopCamera();
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    els.video.srcObject = state.stream;
    await els.video.play();
    setStatus("鏡頭已開啟。把要讀的那一面放進框內，再按擷取。", "ok");
  } catch (err) {
    setStatus("無法開啟鏡頭：" + err.message + "。可改上傳照片。", "bad");
  }
}

function stopCamera() {
  if (state.recorder && state.recording) {
    try { state.recorder.stop(); } catch (_) {}
  }
  if (state.stream) {
    state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
  }
  els.video.srcObject = null;
  if (state.videoUrl) {
    URL.revokeObjectURL(state.videoUrl);
    state.videoUrl = null;
  }
  state.recording = false;
  els["btn-record"].textContent = "開始錄影";
}

function toggleRecord() {
  if (!state.stream) {
    setStatus("請先開啟鏡頭再錄影。", "bad");
    return;
  }
  if (state.recording) {
    state.recorder.stop();
    return;
  }
  state.recordedChunks = [];
  const rec = new MediaRecorder(state.stream, { mimeType: pickMime() });
  state.recorder = rec;
  rec.ondataavailable = (e) => {
    if (e.data && e.data.size) state.recordedChunks.push(e.data);
  };
  rec.onstop = () => {
    state.recording = false;
    els["btn-record"].textContent = "開始錄影";
    const blob = new Blob(state.recordedChunks, { type: rec.mimeType || "video/webm" });
    if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
    state.videoUrl = URL.createObjectURL(blob);
    els.video.srcObject = null;
    els.video.src = state.videoUrl;
    els.video.controls = true;
    els.video.play();
    setStatus("錄影完成。可拖到要的畫面再按「讀取此面」。", "ok");
  };
  rec.start();
  state.recording = true;
  els["btn-record"].textContent = "停止錄影";
  setStatus("錄影中…");
}

function pickMime() {
  const types = ["video/webm;codecs=vp9", "video/webm", "video/mp4"];
  for (const t of types) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(t)) return t;
  }
  return undefined;
}

function lockSampledCenters(colors) {
  if (is4()) {
    for (const i of CENTER4) colors[i] = state.activeFace;
  } else {
    colors[4] = state.activeFace;
  }
  return colors;
}

function captureAndApplyFace() {
  const video = els.video;
  if (!video.videoWidth) {
    setStatus("還沒有畫面。請開鏡頭、上傳照片，或先錄影。", "bad");
    return;
  }
  const region = defaultSquareRegion(video.videoWidth, video.videoHeight, 0.14);
  const colors = lockSampledCenters(sampleFaceColors(video, region, state.size));
  state.facelets = is4()
    ? setFaceStickers4(state.facelets, state.activeFace, colors)
    : setFaceStickers(state.facelets, state.activeFace, colors);
  syncCenters();
  state.lastScramble = null;
  paintUi();
  setStatus(`${FACE_NAMES[state.activeFace]} 已讀色。不準就點格子手動改。`, "ok");
}

function onPhotoFile(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const region = defaultSquareRegion(img.naturalWidth, img.naturalHeight, 0.1);
    const colors = lockSampledCenters(sampleFaceColors(img, region, state.size));
    state.facelets = is4()
      ? setFaceStickers4(state.facelets, state.activeFace, colors)
      : setFaceStickers(state.facelets, state.activeFace, colors);
    syncCenters();
    state.lastScramble = null;
    paintUi();
    const c = els["capture-canvas"];
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext("2d").drawImage(img, 0, 0);
    c.hidden = false;
    setStatus(`已從照片讀取 ${FACE_NAMES[state.activeFace]}。`, "ok");
    URL.revokeObjectURL(url);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    setStatus("照片讀取失敗。", "bad");
  };
  img.src = url;
}

function bindEvents() {
  els["size-3"].addEventListener("click", () => setSize(3));
  els["size-4"].addEventListener("click", () => setSize(4));
  els["mode-manual"].addEventListener("click", () => setMode("manual"));
  els["mode-photo"].addEventListener("click", () => setMode("photo"));
  els["mode-video"].addEventListener("click", () => setMode("video"));

  els["btn-solve"].addEventListener("click", () => onSolve());
  els["btn-scramble"].addEventListener("click", () => onScramble());
  els["btn-reset"].addEventListener("click", () => onReset());
  $("btn-clear").addEventListener("click", () => onClearPaint());

  els["btn-play"].addEventListener("click", () => playAll());
  els["btn-step"].addEventListener("click", () => stepForward());
  els["btn-prev"].addEventListener("click", () => stepBack());
  els["btn-stop"].addEventListener("click", () => stopPlay());
  els.speed.addEventListener("input", () => cube3d.setSpeed(Number(els.speed.value)));

  els["btn-cam-start"].addEventListener("click", () => startCamera());
  els["btn-cam-stop"].addEventListener("click", () => {
    stopCamera();
    setStatus("鏡頭已關閉。");
  });
  els["btn-snap"].addEventListener("click", () => captureAndApplyFace());
  els["btn-use-frame"].addEventListener("click", () => captureAndApplyFace());
  els["btn-record"].addEventListener("click", () => toggleRecord());
  const photoInput = els["file-photo"].querySelector('input[type="file"]');
  if (photoInput) {
    photoInput.addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      onPhotoFile(f);
      e.target.value = "";
    });
  }
  window.addEventListener("beforeunload", () => stopCamera());
}

function boot() {
  initDom();
  initSolver3();
  cube3d = new Cube3D(els.stage);
  cube3d.setSize(3);
  state.facelets = createSolvedFacelets();
  paintUi();
  setMode("manual");
  bindEvents();
  cube3d.setSpeed(Number(els.speed.value));
  setStatus("右側上方可選 3×3 或 4×4。");
}

boot();
