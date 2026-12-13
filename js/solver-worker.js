/* global Cube */
importScripts("../vendor/cubejs/cube.js", "../vendor/cubejs/solve.js");

let ready = false;
let readyError = null;

try {
  Cube.initSolver();
  ready = true;
  postMessage({ type: "ready" });
} catch (err) {
  readyError = String(err && err.message ? err.message : err);
  postMessage({ type: "error", error: readyError });
}

onmessage = function (ev) {
  const data = ev.data || {};
  if (data.type === "ping") {
    postMessage({ type: ready ? "ready" : "error", error: readyError, id: data.id });
    return;
  }
  if (data.type !== "solve") return;
  const id = data.id;
  if (!ready) {
    postMessage({ type: "result", id, ok: false, error: readyError || "solver not ready" });
    return;
  }
  try {
    const facelets = String(data.facelets || "");
    if (facelets.length !== 54 || /[^URFDLB]/.test(facelets)) {
      postMessage({
        type: "result",
        id,
        ok: false,
        error: "面色字串必須是 54 個 U/R/F/D/L/B"
      });
      return;
    }
    const cube = Cube.fromString(facelets);
    const solution = cube.solve(data.maxDepth || 22);
    postMessage({ type: "result", id, ok: true, solution: solution || "" });
  } catch (err) {
    postMessage({
      type: "result",
      id,
      ok: false,
      error: String(err && err.message ? err.message : err)
    });
  }
};
