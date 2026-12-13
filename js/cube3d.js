import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { COLOR_HEX } from "./cube-state.js";

function coordsForSize(n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(i - (n - 1) / 2);
  return out;
}

function faceletIndex(n, x, y, z, face) {
  const half = (n - 1) / 2;
  const toIdx = (a) => Math.round(a + half);
  if (face === "U") return 0 * n * n + toIdx(z) * n + toIdx(x);
  if (face === "R") return 1 * n * n + (n - 1 - toIdx(y)) * n + (n - 1 - toIdx(z));
  if (face === "F") return 2 * n * n + (n - 1 - toIdx(y)) * n + toIdx(x);
  if (face === "D") return 3 * n * n + (n - 1 - toIdx(z)) * n + toIdx(x);
  if (face === "L") return 4 * n * n + (n - 1 - toIdx(y)) * n + toIdx(z);
  if (face === "B") return 5 * n * n + (n - 1 - toIdx(y)) * n + (n - 1 - toIdx(x));
  return -1;
}

function materialsForCubie(n, x, y, z, facelets) {
  const half = (n - 1) / 2;
  const faces = [
    x === half ? "R" : null,
    x === -half ? "L" : null,
    y === half ? "U" : null,
    y === -half ? "D" : null,
    z === half ? "F" : null,
    z === -half ? "B" : null
  ];
  return faces.map((face) => {
    let color = 0x1a1e24;
    if (face) {
      const idx = faceletIndex(n, x, y, z, face);
      const letter = facelets[idx] || "?";
      color = new THREE.Color(COLOR_HEX[letter] || COLOR_HEX["?"]);
    }
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.42,
      metalness: 0.08
    });
  });
}

function parseMove(move) {
  const m = String(move).trim();
  let i = 0;
  let face = m[i++];
  if (face >= "a" && face <= "z") face = face.toUpperCase();
  let wide = false;
  if (m[i] === "w" || m[i] === "W") {
    wide = true;
    i++;
  }
  const suffix = m.slice(i);
  let turns = 1;
  if (suffix === "2") turns = 2;
  else if (suffix === "'" || suffix === "3") turns = -1;
  return { face, wide, turns };
}

