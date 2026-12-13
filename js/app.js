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
import { sampleFaceColors, defaultSquareRegion } from "./color-detect.js";

const MOVE_HINT = {
  U: "上面順時針",
  "U'": "上面逆時針",
  U2: "上面轉半圈",
  R: "右面順時針",
  "R'": "右面逆時針",
  R2: "右面轉半圈",
  F: "前面順時針",
  "F'": "前面逆時針",
  F2: "前面轉半圈",
  D: "下面順時針",
  "D'": "下面逆時針",
  D2: "下面轉半圈",
  L: "左面順時針",
  "L'": "左面逆時針",
  L2: "左面轉半圈",
  B: "後面順時針",
  "B'": "後面逆時針",
  B2: "後面轉半圈"
};

const state = {
  facelets: lockCenters(createSolvedFacelets().map(() => "?")),
  activeFace: "F",
  brush: "F",
  mode: "manual",
  solution: [],
  step: 0,
  solving: false,
  stream: null,
  recording: false,
  recorder: null,
  recordedChunks: [],
  videoUrl: null
};

// Centers always locked to standard orientation.
state.facelets = lockCenters(createSolvedFacelets().map((c, i) => ((i % 9) === 4 ? c : "?")));

const els = {};
let cube3d = null;
let solver = null;
let solverReady = false;
let solverWaiters = [];

function $(id) {
  return document.getElementById(id);
}

function initDom() {
  [
    "stage",
    "face-tabs",
    "face-grid",
    "palette",
    "status",
    "solution-list",
    "solution-meta",
    "btn-solve",
    "btn-scramble",
    "btn-reset",
    "btn-play",
    "btn-step",
    "btn-prev",
    "btn-stop",
    "speed",
    "cam-panel",
    "video",
    "capture-canvas",
    "btn-cam-start",
    "btn-cam-stop",
    "btn-snap",
    "btn-record",
    "btn-use-frame",
    "mode-manual",
    "mode-photo",
    "mode-video",
    "hold-guide",
    "file-photo"
  ].forEach((id) => {
    els[id] = $(id);
  });
}

function setStatus(msg, kind = "") {
  els.status.textContent = msg;
  els.status.dataset.kind = kind;
}

function syncCenters() {
  state.facelets = lockCenters(state.facelets);
}

