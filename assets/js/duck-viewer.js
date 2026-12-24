// DuckViewer: trình xem STL dùng chung cho cả trang.
// - load():            dựng cụm lắp ráp từ models/manifest.json (hoặc mô hình tạm nếu chưa có STL)
// - loadSingle(url):   xem riêng một file STL (tab Tệp)
// - addFiles(files):   thêm STL từ máy người dùng (chỉ hiển thị cục bộ)

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildPlaceholderDuck } from './placeholder-duck.js';

export const PALETTE = ['#f2f2ef', '#ffc83d', '#4a4f5a', '#ff8a3d', '#7cc6fe', '#9bd18b', '#e86a92', '#b8a9ff'];
const FIT_SIZE = 2; // mô hình luôn được chuẩn hoá về kích thước lớn nhất = 2 đơn vị cảnh
const HIGHLIGHT = new THREE.Color('#ffc83d');
const ACTIVE_GLOW = new THREE.Color('#ffd166');
const ZERO_COLOR = new THREE.Color(0x000000);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const VIEWS = {
  iso: [1, 0.55, 1.15],
  front: [0, 0.12, 1],
  side: [1, 0.12, 0],
  back: [0, 0.12, -1],
  top: [0.0001, 1, 0.0001],
};
const SPEEDS = [0.5, 1, 2];

// Các file STL chỉ có 1 bản trong print.zip nhưng dùng cho cả 2 bên chân/hông
const AUTO_MIRROR_FILES = new Set([
  'roll_motor_top.stl',
  'roll_motor_bottom.stl',
  'knee_to_ankle_left_sheet.stl',
  'knee_to_ankle_right_sheet.stl',
  'leg_spacer.stl',
  'foot_top.stl',
  'foot_side.stl',
  'foot_bottom_pla.stl',
  'foot_bottom_tpu.stl',
]);

const baseName = (path) => path.split('/').pop().replace(/\.stl$/i, '');
const fileKey = (p) => (p.file ? p.file.split('/').pop().toLowerCase() : '');
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

