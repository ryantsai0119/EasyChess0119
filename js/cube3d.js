import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { COLOR_HEX, FACES } from "./cube-state.js";

const CUBIE = 0.92;
const GAP = 1.05;

/** Logical cubie coords -1..1 on each axis. */
function cubiePositions() {
  const list = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        if (x === 0 && y === 0 && z === 0) continue;
        list.push({ x, y, z });
      }
    }
  }
  return list;
}

/**
 * Facelet index for a sticker on cubie (x,y,z) facing outward normal.
 * Uses Kociemba facelet order.
 */
function faceletIndex(x, y, z, face) {
  // Kociemba facelet order; each face is row-major as drawn in the classic net.
  switch (face) {
    case "U": // from above, F toward bottom of diagram
      return 0 + (z + 1) * 3 + (x + 1);
    case "R": // from right, U top, F toward left of diagram
      return 9 + (1 - y) * 3 + (1 - z);
    case "F": // from front, U top
      return 18 + (1 - y) * 3 + (x + 1);
    case "D": // F toward top of diagram
      return 27 + (1 - z) * 3 + (x + 1);
    case "L": // from left, U top, F toward right of diagram
      return 36 + (1 - y) * 3 + (z + 1);
    case "B": // from back, U top, R toward left of diagram
      return 45 + (1 - y) * 3 + (1 - x);
    default:
      return -1;
  }
}

function materialsForCubie(x, y, z, facelets) {
  // BoxGeometry material order: +x, -x, +y, -y, +z, -z
  const faces = [
    x === 1 ? "R" : null,
    x === -1 ? "L" : null,
    y === 1 ? "U" : null,
    y === -1 ? "D" : null,
    z === 1 ? "F" : null,
    z === -1 ? "B" : null
  ];
  return faces.map((face) => {
    let color = 0x1a1e24;
    if (face) {
      const idx = faceletIndex(x, y, z, face);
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

const MOVE_AXIS = {
  U: { axis: new THREE.Vector3(0, 1, 0), dir: -1, layer: (c) => c.userData.y === 1 },
  D: { axis: new THREE.Vector3(0, 1, 0), dir: 1, layer: (c) => c.userData.y === -1 },
  R: { axis: new THREE.Vector3(1, 0, 0), dir: -1, layer: (c) => c.userData.x === 1 },
  L: { axis: new THREE.Vector3(1, 0, 0), dir: 1, layer: (c) => c.userData.x === -1 },
  F: { axis: new THREE.Vector3(0, 0, 1), dir: -1, layer: (c) => c.userData.z === 1 },
  B: { axis: new THREE.Vector3(0, 0, 1), dir: 1, layer: (c) => c.userData.z === -1 }
};

function turnsFromMove(move) {
  const suffix = move.slice(1);
  if (suffix === "2") return 2;
  if (suffix === "'" || suffix === "3") return -1;
  return 1;
}

export class Cube3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.facelets = null;
    this.animating = false;
    this.queue = [];
    this.speed = 1;
    this._pivot = null;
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
    this.controls.maxDistance = 14;
    this.controls.target.set(0, 0, 0);
    // One finger / left-drag: orbit freely around the cube.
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
      obj.traverse((n) => {
        if (n.geometry) n.geometry.dispose();
        if (n.material) {
          if (Array.isArray(n.material)) n.material.forEach((m) => m.dispose());
          else n.material.dispose();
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
    const geo = new THREE.BoxGeometry(CUBIE, CUBIE, CUBIE);
    for (const p of cubiePositions()) {
      const mats = materialsForCubie(p.x, p.y, p.z, this.facelets);
      const mesh = new THREE.Mesh(geo, mats);
      mesh.position.set(p.x * GAP, p.y * GAP, p.z * GAP);
      mesh.userData = { x: p.x, y: p.y, z: p.z };
      this.cubeRoot.add(mesh);
    }
  }

  highlightFace(face) {
    // Soft camera nudge toward the face being edited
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

  _animateMove(move) {
    const face = move[0];
    const meta = MOVE_AXIS[face];
    if (!meta) return Promise.resolve();

    const turns = turnsFromMove(move);
    const angle = (Math.PI / 2) * turns * meta.dir;
    const duration = (220 + Math.abs(turns) * 90) / this.speed;

    const pivot = new THREE.Group();
    this.cubeRoot.add(pivot);
    const layer = this.cubeRoot.children.filter(
      (c) => c !== pivot && c.isMesh && meta.layer(c)
    );
    for (const c of layer) pivot.attach(c);

    const start = performance.now();
    const q0 = pivot.quaternion.clone();
    const q1 = new THREE.Quaternion().setFromAxisAngle(meta.axis, angle);

    return new Promise((resolve) => {
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const e = 1 - Math.pow(1 - t, 3);
        pivot.quaternion.copy(q0).slerp(q1, e);
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          pivot.quaternion.copy(q1);
          // Snap cubie logical coords & reparent
          const snapped = [...pivot.children];
          for (const c of snapped) {
            this.cubeRoot.attach(c);
            c.position.x = Math.round(c.position.x / GAP) * GAP;
            c.position.y = Math.round(c.position.y / GAP) * GAP;
            c.position.z = Math.round(c.position.z / GAP) * GAP;
            c.userData.x = Math.round(c.position.x / GAP);
            c.userData.y = Math.round(c.position.y / GAP);
            c.userData.z = Math.round(c.position.z / GAP);
            // Snap rotation to 90°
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

export { FACES };