function paintUi() {
  renderTabs();
  renderGrid();
  renderPalette();
  cube3d.setFacelets(state.facelets);
  updateSolutionUi();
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

function renderGrid() {
  const nine = getFaceStickers(state.facelets, state.activeFace);
  els["face-grid"].innerHTML = "";
  els["face-grid"].dataset.face = state.activeFace;
  nine.forEach((color, i) => {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "sticker" + (i === 4 ? " is-center" : "");
    cell.style.background = COLOR_HEX[color] || COLOR_HEX["?"];
    cell.title = i === 4 ? "中心色固定（決定方位）" : "點一下上色";
    cell.disabled = i === 4;
    cell.addEventListener("click", () => {
      if (i === 4) return;
      state.facelets = setSticker(state.facelets, state.activeFace, i, state.brush);
      syncCenters();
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
  setStatus(
    mode === "manual"
      ? "手動模式：選顏色，再點 3×3 格子。中心色已鎖定。"
      : mode === "photo"
        ? "拍照模式：對準一面 → 擷取 → 自動讀色，不對再手動改。"
        : "錄影模式：開啟鏡頭或錄一段，再擷取目前畫面讀色。"
  );
}

function initSolver() {
  solver = new Worker(new URL("./solver-worker.js", import.meta.url));
  solver.onmessage = (ev) => {
    const data = ev.data || {};
    if (data.type === "ready") {
      solverReady = true;
      solverWaiters.splice(0).forEach((fn) => fn());
      setStatus("解法引擎就緒。設定方塊後按「開始解」", "ok");
      return;
    }
    if (data.type === "error") {
      setStatus("解法引擎啟動失敗：" + data.error, "bad");
    }
  };
  solver.onerror = (err) => {
    setStatus("Worker 錯誤：" + err.message, "bad");
  };
}

function whenSolverReady() {
  if (solverReady) return Promise.resolve();
  return new Promise((resolve) => solverWaiters.push(resolve));
}

let solveReqId = 0;
function solveFacelets(facelets) {
  return whenSolverReady().then(
    () =>
      new Promise((resolve) => {
        const id = ++solveReqId;
        const onMsg = (ev) => {
          const data = ev.data || {};
          if (data.type !== "result" || data.id !== id) return;
          solver.removeEventListener("message", onMsg);
          resolve(data);
        };
        solver.addEventListener("message", onMsg);
        solver.postMessage({ type: "solve", id, facelets: faceletsToString(facelets) });
      })
  );
}

async function onSolve() {
  syncCenters();
  const errors = validateColorCounts(state.facelets);
  if (errors.length) {
    setStatus(errors[0], "bad");
    return;
  }
  state.solving = true;
  els["btn-solve"].disabled = true;
  setStatus("計算解法中…");
  const result = await solveFacelets(state.facelets);
  state.solving = false;
  els["btn-solve"].disabled = false;
  if (!result.ok) {
    setStatus("無法求解：" + (result.error || "狀態可能不合法（缺角／翻邊）"), "bad");
    return;
  }
  state.solution = parseMoves(result.solution);
  state.step = 0;
  // Keep logical + 3D in sync at scramble state
  cube3d.setFacelets(state.facelets);
  updateSolutionUi();
  if (!state.solution.length) {
    setStatus("已經是復原狀態！", "ok");
  } else {
    setStatus(`找到 ${state.solution.length} 步。跟著 3D 或逐步按鈕操作實體方塊。`, "ok");
  }
}

function updateSolutionUi() {
  const list = els["solution-list"];
  list.innerHTML = "";
  state.solution.forEach((m, i) => {
    const li = document.createElement("li");
    li.className = "move" + (i === state.step ? " is-current" : i < state.step ? " is-done" : "");
    li.innerHTML = `<strong>${m}</strong><span>${MOVE_HINT[m] || ""}</span>`;
    li.addEventListener("click", () => jumpToStep(i));
    list.appendChild(li);
  });
  const total = state.solution.length;
  els["solution-meta"].textContent = total
    ? `步驟 ${Math.min(state.step + 1, total)}／${total}`
    : "尚無解法";
}

async function jumpToStep(target) {
  // Rebuild from original facelets + moves[0..target)
  // We store original at solution time — keep a snapshot
  if (!state.solutionFacelets) return;
  const applied = applyMoves(state.solutionFacelets, state.solution.slice(0, target));
  state.facelets = applied.slice();
  state.step = target;
  cube3d.setFacelets(state.facelets);
  updateSolutionUi();
}

async function onScramble() {
  cube3d.stopPlayback();
  const moves = scrambleMoves(24);
  state.facelets = applyMoves(createSolvedFacelets(), moves);
  state.solution = [];
  state.step = 0;
  state.solutionFacelets = null;
  setStatus("打亂動畫中…");
  const prevSpeed = cube3d.speed;
  cube3d.setSpeed(Math.max(prevSpeed, 2.2));
  cube3d.setFacelets(createSolvedFacelets());
  await cube3d.playMoves(moves);
  cube3d.setSpeed(prevSpeed);
  cube3d.setFacelets(state.facelets);
  paintUi();
  setStatus("已打亂。可按「開始解」或繼續手動改色。");
}

function onReset() {
  state.facelets = lockCenters(createSolvedFacelets().map((c, i) => ((i % 9) === 4 ? c : "?")));
  // Actually reset to solved for convenience of demo, with option — user asked for setup helper
  // Better: reset to solved fully painted so 3D looks good, empty for input faces optional
  state.facelets = createSolvedFacelets();
  state.solution = [];
  state.step = 0;
  state.solutionFacelets = null;
  cube3d.stopPlayback();
  paintUi();
  setStatus("已復原成完整方塊。可打亂，或清空後手動輸入。");
}

function onClearPaint() {
  state.facelets = lockCenters(createSolvedFacelets().map((c, i) => ((i % 9) === 4 ? c : "?")));
  state.solution = [];
  state.step = 0;
  state.solutionFacelets = null;
  cube3d.stopPlayback();
  paintUi();
  setStatus("已清空貼色（中心保留）。依序塗六面，或用相機讀色。");
}

async function stepForward() {
  if (!state.solution.length || state.step >= state.solution.length) return;
  if (!state.solutionFacelets) {
    state.solutionFacelets = state.facelets.slice();
  }
  const move = state.solution[state.step];
  state.facelets = applyMoves(state.facelets, [move]);
  state.step += 1;
  updateSolutionUi();
  await cube3d.playMoves([move]);
  cube3d.setFacelets(state.facelets);
  if (state.step >= state.solution.length && isSolved(state.facelets)) {
    setStatus("完成！方塊已復原。", "ok");
  }
}

async function stepBack() {
  if (!state.solution.length || state.step <= 0 || !state.solutionFacelets) return;
  const target = state.step - 1;
  const applied = applyMoves(state.solutionFacelets, state.solution.slice(0, target));
  state.facelets = applied;
  state.step = target;
  cube3d.setFacelets(state.facelets);
  updateSolutionUi();
}

async function playAll() {
  if (!state.solution.length) return;
  if (!state.solutionFacelets) state.solutionFacelets = state.facelets.slice();
  // Play remaining moves
  const rest = state.solution.slice(state.step);
  for (let i = 0; i < rest.length; i++) {
    const move = rest[i];
    state.facelets = applyMoves(state.facelets, [move]);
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
    try {
      state.recorder.stop();
    } catch (_) {}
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

function captureAndApplyFace() {
  const video = els.video;
  if (!video.videoWidth) {
    setStatus("還沒有畫面。請開鏡頭、上傳照片，或先錄影。", "bad");
    return;
  }
  const region = defaultSquareRegion(video.videoWidth, video.videoHeight, 0.14);
  const colors = sampleFaceColors(video, region);
  // Keep center locked to face identity
  colors[4] = state.activeFace;
  state.facelets = setFaceStickers(state.facelets, state.activeFace, colors);
  syncCenters();
  paintUi();
  setStatus(`${FACE_NAMES[state.activeFace]} 已讀色。不準就點格子手動改，或換下一面。`, "ok");
}

function onPhotoFile(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    // Draw to video-sized canvas pathway: use image as drawImage source via temp canvas displayed in video? 
    // Simpler: sample directly from image
    const region = defaultSquareRegion(img.naturalWidth, img.naturalHeight, 0.1);
    const colors = sampleFaceColors(img, region);
    colors[4] = state.activeFace;
    state.facelets = setFaceStickers(state.facelets, state.activeFace, colors);
    syncCenters();
    paintUi();
    // Also show preview on video element via canvas stream if possible
    const c = els["capture-canvas"];
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext("2d").drawImage(img, 0, 0);
    c.hidden = false;
    setStatus(`已從照片讀取 ${FACE_NAMES[state.activeFace]}。可手動微調。`, "ok");
    URL.revokeObjectURL(url);
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    setStatus("照片讀取失敗。", "bad");
  };
  img.src = url;
}

function bindEvents() {
  els["mode-manual"].addEventListener("click", () => setMode("manual"));
  els["mode-photo"].addEventListener("click", () => setMode("photo"));
  els["mode-video"].addEventListener("click", () => setMode("video"));

  els["btn-solve"].addEventListener("click", async () => {
    await onSolve();
    if (state.solution.length) {
      state.solutionFacelets = state.facelets.slice();
    }
  });
  els["btn-scramble"].addEventListener("click", () => onScramble());
  els["btn-reset"].addEventListener("click", () => onReset());
  $("btn-clear").addEventListener("click", () => onClearPaint());

  els["btn-play"].addEventListener("click", () => playAll());
  els["btn-step"].addEventListener("click", () => stepForward());
  els["btn-prev"].addEventListener("click", () => stepBack());
  els["btn-stop"].addEventListener("click", () => stopPlay());
  els.speed.addEventListener("input", () => {
    cube3d.setSpeed(Number(els.speed.value));
  });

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
  initSolver();
  cube3d = new Cube3D(els.stage);
  state.facelets = createSolvedFacelets();
  paintUi();
  setMode("manual");
  bindEvents();
  cube3d.setSpeed(Number(els.speed.value));
  setStatus("解方塊工作台就緒。可打亂測試，或清空後用手動／拍照／錄影設定。");
}

boot();