function mergeColoredGeometries(entries) {
  const parts = entries.map(({ geo: raw, color }) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    raw.dispose();
    return { g, color: new THREE.Color(color) };
  });

  let totalVerts = 0;
  for (const { g } of parts) totalVerts += g.attributes.position.count;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const { g, color } of parts) {
    const pos = g.attributes.position.array;
    const norm = g.attributes.normal.array;
    positions.set(pos, offset);
    normals.set(norm, offset);
    for (let i = 0; i < pos.length; i += 3) {
      colors[offset + i] = color.r;
      colors[offset + i + 1] = color.g;
      colors[offset + i + 2] = color.b;
    }
    offset += pos.length;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

/** Tạo hình khối servo STS3215 dễ nhận diện (vỏ xám xanh + sọc xanh + đĩa trục nhôm sáng). */
function buildServoGeometry(widthAlongShaft, height, length) {
  const body = new THREE.BoxGeometry(widthAlongShaft, height, length);

  const flange = new THREE.BoxGeometry(widthAlongShaft * 1.05, height * 0.16, length * 1.24);
  flange.translate(0, height * 0.24, 0);

  const labelBand = new THREE.BoxGeometry(widthAlongShaft * 1.02, height * 0.34, length * 0.56);

  const hornR = Math.min(height, length) * 0.36;
  const horn = new THREE.CylinderGeometry(hornR, hornR, widthAlongShaft * 1.22, 20);
  horn.rotateZ(Math.PI / 2);

  const screwCap = new THREE.CylinderGeometry(hornR * 0.36, hornR * 0.36, widthAlongShaft * 1.26, 14);
  screwCap.rotateZ(Math.PI / 2);

  return mergeColoredGeometries([
    { geo: body, color: '#5b6475' },
    { geo: flange, color: '#434b59' },
    { geo: labelBand, color: '#3b82f6' },
    { geo: horn, color: '#d8dee9' },
    { geo: screwCap, color: '#2b303a' },
  ]);
}

function ensureHudStyles() {
  if (document.getElementById('dv-asm-style')) return;
  const style = document.createElement('style');
  style.id = 'dv-asm-style';
  style.textContent = `
    .dv-asm-hud {
      position: absolute;
      left: 50%;
      bottom: 62px;
      transform: translateX(-50%);
      z-index: 4;
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: min(460px, calc(100% - 28px));
      max-width: calc(100% - 28px);
      padding: 8px 12px;
      border-radius: 12px;
      background: rgba(22, 22, 24, 0.84);
      border: 1px solid rgba(255, 255, 255, 0.12);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      color: #f2f2ef;
      font: 500 12px/1.3 Inter, system-ui, sans-serif;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
      pointer-events: auto;
    }
    .dv-asm-hud.hidden { display: none !important; }
    .dv-asm-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .dv-asm-btn {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.07);
      color: #f2f2ef;
      border-radius: 8px;
      padding: 4px 10px;
      font: 600 12px/1.2 Inter, system-ui, sans-serif;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s, border-color 0.15s, color 0.15s;
    }
    .dv-asm-btn:hover { background: rgba(255, 255, 255, 0.15); }
    .dv-asm-btn.on {
      background: #ffc83d;
      border-color: #ffc83d;
      color: #161616;
    }
    .dv-asm-range {
      flex: 1;
      min-width: 90px;
      accent-color: #ffc83d;
      cursor: pointer;
      height: 4px;
    }
    .dv-asm-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .dv-asm-stage {
      color: #d6d9e0;
      font-size: 11.5px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dv-asm-stage strong { color: #ffc83d; font-weight: 600; }
    .dv-asm-steps {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .dv-asm-step {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.05);
      color: #c5c8d0;
      border-radius: 6px;
      min-width: 24px;
      height: 22px;
      padding: 0 6px;
      font: 600 11px/1 "JetBrains Mono", monospace;
      cursor: pointer;
    }
    .dv-asm-step:hover { background: rgba(255, 255, 255, 0.14); color: #fff; }
    .dv-asm-step.on {
      background: rgba(255, 200, 61, 0.22);
      border-color: #ffc83d;
      color: #ffc83d;
    }
    @media (max-width: 640px) {
      .dv-asm-hud { bottom: 58px; padding: 7px 9px; }
      .dv-asm-steps { display: none; }
    }
  `;
  document.head.appendChild(style);
}

export class DuckViewer extends EventTarget {
  constructor(container, opts = {}) {
    super();
    this.container = container;
    this.opts = {
      manifestUrl: 'models/manifest.json',
      modelsBase: 'models/',
      autoRotate: false,
      pickable: true,
      assemblyControls: container?.id === 'docs-stage',
      background: '#161616',
      gridColor: 0x5a5a5a,
      shadowOpacity: 0.45,
      fitPadding: 1.25,
      ...opts,
    };
    this.parts = [];
    this.stages = [];
    this.hasStages = false;
    this.explode = 0;
    this.selected = null;
    this.units = 'mm';
    this.isPlaceholder = false;
    this.view = 'iso';
    this._tweens = [];
    this._visible = true;
    this._playing = false;
    this._playSpeed = 1;
    this._animConfig = { assembleMs: 3600, explodeMs: 2200, explodeScale: 0.36 };
    this._hud = null;
    this._wiringObserver = null;
    this._initScene();
    if (this.opts.assemblyControls) this._initAssemblyHud();
    if (container?.id === 'docs-stage') window.__duckViewer = this;
  }

  // ---------- Khởi tạo ----------
  _initScene() {
    const renderer = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.classList.add('dv-canvas');
    this.container.prepend(renderer.domElement);

    const scene = (this.scene = new THREE.Scene());
    const bg = new THREE.Color(this.opts.background);
    scene.background = bg;
    scene.fog = new THREE.Fog(bg, 7, 22);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    this.camera = new THREE.PerspectiveCamera(35, 1, 0.01, 200);
    this.camera.position.set(3.2, 2.2, 3.6);

    const controls = (this.controls = new OrbitControls(this.camera, renderer.domElement));
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotate = this.opts.autoRotate;
    controls.autoRotateSpeed = 1.2;
    controls.minDistance = 0.3;
    controls.maxDistance = 20;
    controls.maxPolarAngle = Math.PI * 0.9;
    controls.addEventListener('start', () => (this._tweens = this._tweens.filter((tw) => !tw.camera)));

    scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(3, 5, 2.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.5, far: 15 });
    key.shadow.normalBias = 0.02;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xdfe8ff, 0.7);
    rim.position.set(-4, 2, -3);
    scene.add(rim);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.ShadowMaterial({ opacity: this.opts.shadowOpacity }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = (this.grid = new THREE.GridHelper(60, 120, this.opts.gridColor, this.opts.gridColor));
    grid.material.transparent = true;
    grid.material.opacity = 0.55;
    grid.position.y = 0.0005;
    scene.add(grid);

    // model (chuẩn hoá tỉ lệ + đặt lên mặt đất) ⊃ assembly (xoay theo trục "lên" của CAD) ⊃ các chi tiết
    this.model = new THREE.Group();
    this.assembly = new THREE.Group();
    this.model.add(this.assembly);
    scene.add(this.model);

    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(this.container);
    this._resize();
    this._io = new IntersectionObserver(([e]) => (this._visible = e.isIntersecting));
    this._io.observe(this.container);

    if (this.opts.pickable) this._initPicking();
    renderer.setAnimationLoop((t) => this._tick(t));
  }

  _initAssemblyHud() {
    ensureHudStyles();
    const hud = document.createElement('div');
    hud.className = 'dv-asm-hud hidden';
    hud.innerHTML = `
      <div class="dv-asm-row">
        <button type="button" class="dv-asm-btn" data-act="play" title="Phát/tạm dừng animation lắp ráp">▶ Lắp ráp</button>
        <input type="range" class="dv-asm-range" min="0" max="100" step="0.5" value="100" aria-label="Tiến độ lắp ráp" />
        <button type="button" class="dv-asm-btn" data-act="speed" title="Đổi tốc độ phát">1×</button>
      </div>
      <div class="dv-asm-meta">
        <span class="dv-asm-stage"></span>
        <div class="dv-asm-steps"></div>
      </div>
    `;
    this.container.appendChild(hud);

    const playBtn = hud.querySelector('[data-act="play"]');
    const speedBtn = hud.querySelector('[data-act="speed"]');
    const range = hud.querySelector('.dv-asm-range');
    const stageEl = hud.querySelector('.dv-asm-stage');
    const stepsEl = hud.querySelector('.dv-asm-steps');

    playBtn.addEventListener('click', () => {
      if (this._playing) this.pauseAssembly();
      else this.playAssembly({ fromStart: this.assemblyProgress >= 0.99 });
    });

    speedBtn.addEventListener('click', () => {
      const idx = (SPEEDS.indexOf(this._playSpeed) + 1) % SPEEDS.length;
      this.setPlaybackSpeed(SPEEDS[idx]);
    });

    range.addEventListener('input', () => {
      this.pauseAssembly();
      this.setAssemblyProgress(Number(range.value) / 100);
    });

    stepsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-stage]');
      if (!btn) return;
      this.jumpToStage(Number(btn.dataset.stage));
    });

    this._hud = { el: hud, playBtn, speedBtn, range, stageEl, stepsEl };

    const wiringEls = ['wiring-overlay', 'wiring-live']
      .map((id) => this.container.querySelector(`#${id}`))
      .filter(Boolean);
    if (wiringEls.length) {
      this._wiringObserver = new MutationObserver(() => this._updateHudVisibility());
      for (const el of wiringEls) {
        this._wiringObserver.observe(el, { attributes: true, attributeFilter: ['class'] });
      }
    }
  }

  _isWiringVisible() {
    for (const id of ['wiring-overlay', 'wiring-live']) {
      const el = this.container.querySelector(`#${id}`);
      if (el && !el.classList.contains('hidden')) return true;
    }
    return false;
  }

  _updateHudVisibility() {
    if (!this._hud) return;
    const hide = this.parts.length <= 1 || this._isWiringVisible();
    this._hud.el.classList.toggle('hidden', hide);
    if (hide && this._playing) this.pauseAssembly();
  }

  _rebuildHudSteps() {
    if (!this._hud) return;
    const { stepsEl } = this._hud;
    if (!this.stages.length) {
      stepsEl.innerHTML = '';
      return;
    }
    stepsEl.innerHTML =
      `<button type="button" class="dv-asm-step" data-stage="0" title="Tách rời toàn bộ">0</button>` +
      this.stages
        .map(
          (st, i) =>
            `<button type="button" class="dv-asm-step" data-stage="${i + 1}" title="Bước ${i + 1}: ${escapeHtml(st.name)}">${i + 1}</button>`,
        )
        .join('');
  }

  _updateHud() {
    if (!this._hud) return;
    const { playBtn, speedBtn, range, stageEl, stepsEl } = this._hud;
    const pct = Math.round(this.assemblyProgress * 100);
    range.value = String(pct);
    playBtn.textContent = this._playing ? '⏸ Tạm dừng' : pct >= 99 ? '↻ Xem lại' : '▶ Lắp ráp';
    playBtn.classList.toggle('on', this._playing);
    speedBtn.textContent = `${this._playSpeed}×`;

    const cur = this.currentStage;
    if (pct <= 1) {
      stageEl.innerHTML = `<strong>Tách rời (0%)</strong> · ${this.parts.length} chi tiết`;
    } else if (pct >= 99) {
      stageEl.innerHTML = `<strong>Hoàn tất lắp ráp (100%)</strong> · ${this.parts.length} chi tiết`;
    } else if (cur) {
      stageEl.innerHTML = `<strong>Bước ${cur.index}/${cur.total}</strong> · ${escapeHtml(cur.name)} (${pct}%)`;
    } else {
      stageEl.innerHTML = `<strong>Tiến độ lắp ráp</strong> · ${pct}%`;
    }

    const activeIdx = pct <= 1 ? 0 : cur ? cur.index : this.stages.length;
    stepsEl.querySelectorAll('button[data-stage]').forEach((b) => {
      b.classList.toggle('on', Number(b.dataset.stage) === activeIdx);
    });
  }

  _resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _initPicking() {
    const el = this.renderer.domElement;
    const ray = new THREE.Raycaster();
    let down = null;
    el.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    el.addEventListener('pointerup', (e) => {
      if (!down || !this.controls.enabled || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      const r = el.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1,
      );
      ray.setFromCamera(ndc, this.camera);
      const meshes = this.parts.filter((p) => p.visible).map((p) => p.mesh);
      const hit = ray.intersectObjects(meshes, false)[0];
      this.select(hit ? hit.object.userData.part : null);
    });
  }

  _tick(time) {
    if (!this._visible) return;
    const now = time || performance.now();
    const active = [];
    const finished = [];

    for (const tw of this._tweens) {
      tw.last ??= now;
      const dt = Math.min(100, Math.max(0, now - tw.last));
      tw.last = now;
      tw.elapsed = (tw.elapsed ?? 0) + dt * (tw.useSpeed ? this._playSpeed : 1);
      const k = tw.ms > 0 ? Math.min(1, tw.elapsed / tw.ms) : 1;
      const eased = tw.linear ? k : easeOutCubic(k);
      tw.step(eased);
      if (k < 1) active.push(tw);
      else finished.push(tw);
    }

    this._tweens = active;
    for (const tw of finished) tw.done?.();

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  _emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  // ---------- Tải mô hình ----------
  async load() {
    let manifest = null;
    try {
      const res = await fetch(this.opts.manifestUrl, { cache: 'no-cache' });
      if (res.ok) manifest = await res.json();
    } catch (err) {
      console.warn('Không đọc được manifest:', err);
    }
    this.manifest = manifest;
    this._animConfig = {
      assembleMs: 3600,
      explodeMs: 2200,
      explodeScale: 0.36,
      ...(manifest?.animation || {}),
    };
    this.stages = Array.isArray(manifest?.stages) ? manifest.stages : [];

    const entries = (manifest?.parts || []).filter((p) => p && p.file);
    this.clear();

    if (!entries.length) {
      this.isPlaceholder = true;
      this.units = 'cm';
      this.stages = [];
      this._setUpAxis('y');
      buildPlaceholderDuck().forEach((p) => this._createPart(p));
      this._finish();
      return;
    }

    this.isPlaceholder = false;
    this.units = manifest.units || 'mm';
    this._setUpAxis(manifest.upAxis || 'z');
    await this._loadEntries(
      entries.map((p, i) => ({
        ...p,
        index: i,
        url: this.opts.modelsBase + encodeURI(p.file),
        color: p.color || PALETTE[i % PALETTE.length],
      })),
    );
  }

  /** Xem riêng một file STL. */
  async loadSingle(url, { name, units = 'mm', upAxis = 'z', color = PALETTE[0] } = {}) {
    this.clear();
    this.isPlaceholder = false;
    this.stages = [];
    this.units = units;
    this._setUpAxis(upAxis);
    this.explode = 0;
    await this._loadEntries([{ url, file: url, name: name || baseName(url), group: 'Tệp', color, index: 0 }]);
  }

  async _loadEntries(entries) {
    const loader = new STLLoader();
    const token = (this._loadToken = Symbol());
    const cache = new Map();
    let done = 0;
    this._emit('progress', { done, total: entries.length });

    const loadGeom = (url) => {
      if (!cache.has(url)) cache.set(url, loader.loadAsync(url));
      return cache.get(url);
    };

    const loaded = await Promise.all(
      entries.map(async (p) => {
        try {
          const baseGeometry = await loadGeom(p.url);
          const geometry = baseGeometry.clone();
          return { ...p, geometry };
        } catch (err) {
          console.warn('Lỗi tải', p.url, err);
          this._emit('error', { file: p.file });
          return null;
        } finally {
          this._emit('progress', { done: ++done, total: entries.length });
        }
      }),
    );

    for (const promise of cache.values()) {
      promise.then((g) => g?.dispose?.()).catch(() => {});
    }

    if (token !== this._loadToken) {
      loaded.filter(Boolean).forEach((p) => p.geometry.dispose());
      return;
    }
    loaded.filter(Boolean).forEach((p) => this._createPart(p));
    this._finish();
  }

  /** Thêm file STL từ máy người dùng (chỉ hiển thị cục bộ, không upload đi đâu cả). */
  async addFiles(fileList) {
    const files = [...fileList].filter((f) => /\.stl$/i.test(f.name));
    if (!files.length) return 0;
    if (this.isPlaceholder) {
      this.clear();
      this.isPlaceholder = false;
      this.units = this.manifest?.units || 'mm';
      this._setUpAxis(this.manifest?.upAxis || 'z');
    }
    const loader = new STLLoader();
    for (const file of files) {
      try {
        const geometry = loader.parse(await file.arrayBuffer());
        this._createPart({
          geometry,
          name: baseName(file.name),
          group: 'Tệp cục bộ',
          file: file.name,
          local: true,
          color: PALETTE[this.parts.length % PALETTE.length],
        });
      } catch (err) {
        console.warn('Không đọc được', file.name, err);
        this._emit('error', { file: file.name });
      }
    }
    this._finish();
    return files.length;
  }

  clear() {
    this.pauseAssembly();
    this.select(null);
    for (const p of this.parts) {
      this.assembly.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.parts = [];
    this.hasStages = false;
    this._updateHudVisibility();
  }

  _setUpAxis(axis) {
    this.upAxis = axis;
    this.assembly.rotation.set(axis === 'z' ? -Math.PI / 2 : 0, 0, 0);
  }

  _createPart(p) {
    const { geometry } = p;
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    geometry.computeBoundingBox();

    const baseEmissive = p.emissive ? new THREE.Color(p.emissive) : ZERO_COLOR.clone();
    const baseEmissiveIntensity = p.emissive ? (p.emissiveIntensity ?? 0.4) : 0;

    const material = new THREE.MeshStandardMaterial({
      color: p.color,
      roughness: p.roughness ?? 0.55,
      metalness: p.metalness ?? 0.05,
      emissive: baseEmissive.clone(),
      emissiveIntensity: baseEmissiveIntensity,
      side: THREE.DoubleSide,
      vertexColors: !!(geometry.hasColors || geometry.attributes.color),
      wireframe: !!this.wireframe,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    if (p.position) mesh.position.fromArray(p.position);
    if (p.rotation) mesh.rotation.set(...p.rotation.map((d) => THREE.MathUtils.degToRad(d)));
    if (p.scale) {
      if (Array.isArray(p.scale)) mesh.scale.fromArray(p.scale);
      else mesh.scale.setScalar(p.scale);
    }

    const part = {
      id: `part-${this.parts.length}-${Math.random().toString(36).slice(2, 7)}`,
      index: p.index ?? this.parts.length,
      name: p.name || (p.file ? baseName(p.file) : 'Chi tiết'),
      group: p.group || 'Khác',
      file: p.file || null,
      url: p.url || null,
      qty: p.qty ?? 1,
      description: p.description || '',
      local: !!p.local,
      mirror: p.mirror,
      isMirror: !!p.isMirror,
      isDetail: !!p.isDetail,
      color: p.color,
      visible: true,
      stage: p.stage ?? null,
      start: typeof p.start === 'number' ? p.start : null,
      duration: typeof p.duration === 'number' ? p.duration : null,
      explodeDir: Array.isArray(p.explodeDir) ? p.explodeDir : null,
      explodeDistance: p.explodeDistance ?? 1,
      rotOffset: Array.isArray(p.explodeRotation)
        ? new THREE.Vector3(...p.explodeRotation.map((d) => THREE.MathUtils.degToRad(d)))
        : null,
      hasCustomPosition: Array.isArray(p.position),
      baseEmissive,
      baseEmissiveIntensity,
      triangles: (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3,
      size: geometry.boundingBox.getSize(new THREE.Vector3()),
      mesh,
    };
    mesh.name = part.name;
    mesh.userData.part = part;
    this.assembly.add(mesh);
    this.parts.push(part);
    return part;
  }

  _partBox(part) {
    part.mesh.updateMatrix();
    return part.mesh.geometry.boundingBox.clone().applyMatrix4(part.mesh.matrix);
  }

  _findSymmetryPlane(byFile) {
    const pairs = [
      ['left_cache.stl', 'right_cache.stl'],
      ['left_roll_to_pitch.stl', 'right_roll_to_pitch.stl'],
      ['left_antenna_holder.stl', 'right_antenna_holder.stl'],
      ['left_eye.stl', 'right_eye.stl'],
      ['neck_left_sheet.stl', 'neck_right_sheet.stl'],
    ];
    const upIdx = this.upAxis === 'z' ? 2 : this.upAxis === 'x' ? 0 : 1;
    const horizAxes = [0, 1, 2].filter((i) => i !== upIdx);
    const axisNames = ['x', 'y', 'z'];

    let best = null;
    for (const [lName, rName] of pairs) {
      const pL = byFile.get(lName);
      const pR = byFile.get(rName);
      if (!pL || !pR) continue;
      const cL = this._partBox(pL).getCenter(new THREE.Vector3());
      const cR = this._partBox(pR).getCenter(new THREE.Vector3());
      for (const idx of horizAxes) {
        const ax = axisNames[idx];
        const span = Math.abs(cL[ax] - cR[ax]);
        if (!best || span > best.span) {
          best = {
            axisIdx: idx,
            axis: ax,
            mid: (cL[ax] + cR[ax]) / 2,
            halfSpan: span / 2,
            span,
            rightSign: cR[ax] >= cL[ax] ? 1 : -1,
            source: lName,
          };
        }
      }
    }
    return best && best.span >= 1e-4 ? best : null;
  }

  /** Tự động nhân bản đối xứng các chi tiết chân/hông chỉ có 1 file STL trong print.zip. */
  _applySymmetryMirrors() {
    const byFile = new Map();
    for (const p of this.parts) {
      if (p.isMirror || p.isDetail || !p.file) continue;
      const key = fileKey(p);
      if (!byFile.has(key)) byFile.set(key, p);
    }

    const candidates = this.parts.filter(
      (p) => !p.isMirror && !p.isDetail && !p._mirrored && (p.mirror === true || (p.mirror !== false && AUTO_MIRROR_FILES.has(fileKey(p)))),
    );
    if (!candidates.length) return;

    const sym = this._findSymmetryPlane(byFile);
    if (!sym) return;
    const { axisIdx, axis, mid, halfSpan } = sym;

    const spawned = [];
    for (const p of candidates) {
      p._mirrored = true;
      const center = this._partBox(p).getCenter(new THREE.Vector3());
      if (Math.abs(center[axis] - mid) <= halfSpan * 0.05) continue;

      const cloned = p.mesh.geometry.clone();
      const geo = cloned.index ? cloned.toNonIndexed() : cloned;
      if (cloned.index) cloned.dispose();

      const pos = geo.attributes.position;
      const arr = pos.array;
      for (let i = 0; i < pos.count; i++) {
        arr[i * 3 + axisIdx] = -arr[i * 3 + axisIdx];
      }
      for (let i = 0; i + 2 < pos.count; i += 3) {
        const a = (i + 1) * 3;
        const b = (i + 2) * 3;
        for (let k = 0; k < 3; k++) {
          const tmp = arr[a + k];
          arr[a + k] = arr[b + k];
          arr[b + k] = tmp;
        }
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      geo.computeBoundingSphere();

      const mirroredPos = p.mesh.position.toArray();
      mirroredPos[axisIdx] = 2 * mid - mirroredPos[axisIdx];

      const mirroredExplode = p.explodeDir ? [...p.explodeDir] : null;
      if (mirroredExplode) mirroredExplode[axisIdx] = -mirroredExplode[axisIdx];

      const mirroredRot = [
        THREE.MathUtils.radToDeg(p.mesh.rotation.x),
        THREE.MathUtils.radToDeg(p.mesh.rotation.y),
        THREE.MathUtils.radToDeg(p.mesh.rotation.z),
      ];

      spawned.push(
        this._createPart({
          geometry: geo,
          index: p.index + 0.01,
          name: `${p.name} (đối diện)`,
          group: p.group,
          file: p.file,
          url: p.url,
          qty: p.qty,
          color: p.color,
          roughness: p.mesh.material.roughness,
          metalness: p.mesh.material.metalness,
          emissive: p.baseEmissiveIntensity > 0 ? `#${p.baseEmissive.getHexString()}` : undefined,
          emissiveIntensity: p.baseEmissiveIntensity,
          position: mirroredPos,
          rotation: mirroredRot,
          stage: p.stage,
          start: p.start,
          duration: p.duration,
          explodeDir: mirroredExplode,
          explodeDistance: p.explodeDistance,
          description: `Bản sao đối xứng tự động từ ${p.file} cho bên chân còn lại.`,
          isMirror: true,
        }),
      );
    }

    if (spawned.length) {
      console.info(
        `[DuckViewer] Đã tự động nhân bản ${spawned.length} chi tiết đối xứng qua trục ${axis.toUpperCase()} = ${mid.toFixed(2)} ${this.units}.`,
      );
    }
  }

  /** Bổ sung 2 ăng-ten tai, 2 thấu kính mắt và 14 servo STS3215 minh hoạ không có file STL trong print.zip. */
  _addVisualDetails() {
    if (this.isPlaceholder || this.parts.length < 6 || this.parts.some((p) => p.isDetail)) return;

    const byFile = new Map();
    for (const p of this.parts) {
      if (p.isMirror || p.isDetail || !p.file) continue;
      const key = fileKey(p);
      if (!byFile.has(key)) byFile.set(key, p);
    }

    const head = byFile.get('head.stl');
    if (!head) return;
    const sym = this._findSymmetryPlane(byFile);
    if (!sym) return;

    const upIdx = this.upAxis === 'z' ? 2 : this.upAxis === 'x' ? 0 : 1;
    const symIdx = sym.axisIdx;
    const fwdIdx = 3 - upIdx - symIdx;

    const headBox = this._partBox(head);
    const headCenter = headBox.getCenter(new THREE.Vector3());
    const headSize = headBox.getSize(new THREE.Vector3());
    const headHeight = headSize.getComponent(upIdx) || 1;

    const trunk = byFile.get('trunk_bottom.stl') || byFile.get('trunk_top.stl');
    const upSign = trunk
      ? headCenter.getComponent(upIdx) >= this._partBox(trunk).getCenter(new THREE.Vector3()).getComponent(upIdx)
        ? 1
        : -1
      : 1;
    const upVec = new THREE.Vector3().setComponent(upIdx, upSign);
    const rightVec = new THREE.Vector3().setComponent(symIdx, sym.rightSign);

    const eyeL = byFile.get('left_eye.stl');
    const eyeR = byFile.get('right_eye.stl');
    let fwdSign = 1;
    if (eyeL || eyeR) {
      const refEye = this._partBox(eyeR || eyeL).getCenter(new THREE.Vector3());
      fwdSign = refEye.getComponent(fwdIdx) >= headCenter.getComponent(fwdIdx) ? 1 : -1;
    }
    const fwdVec = new THREE.Vector3().setComponent(fwdIdx, fwdSign);

    // 1. Hai ăng-ten tai gắn trực tiếp vào left_antenna_holder.stl & right_antenna_holder.stl
    const antennaMounts = [
      { key: 'left_antenna_holder.stl', name: 'Ăng-ten tai trái (minh hoạ)', side: -1 },
      { key: 'right_antenna_holder.stl', name: 'Ăng-ten tai phải (minh hoạ)', side: 1 },
    ];
    for (const cfg of antennaMounts) {
      const holder = byFile.get(cfg.key);
      if (!holder) continue;
      const hBox = this._partBox(holder);
      const hCenter = hBox.getCenter(new THREE.Vector3());
      const hSize = hBox.getSize(new THREE.Vector3());

      const len = headHeight * 0.62;
      const rBase = THREE.MathUtils.clamp(
        Math.min(hSize.x, hSize.y, hSize.z) * 0.26,
        headHeight * 0.035,
        headHeight * 0.065,
      );
      const rTip = rBase * 0.55;

      const geo = new THREE.CylinderGeometry(rTip, rBase, len, 20);
      geo.translate(0, len * 0.5, 0);

      const dir = upVec
        .clone()
        .multiplyScalar(0.92)
        .addScaledVector(fwdVec, -0.32)
        .addScaledVector(rightVec, cfg.side * 0.16)
        .normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, dir);
      const anchor = hCenter.clone().addScaledVector(upVec, hSize.getComponent(upIdx) * 0.18);
      geo.applyMatrix4(new THREE.Matrix4().compose(anchor, quat, new THREE.Vector3(1, 1, 1)));
      geo.computeBoundingBox();

      this._createPart({
        geometry: geo,
        index: holder.index + 0.05,
        name: cfg.name,
        group: holder.group,
        color: '#2b2f38',
        roughness: 0.42,
        metalness: 0.2,
        stage: holder.stage ?? 5,
        start: Math.min(0.9, (holder.start ?? 0.84) + 0.03),
        duration: holder.duration ?? 0.1,
        explodeDir: holder.explodeDir ? [...holder.explodeDir] : [cfg.side * 0.65, 0.2, 1.55],
        description: 'Chi tiết minh hoạ gắn thêm (ăng-ten rời không có file STL trong print.zip).',
        isDetail: true,
      });
    }

    // 2. Hai thấu kính mắt đặt lọt lòng trong left_eye.stl & right_eye.stl
    const eyeMounts = [
      { key: 'left_eye.stl', name: 'Thấu kính mắt trái (minh hoạ)' },
      { key: 'right_eye.stl', name: 'Thấu kính mắt phải (minh hoạ)' },
    ];
    for (const cfg of eyeMounts) {
      const eye = byFile.get(cfg.key);
      if (!eye) continue;
      const eBox = this._partBox(eye);
      const eCenter = eBox.getCenter(new THREE.Vector3());
      const eSize = eBox.getSize(new THREE.Vector3());

      const radius = Math.min(eSize.getComponent(symIdx), eSize.getComponent(upIdx)) * 0.34;
      const depth = Math.max(eSize.getComponent(fwdIdx) * 0.32, radius * 0.2);
      if (radius <= 0) continue;

      const geo = new THREE.CylinderGeometry(radius, radius * 1.03, depth, 28);
      const quat = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, fwdVec);
      const anchor = eCenter.clone().addScaledVector(fwdVec, eSize.getComponent(fwdIdx) * 0.04);
      geo.applyMatrix4(new THREE.Matrix4().compose(anchor, quat, new THREE.Vector3(1, 1, 1)));
      geo.computeBoundingBox();

      this._createPart({
        geometry: geo,
        index: eye.index + 0.05,
        name: cfg.name,
        group: eye.group,
        color: '#0f1622',
        roughness: 0.12,
        metalness: 0.55,
        emissive: '#38bdf8',
        emissiveIntensity: 0.22,
        stage: eye.stage ?? 5,
        start: Math.min(0.9, (eye.start ?? 0.82) + 0.03),
        duration: eye.duration ?? 0.1,
        explodeDir: eye.explodeDir ? [...eye.explodeDir] : [0, -0.95, 1.1],
        description: 'Thấu kính minh hoạ (LED/kính mắt rời không có file STL trong print.zip).',
        isDetail: true,
      });
    }

    // 3. Đủ 14 servo STS3215 minh hoạ cho các khớp cổ, đầu, hông, gối và cổ chân
    this._addPlaceholderServos(byFile, sym, { upIdx, symIdx, fwdIdx, upSign, upVec, rightVec, fwdVec });
  }

  _addPlaceholderServos(byFile, sym, basis) {
    const { upIdx, symIdx, fwdIdx, upSign, upVec, rightVec, fwdVec } = basis;
    const topOf = (box) => (upSign > 0 ? box.max.getComponent(upIdx) : box.min.getComponent(upIdx));
    const bottomOf = (box) => (upSign > 0 ? box.min.getComponent(upIdx) : box.max.getComponent(upIdx));

    const stlBox = new THREE.Box3();
    for (const p of this.parts) {
      if (!p.isDetail) stlBox.union(this._partBox(p));
    }
    const asmHeight = stlBox.getSize(new THREE.Vector3()).getComponent(upIdx) || 400;
    const mm = asmHeight / 400; // chuẩn hoá theo chiều cao ~400 mm của Open Duck Mini v2

    const partsOnSide = (fname, side) =>
      this.parts.filter((p) => {
        if (p.isDetail || fileKey(p) !== fname) return false;
        const c = this._partBox(p).getCenter(new THREE.Vector3());
        const s = (c.getComponent(symIdx) - sym.mid) * sym.rightSign >= 0 ? 1 : -1;
        return s === side;
      });

    let servoIndex = 100;
    const addServo = ({ name, center, shaftVec, heightVec, size, stage, start, duration, explodeDir }) => {
      const eX = shaftVec.clone().normalize();
      const eY = heightVec.clone().normalize();
      const eZ = new THREE.Vector3().crossVectors(eX, eY).normalize();
      const orthoY = new THREE.Vector3().crossVectors(eZ, eX).normalize();

      const geo = buildServoGeometry(size[0], size[1], size[2]);
      const basisMat = new THREE.Matrix4().makeBasis(eX, orthoY, eZ);
      const transMat = new THREE.Matrix4().makeTranslation(center.x, center.y, center.z);
      geo.applyMatrix4(transMat.multiply(basisMat));
      geo.computeBoundingBox();

      this._createPart({
        geometry: geo,
        index: servoIndex++,
        name,
        group: 'Động cơ servo (minh hoạ)',
        color: '#ffffff',
        roughness: 0.36,
        metalness: 0.3,
        stage,
        start,
        duration,
        explodeDir,
        description: 'Mô hình servo STS3215 minh hoạ (phần cứng không có trong print.zip).',
        isDetail: true,
      });
    };

    // --- Cụm cổ & đầu (4 servo - Giai đoạn 4) ---
    const neckL = byFile.get('neck_left_sheet.stl');
    const neckR = byFile.get('neck_right_sheet.stl');
    if (neckL && neckR) {
      const bL = this._partBox(neckL);
      const bR = this._partBox(neckR);
      const neckBox = bL.clone().union(bR);
      const neckC = neckBox.getCenter(new THREE.Vector3());
      const neckH = neckBox.getSize(new THREE.Vector3()).getComponent(upIdx);
      const span = Math.abs(bR.getCenter(new THREE.Vector3()).getComponent(symIdx) - bL.getCenter(new THREE.Vector3()).getComponent(symIdx));
      const sheetT = (bL.getSize(new THREE.Vector3()).getComponent(symIdx) + bR.getSize(new THREE.Vector3()).getComponent(symIdx)) * 0.5;
      const wNeck = THREE.MathUtils.clamp((span - sheetT) * 0.94, 22 * mm, 38 * mm);

      // 1. Servo gật chân cổ (Neck Pitch)
      const neckBaseC = neckC.clone();
      neckBaseC.setComponent(symIdx, sym.mid);
      neckBaseC.setComponent(upIdx, bottomOf(neckBox) + upSign * Math.min(neckH * 0.16, 17 * mm));
      addServo({
        name: 'Servo chân cổ (Neck Pitch)',
        center: neckBaseC,
        shaftVec: rightVec,
        heightVec: upVec,
        size: [wNeck, 25 * mm, 38 * mm],
        stage: 4,
        start: 0.59,
        duration: 0.11,
        explodeDir: [0, 0, 0.72],
      });

      // 2. Servo gật đầu (Head Pitch)
      const headBot = byFile.get('head_bot_sheet.stl') || byFile.get('head_pitch_to_yaw.stl');
      const headPitchC = neckC.clone();
      headPitchC.setComponent(symIdx, sym.mid);
      let topTarget = topOf(neckBox) - upSign * Math.min(neckH * 0.14, 15 * mm);
      if (headBot) {
        const hbBot = bottomOf(this._partBox(headBot));
        topTarget = THREE.MathUtils.lerp(topTarget, hbBot, 0.3);
      }
      headPitchC.setComponent(upIdx, topTarget);
      addServo({
        name: 'Servo gật đầu (Head Pitch)',
        center: headPitchC,
        shaftVec: rightVec,
        heightVec: upVec,
        size: [wNeck, 25 * mm, 38 * mm],
        stage: 4,
        start: 0.62,
        duration: 0.11,
        explodeDir: [0, 0, 0.90],
      });
    }

    // 3. Servo quay ngang đầu (Head Yaw)
    const pYawA = byFile.get('head_pitch_to_yaw.stl') || byFile.get('head_bot_sheet.stl');
    const pYawB = byFile.get('head_yaw_to_roll.stl');
    if (pYawA && pYawB) {
      const cA = this._partBox(pYawA).getCenter(new THREE.Vector3());
      const cB = this._partBox(pYawB).getCenter(new THREE.Vector3());
      const yawC = cA.clone().lerp(cB, 0.5);
      yawC.setComponent(symIdx, sym.mid);
      addServo({
        name: 'Servo quay đầu (Head Yaw)',
        center: yawC,
        shaftVec: upVec,
        heightVec: fwdVec,
        size: [28 * mm, 24 * mm, 38 * mm],
        stage: 4,
        start: 0.66,
        duration: 0.11,
        explodeDir: [0, 0, 1.10],
      });
    }

    // 4. Servo nghiêng đầu (Head Roll)
    const pRollA = byFile.get('head_yaw_to_roll.stl');
    const pRollB = byFile.get('head_roll_mount.stl');
    if (pRollA && pRollB) {
      const cA = this._partBox(pRollA).getCenter(new THREE.Vector3());
      const cB = this._partBox(pRollB).getCenter(new THREE.Vector3());
      const rollC = cA.clone().lerp(cB, 0.55);
      rollC.setComponent(symIdx, sym.mid);
      addServo({
        name: 'Servo nghiêng đầu (Head Roll)',
        center: rollC,
        shaftVec: fwdVec,
        heightVec: upVec,
        size: [28 * mm, 24 * mm, 38 * mm],
        stage: 4,
        start: 0.68,
        duration: 0.11,
        explodeDir: [0, 0, 1.22],
      });
    }

    // --- Cụm hông, gối & cổ chân 2 bên (10 servo: 5 trái + 5 phải - Giai đoạn 2 & 3) ---
    for (const side of [-1, 1]) {
      const sideLabel = side < 0 ? 'trái' : 'phải';
      const rtp = byFile.get(side < 0 ? 'left_roll_to_pitch.stl' : 'right_roll_to_pitch.stl');
      const cache = byFile.get(side < 0 ? 'left_cache.stl' : 'right_cache.stl');
      const rmTop = partsOnSide('roll_motor_top.stl', side)[0];
      const rmBot = partsOnSide('roll_motor_bottom.stl', side)[0];

      // 1. Servo xoay trụ hông (Hip Yaw - nằm ngay trên cụm giá roll)
      if (rmTop) {
        const topBox = this._partBox(rmTop);
        const yawC = topBox.getCenter(new THREE.Vector3());
        yawC.setComponent(upIdx, topOf(topBox) + upSign * 14 * mm);
        addServo({
          name: `Servo xoay trụ hông ${sideLabel} (Hip Yaw)`,
          center: yawC,
          shaftVec: upVec,
          heightVec: fwdVec,
          size: [28 * mm, 24 * mm, 36 * mm],
          stage: 2,
          start: 0.21,
          duration: 0.11,
          explodeDir: [side * 0.40, 0, -0.30],
        });
      } else if (rtp) {
        const rtpC = this._partBox(rtp).getCenter(new THREE.Vector3());
        addServo({
          name: `Servo xoay trụ hông ${sideLabel} (Hip Yaw)`,
          center: rtpC.clone().addScaledVector(rightVec, -side * 22 * mm).addScaledVector(upVec, 24 * mm),
          shaftVec: upVec,
          heightVec: fwdVec,
          size: [28 * mm, 24 * mm, 36 * mm],
          stage: 2,
          start: 0.21,
          duration: 0.11,
          explodeDir: [side * 0.40, 0, -0.30],
        });
      }

      // 2. Servo xoay hông (Hip Roll)
      if (rmTop && rmBot) {
        const rmBox = this._partBox(rmTop).union(this._partBox(rmBot));
        const rmSz = rmBox.getSize(new THREE.Vector3());
        addServo({
          name: `Servo xoay hông ${sideLabel} (Hip Roll)`,
          center: rmBox.getCenter(new THREE.Vector3()),
          shaftVec: fwdVec,
          heightVec: upVec,
          size: [
            THREE.MathUtils.clamp(rmSz.getComponent(fwdIdx) * 0.85, 24 * mm, 36 * mm),
            THREE.MathUtils.clamp(rmSz.getComponent(upIdx) * 0.80, 22 * mm, 32 * mm),
            THREE.MathUtils.clamp(rmSz.getComponent(symIdx) * 0.85, 24 * mm, 40 * mm),
          ],
          stage: 2,
          start: 0.23,
          duration: 0.12,
          explodeDir: [side * 0.55, 0, -0.50],
        });
      } else if (rtp) {
        const rtpC = this._partBox(rtp).getCenter(new THREE.Vector3());
        addServo({
          name: `Servo xoay hông ${sideLabel} (Hip Roll)`,
          center: rtpC.clone().addScaledVector(rightVec, -side * 22 * mm),
          shaftVec: fwdVec,
          heightVec: upVec,
          size: [30 * mm, 25 * mm, 38 * mm],
          stage: 2,
          start: 0.23,
          duration: 0.12,
          explodeDir: [side * 0.55, 0, -0.50],
        });
      }

      // 3. Servo bước hông (Hip Pitch)
      if (rtp && cache) {
        const rtpBox = this._partBox(rtp);
        const cacheBox = this._partBox(cache);
        const rtpC = rtpBox.getCenter(new THREE.Vector3());
        const cacheC = cacheBox.getCenter(new THREE.Vector3());
        const cacheH = cacheBox.getSize(new THREE.Vector3()).getComponent(upIdx);
        const hipPitchC = new THREE.Vector3();
        hipPitchC.setComponent(symIdx, THREE.MathUtils.lerp(rtpC.getComponent(symIdx), cacheC.getComponent(symIdx), 0.45));
        hipPitchC.setComponent(upIdx, THREE.MathUtils.lerp(rtpC.getComponent(upIdx), topOf(cacheBox) - upSign * cacheH * 0.26, 0.45));
        hipPitchC.setComponent(fwdIdx, THREE.MathUtils.lerp(rtpC.getComponent(fwdIdx), cacheC.getComponent(fwdIdx), 0.35));
        addServo({
          name: `Servo khớp hông ${sideLabel} (Hip Pitch)`,
          center: hipPitchC,
          shaftVec: rightVec,
          heightVec: upVec,
          size: [30 * mm, 25 * mm, 38 * mm],
          stage: 2,
          start: 0.29,
          duration: 0.11,
          explodeDir: [side * 1.0, 0, -0.28],
        });
      }

      // 4. Servo đầu gối (Knee Pitch) & 5. Servo cổ chân (Ankle Pitch)
      const shins = [
        ...partsOnSide('knee_to_ankle_left_sheet.stl', side),
        ...partsOnSide('knee_to_ankle_right_sheet.stl', side),
      ];
      if (shins.length) {
        const shinBox = shins.reduce((b, p) => b.union(this._partBox(p)), new THREE.Box3());
        const shinC = shinBox.getCenter(new THREE.Vector3());
        const shinSz = shinBox.getSize(new THREE.Vector3());
        const wShin = THREE.MathUtils.clamp(shinSz.getComponent(symIdx) * 0.78, 24 * mm, 36 * mm);

        const kneeC = shinC.clone();
        let kneeUp = topOf(shinBox) + upSign * 3 * mm;
        if (cache) {
          const cacheBox = this._partBox(cache);
          const cacheBot = bottomOf(cacheBox);
          kneeUp = THREE.MathUtils.lerp(kneeUp, cacheBot, 0.35);
          kneeC.setComponent(fwdIdx, THREE.MathUtils.lerp(shinC.getComponent(fwdIdx), cacheBox.getCenter(new THREE.Vector3()).getComponent(fwdIdx), 0.25));
        }
        kneeC.setComponent(upIdx, kneeUp);
        addServo({
          name: `Servo đầu gối ${sideLabel} (Knee Pitch)`,
          center: kneeC,
          shaftVec: rightVec,
          heightVec: upVec,
          size: [wShin, 25 * mm, 38 * mm],
          stage: 2,
          start: 0.33,
          duration: 0.11,
          explodeDir: [side * 0.90, 0, -0.62],
        });

        const foot = partsOnSide('foot_top.stl', side)[0];
        if (foot) {
          const footBox = this._partBox(foot);
          const footC = footBox.getCenter(new THREE.Vector3());
          const ankleC = shinC.clone();
          ankleC.setComponent(symIdx, THREE.MathUtils.lerp(shinC.getComponent(symIdx), footC.getComponent(symIdx), 0.4));
          ankleC.setComponent(upIdx, (bottomOf(shinBox) + topOf(footBox)) * 0.5);
          addServo({
            name: `Servo cổ chân ${sideLabel} (Ankle Pitch)`,
            center: ankleC,
            shaftVec: rightVec,
            heightVec: upVec,
            size: [wShin, 25 * mm, 38 * mm],
            stage: 3,
            start: 0.43,
            duration: 0.11,
            explodeDir: [side * 0.45, -0.15, -0.88],
          });
        }
      }
    }
  }

  _finish() {
    this._applySymmetryMirrors();
    this._addVisualDetails();
    this.parts.sort((a, b) => a.index - b.index);
    this._prepareStages();
    this._fit();
    this._rebuildHudSteps();
    this._updateHudVisibility();
    this.setExplode(this.explode);
    if (this.xray) this.setXray(true);
    this.frame(false);
    this._emit('loaded', { parts: this.parts, placeholder: this.isPlaceholder });
  }

  _prepareStages() {
    this.hasStages = this.parts.some((p) => p.start !== null && p.duration !== null && p.duration > 0);
    if (!this.hasStages) return;

    const n = Math.max(1, this.parts.length);
    this.parts.forEach((p, i) => {
      if (p.start === null || p.duration === null || p.duration <= 0) {
        p.start = (i / n) * 0.82;
        p.duration = 0.18;
      }
    });

    if (!this.stages.length) {
      const byStage = new Map();
      for (const p of this.parts) {
        const key = p.stage ?? 1;
        const end = Math.min(1, p.start + p.duration);
        const cur = byStage.get(key);
        if (!cur || end > cur.end) byStage.set(key, { id: key, name: p.group, end });
      }
      this.stages = [...byStage.values()].sort((a, b) => a.id - b.id);
    }
  }

  /** Chuẩn hoá tỉ lệ, đặt mô hình đứng trên mặt đất và tính hướng tách rời của từng chi tiết. */
  _fit() {
    for (const p of this.parts) {
      if (p.base) p.mesh.position.copy(p.base);
      if (p.baseRotation) p.mesh.rotation.copy(p.baseRotation);
    }
    this.model.scale.setScalar(1);
    this.model.position.set(0, 0, 0);
    this.model.updateMatrixWorld(true);
    if (!this.parts.length) return;

    const box = new THREE.Box3();
    for (const p of this.parts) box.expandByObject(p.mesh);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const s = FIT_SIZE / (Math.max(size.x, size.y, size.z) || 1);
    this.model.scale.setScalar(s);
    this.model.position.set(-center.x * s, -box.min.y * s, -center.z * s);
    this.model.updateMatrixWorld(true);

    const asmBox = new THREE.Box3();
    const centers = this.parts.map((p) => {
      p.mesh.updateMatrix();
      const b = p.mesh.geometry.boundingBox.clone().applyMatrix4(p.mesh.matrix);
      asmBox.union(b);
      return b.getCenter(new THREE.Vector3());
    });
    const asmCenter = asmBox.getCenter(new THREE.Vector3());
    const asmSize = asmBox.getSize(new THREE.Vector3());
    const asmSpan = Math.max(asmSize.x, asmSize.y, asmSize.z) || 1;
    const explodeScale = this._animConfig.explodeScale ?? 0.36;

    if (this.parts.length >= 6 && !this.parts.some((p) => p.hasCustomPosition)) {
      const avgDist = centers.reduce((sum, c) => sum + c.distanceTo(asmCenter), 0) / centers.length;
      if (avgDist < asmSpan * 0.08) {
        console.info(
          '[DuckViewer] Phát hiện tâm các file STL nằm chồng sát nhau (có thể được xuất theo gốc bàn in 3D). ' +
            'Hãy xuất lại STL chung gốc Assembly từ CAD, hoặc thêm trường "position": [x, y, z] và "rotation": [rx, ry, rz] trong models/manifest.json.',
        );
      }
    }

    this.parts.forEach((p, i) => {
      p.base = p.mesh.position.clone();
      p.baseRotation = p.mesh.rotation.clone();
      const radial = centers[i].clone().sub(asmCenter);
      if (p.explodeDir) {
        const dirVec = new THREE.Vector3(...p.explodeDir).multiplyScalar(asmSpan * explodeScale * p.explodeDistance);
        p.dir = dirVec.addScaledVector(radial, 0.2);
      } else {
        p.dir = radial;
      }
    });
  }

  /** Đưa camera về góc nhìn bao trọn mô hình. view: iso | front | side | back | top */
  frame(animate = true, view = this.view) {
    this.view = view;
    const box = new THREE.Box3();
    for (const p of this.parts) if (p.visible) box.expandByObject(p.mesh);
    if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const dist = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * this.opts.fitPadding;
    const dir = new THREE.Vector3(...(VIEWS[view] || VIEWS.iso)).normalize();
    this._moveCamera(sphere.center, sphere.center.clone().addScaledVector(dir, dist), animate);
  }

  focusPart(part) {
    if (!part) return;
    const box = new THREE.Box3().setFromObject(part.mesh);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const dist = Math.max(0.6, (sphere.radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 1.6);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this._moveCamera(sphere.center, sphere.center.clone().addScaledVector(dir, dist), true);
  }

  _moveCamera(target, position, animate) {
    this._tweens = this._tweens.filter((tw) => !tw.camera);
    if (!animate) {
      this.controls.target.copy(target);
      this.camera.position.copy(position);
      this.controls.update();
      return;
    }
    const t0 = this.controls.target.clone();
    const p0 = this.camera.position.clone();
    this._tweens.push({
      camera: true,
      ms: 650,
      step: (k) => {
        this.controls.target.lerpVectors(t0, target, k);
        this.camera.position.lerpVectors(p0, position, k);
      },
    });
  }

  _applyEmissive(part, movingBoost = 0) {
    const mat = part.mesh.material;
    if (this.selected === part) {
      mat.emissive.copy(HIGHLIGHT);
      mat.emissiveIntensity = 0.35;
      return;
    }
    if (movingBoost > 0.01) {
      mat.emissive.copy(part.baseEmissive).lerp(ACTIVE_GLOW, 0.75);
      mat.emissiveIntensity = Math.max(part.baseEmissiveIntensity, 0.22 * movingBoost);
      return;
    }
    mat.emissive.copy(part.baseEmissive);
    mat.emissiveIntensity = part.baseEmissiveIntensity;
  }

  // ---------- Điều khiển lắp ráp & hiển thị ----------
  get assemblyProgress() {
    return 1 - THREE.MathUtils.clamp(this.explode, 0, 1);
  }

  get currentStage() {
    if (!this.stages.length) return null;
    const progress = this.assemblyProgress;
    for (let i = 0; i < this.stages.length; i++) {
      if (progress <= this.stages[i].end + 0.001) {
        return { index: i + 1, total: this.stages.length, name: this.stages[i].name, progress };
      }
    }
    const last = this.stages[this.stages.length - 1];
    return { index: this.stages.length, total: this.stages.length, name: last.name, progress };
  }

  setAssemblyProgress(progress, opts) {
    this.setExplode(1 - THREE.MathUtils.clamp(progress, 0, 1), opts);
  }

  setExplode(f, { highlightMoving = false } = {}) {
    this.explode = f;
    const clamped = THREE.MathUtils.clamp(f, 0, 1);
    const progress = 1 - clamped;
    const overScale = f > 1 ? f : 1;

    for (const p of this.parts) {
      if (!p.base) continue;
      let disp = f;
      let movingBoost = 0;

      if (this.hasStages && p.duration > 0) {
        const raw = (progress - p.start) / p.duration;
        const localT = THREE.MathUtils.clamp(raw, 0, 1);
        const eased = easeOutCubic(localT);
        disp = (1 - eased) * overScale;
        if (highlightMoving && localT > 0.01 && localT < 0.99) {
          movingBoost = Math.sin(localT * Math.PI);
        }
      }

      p.mesh.position.copy(p.base).addScaledVector(p.dir, disp);
      if (p.baseRotation && p.rotOffset) {
        p.mesh.rotation.set(
          p.baseRotation.x + p.rotOffset.x * disp,
          p.baseRotation.y + p.rotOffset.y * disp,
          p.baseRotation.z + p.rotOffset.z * disp,
        );
      }
      this._applyEmissive(p, movingBoost);
    }

    this._updateHud();
    this._emit('assembly', {
      explode: this.explode,
      progress,
      playing: this._playing,
      stage: this.currentStage,
    });
  }

  animateExplode(to, ms) {
    const from = this.explode;
    const dist = Math.abs(to - from);
    const defaultMs = this.hasStages
      ? (to < from ? this._animConfig.assembleMs : this._animConfig.explodeMs) * Math.max(0.25, dist)
      : 700;
    const duration = typeof ms === 'number' && !this.hasStages ? ms : Math.round(defaultMs);

    this._tweens = this._tweens.filter((tw) => !tw.explode);
    if (dist < 0.0005) {
      this._playing = false;
      this.setExplode(to);
      return;
    }

    this._playing = true;
    this._updateHud();
    this._tweens.push({
      explode: true,
      linear: this.hasStages,
      useSpeed: true,
      ms: duration,
      step: (k) => this.setExplode(from + (to - from) * k, { highlightMoving: this.hasStages }),
      done: () => {
        this._playing = false;
        this.setExplode(to, { highlightMoving: false });
      },
    });
  }

  playAssembly({ fromStart = false, reverse = false } = {}) {
    if (fromStart) this.setExplode(reverse ? 0 : 1);
    this.animateExplode(reverse ? 1 : 0);
  }

  pauseAssembly() {
    this._tweens = this._tweens.filter((tw) => !tw.explode);
    if (this._playing) {
      this._playing = false;
      this.setExplode(this.explode, { highlightMoving: false });
    }
  }

  setPlaybackSpeed(speed) {
    this._playSpeed = speed;
    this._updateHud();
  }

  jumpToStage(stageIndex) {
    if (stageIndex <= 0) {
      this.animateExplode(1);
      return;
    }
    const target = this.stages[Math.min(stageIndex, this.stages.length) - 1];
    if (!target) return;
    this.animateExplode(1 - THREE.MathUtils.clamp(target.end, 0, 1));
  }

  setPartVisible(part, visible) {
    part.visible = visible;
    part.mesh.visible = visible;
    if (!visible && this.selected === part) this.select(null);
  }

  setWireframe(on) {
    this.wireframe = on;
    for (const p of this.parts) p.mesh.material.wireframe = on;
  }

  setXray(on) {
    this.xray = on;
    for (const p of this.parts) {
      const m = p.mesh.material;
      m.transparent = on;
      m.opacity = on ? 0.35 : 1;
      m.depthWrite = !on;
      m.needsUpdate = true;
    }
  }

  setGrid(on) {
    this.grid.visible = on;
  }

  setAutoRotate(on) {
    this.controls.autoRotate = on;
  }

  setInteractive(on) {
    this.controls.enabled = on;
  }

  select(part) {
    if (this.selected === part) return;
    const prev = this.selected;
    this.selected = part;
    if (prev) this._applyEmissive(prev, 0);
    if (part) this._applyEmissive(part, 0);
    this._emit('select', { part });
  }

  screenshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  get stats() {
    const groups = new Set(this.parts.map((p) => p.group));
    const triangles = this.parts.reduce((n, p) => n + p.triangles, 0);
    return { parts: this.parts.length, groups: groups.size, triangles };
  }
}

export function formatSize(part, units) {
  const f = (v) => (v >= 100 ? v.toFixed(0) : v.toFixed(1));
  return `${f(part.size.x)} × ${f(part.size.y)} × ${f(part.size.z)} ${units}`;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}