export class Cube3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.size = 3;
    this.gap = 1.05;
    this.cubie = 0.92;
    this.facelets = null;
    this.animating = false;
    this.queue = [];
    this.speed = 1;
    this._raf = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    this.camera.position.set(5.2, 4.4, 6.2);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enableRotate = true;
    this.controls.enableZoom = true;
    this.controls.enablePan = true;
    this.controls.rotateSpeed = 0.9;
    this.controls.zoomSpeed = 0.9;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 16;
    this.controls.target.set(0, 0, 0);
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN
    };
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN
    };
    canvas.style.touchAction = "none";
    canvas.style.cursor = "grab";
    canvas.addEventListener("pointerdown", () => {
      canvas.style.cursor = "grabbing";
    });
    window.addEventListener("pointerup", () => {
      canvas.style.cursor = "grab";
    });

    const amb = new THREE.AmbientLight(0xffffff, 0.72);
    const key = new THREE.DirectionalLight(0xffffff, 0.85);
    key.position.set(4, 8, 5);
    const fill = new THREE.DirectionalLight(0x88ccee, 0.35);
    fill.position.set(-5, 2, -3);
    this.scene.add(amb, key, fill);

    this.cubeRoot = new THREE.Group();
    this.scene.add(this.cubeRoot);

    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
    this.resize();
    this._loop();
  }

  setSize(n) {
    this.size = n === 4 ? 4 : 3;
    this.gap = this.size === 4 ? 0.92 : 1.05;
    this.cubie = this.size === 4 ? 0.82 : 0.92;
    this.camera.position.set(
      this.size === 4 ? 6.4 : 5.2,
      this.size === 4 ? 5.4 : 4.4,
      this.size === 4 ? 7.4 : 6.2
    );
  }

  resize() {
    const parent = this.canvas.parentElement || this.canvas;
    const w = parent.clientWidth || 640;
    const h = parent.clientHeight || 420;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    window.removeEventListener("resize", this._onResize);
    cancelAnimationFrame(this._raf);
    this.controls.dispose();
    this.renderer.dispose();
  }

  clearCubies() {
    while (this.cubeRoot.children.length) {
      const obj = this.cubeRoot.children.pop();
      obj.traverse((node) => {
        if (node.geometry) node.geometry.dispose();
        if (node.material) {
          if (Array.isArray(node.material)) node.material.forEach((m) => m.dispose());
          else node.material.dispose();
        }
      });
    }
  }

  setFacelets(facelets, { rebuild = true } = {}) {
    this.facelets = facelets.slice();
    if (rebuild) this.rebuild();
  }

  rebuild() {
    this.clearCubies();
    const n = this.size;
    const geo = new THREE.BoxGeometry(this.cubie, this.cubie, this.cubie);
    const coords = coordsForSize(n);
    const half = (n - 1) / 2;
    for (const x of coords) {
      for (const y of coords) {
        for (const z of coords) {
          if (Math.abs(x) < half && Math.abs(y) < half && Math.abs(z) < half) continue;
          const mats = materialsForCubie(n, x, y, z, this.facelets);
          const mesh = new THREE.Mesh(geo, mats);
          mesh.position.set(x * this.gap, y * this.gap, z * this.gap);
          mesh.userData = { x, y, z };
          this.cubeRoot.add(mesh);
        }
      }
    }
  }

  highlightFace(face) {
    const look = {
      U: [0, 6, 0.01],
      D: [0, -6, 0.01],
      F: [0, 0, 6],
      B: [0, 0, -6],
      R: [6, 0, 0],
      L: [-6, 0, 0]
    };
    if (!face || !look[face]) return;
    const [x, y, z] = look[face];
    this.camera.position.lerp(new THREE.Vector3(x, y + 2, z + 2), 0.35);
    this.controls.update();
  }

  enqueueMoves(moves) {
    for (const m of moves) this.queue.push(m);
    if (!this.animating) this._drain();
  }

  async playMoves(moves, { resetQueue = true } = {}) {
    if (resetQueue) this.queue = [];
    return new Promise((resolve) => {
      this._onQueueEmpty = resolve;
      this.enqueueMoves(moves);
      if (!moves.length) {
        this._onQueueEmpty = null;
        resolve();
      }
    });
  }

  stopPlayback() {
    this.queue = [];
    this._onQueueEmpty = null;
  }

  setSpeed(mult) {
    this.speed = Math.max(0.35, Math.min(3, mult));
  }

  _drain() {
    if (!this.queue.length) {
      this.animating = false;
      if (this._onQueueEmpty) {
        const done = this._onQueueEmpty;
        this._onQueueEmpty = null;
        done();
      }
      return;
    }
    const move = this.queue.shift();
    this.animating = true;
    this._animateMove(move).then(() => this._drain());
  }

  _layerSelector(face, wide) {
    const half = (this.size - 1) / 2;
    const outer = half;
    const inner = half - 1;
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    if (face === "U") return (c) => near(c.userData.y, outer) || (wide && near(c.userData.y, inner));
    if (face === "D") return (c) => near(c.userData.y, -outer) || (wide && near(c.userData.y, -inner));
    if (face === "R") return (c) => near(c.userData.x, outer) || (wide && near(c.userData.x, inner));
    if (face === "L") return (c) => near(c.userData.x, -outer) || (wide && near(c.userData.x, -inner));
    if (face === "F") return (c) => near(c.userData.z, outer) || (wide && near(c.userData.z, inner));
    if (face === "B") return (c) => near(c.userData.z, -outer) || (wide && near(c.userData.z, -inner));
    return () => false;
  }

  _axisDir(face) {
    if (face === "U") return { axis: new THREE.Vector3(0, 1, 0), dir: -1 };
    if (face === "D") return { axis: new THREE.Vector3(0, 1, 0), dir: 1 };
    if (face === "R") return { axis: new THREE.Vector3(1, 0, 0), dir: -1 };
    if (face === "L") return { axis: new THREE.Vector3(1, 0, 0), dir: 1 };
    if (face === "F") return { axis: new THREE.Vector3(0, 0, 1), dir: -1 };
    if (face === "B") return { axis: new THREE.Vector3(0, 0, 1), dir: 1 };
    return { axis: new THREE.Vector3(0, 1, 0), dir: 1 };
  }

  _animateMove(move) {
    const { face, wide, turns } = parseMove(move);
    const { axis, dir } = this._axisDir(face);
    const layerOf = this._layerSelector(face, wide);
    const angle = (Math.PI / 2) * turns * dir;
    const duration = (220 + Math.abs(turns) * 90) / this.speed;
    const gap = this.gap;

    const pivot = new THREE.Group();
    this.cubeRoot.add(pivot);
    const layer = this.cubeRoot.children.filter((c) => c !== pivot && c.isMesh && layerOf(c));
    for (const c of layer) pivot.attach(c);

    const start = performance.now();
    const q0 = pivot.quaternion.clone();
    const q1 = new THREE.Quaternion().setFromAxisAngle(axis, angle);

    return new Promise((resolve) => {
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const e = 1 - Math.pow(1 - t, 3);
        pivot.quaternion.copy(q0).slerp(q1, e);
        if (t < 1) requestAnimationFrame(step);
        else {
          pivot.quaternion.copy(q1);
          const snapped = [...pivot.children];
          for (const c of snapped) {
            this.cubeRoot.attach(c);
            c.position.x = Math.round(c.position.x / gap) * gap;
            c.position.y = Math.round(c.position.y / gap) * gap;
            c.position.z = Math.round(c.position.z / gap) * gap;
            c.userData.x = Math.round((c.position.x / gap) * 2) / 2;
            c.userData.y = Math.round((c.position.y / gap) * 2) / 2;
            c.userData.z = Math.round((c.position.z / gap) * 2) / 2;
            c.rotation.x = Math.round(c.rotation.x / (Math.PI / 2)) * (Math.PI / 2);
            c.rotation.y = Math.round(c.rotation.y / (Math.PI / 2)) * (Math.PI / 2);
            c.rotation.z = Math.round(c.rotation.z / (Math.PI / 2)) * (Math.PI / 2);
          }
          this.cubeRoot.remove(pivot);
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  _loop() {
    this._raf = requestAnimationFrame(() => this._loop());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
