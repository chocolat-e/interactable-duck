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
const VIEWS = {
  iso: [1, 0.55, 1.15],
  front: [0, 0.12, 1],
  side: [1, 0.12, 0],
  back: [0, 0.12, -1],
  top: [0.0001, 1, 0.0001],
};

const baseName = (path) => path.split('/').pop().replace(/\.stl$/i, '');

export class DuckViewer extends EventTarget {
  constructor(container, opts = {}) {
    super();
    this.container = container;
    this.opts = {
      manifestUrl: 'models/manifest.json',
      modelsBase: 'models/',
      autoRotate: false,
      pickable: true,
      background: '#161616',
      gridColor: 0x5a5a5a,
      shadowOpacity: 0.45,
      fitPadding: 1.25,
      ...opts,
    };
    this.parts = [];
    this.explode = 0;
    this.selected = null;
    this.units = 'mm';
    this.isPlaceholder = false;
    this.view = 'iso';
    this._tweens = [];
    this._visible = true;
    this._initScene();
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
    scene.fog = new THREE.Fog(bg, 7, 22); // lưới mờ dần về phía xa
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
    // Người dùng bắt đầu kéo thì huỷ các chuyển động camera đang chạy (giữ lại hiệu ứng tách rời)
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

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: this.opts.shadowOpacity }));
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
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const meshes = this.parts.filter((p) => p.visible).map((p) => p.mesh);
      const hit = ray.intersectObjects(meshes, false)[0];
      this.select(hit ? hit.object.userData.part : null);
    });
  }

  _tick(time) {
    if (!this._visible) return;
    const now = time || performance.now();
    this._tweens = this._tweens.filter((tw) => {
      tw.start ??= now;
      const k = Math.min(1, (now - tw.start) / tw.ms);
      tw.step(1 - Math.pow(1 - k, 3));
      return k < 1;
    });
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
    const entries = (manifest?.parts || []).filter((p) => p && p.file);
    this.clear();

    if (!entries.length) {
      this.isPlaceholder = true;
      this.units = 'cm';
      this._setUpAxis('y');
      buildPlaceholderDuck().forEach((p) => this._createPart(p));
      this._finish();
      return;
    }

    this.isPlaceholder = false;
    this.units = manifest.units || 'mm';
    this._setUpAxis(manifest.upAxis || 'z');
    await this._loadEntries(
      entries.map((p, i) => ({ ...p, index: i, url: this.opts.modelsBase + encodeURI(p.file), color: p.color || PALETTE[i % PALETTE.length] })),
    );
  }

  /** Xem riêng một file STL. */
  async loadSingle(url, { name, units = 'mm', upAxis = 'z', color = PALETTE[0] } = {}) {
    this.clear();
    this.isPlaceholder = false;
    this.units = units;
    this._setUpAxis(upAxis);
    this.explode = 0;
    await this._loadEntries([{ url, file: url, name: name || baseName(url), group: 'Tệp', color, index: 0 }]);
  }

  async _loadEntries(entries) {
    const loader = new STLLoader();
    const token = (this._loadToken = Symbol());
    let done = 0;
    this._emit('progress', { done, total: entries.length });
    const loaded = await Promise.all(
      entries.map(async (p) => {
        try {
          const geometry = await loader.loadAsync(p.url);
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
    if (token !== this._loadToken) return; // đã có lần tải khác chen ngang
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
    this.select(null);
    for (const p of this.parts) {
      this.assembly.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.parts = [];
  }

  _setUpAxis(axis) {
    this.upAxis = axis;
    this.assembly.rotation.set(axis === 'z' ? -Math.PI / 2 : 0, 0, 0);
  }

  _createPart(p) {
    const { geometry } = p;
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const material = new THREE.MeshStandardMaterial({
      color: p.color,
      roughness: 0.55,
      metalness: 0.05,
      side: THREE.DoubleSide,
      vertexColors: !!geometry.hasColors,
      wireframe: !!this.wireframe,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    if (p.position) mesh.position.fromArray(p.position);
    if (p.rotation) mesh.rotation.set(...p.rotation.map((d) => THREE.MathUtils.degToRad(d)));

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
      color: p.color,
      visible: true,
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

  _finish() {
    this.parts.sort((a, b) => a.index - b.index);
    this._fit();
    this.setExplode(this.explode);
    if (this.xray) this.setXray(true);
    this.frame(false);
    this._emit('loaded', { parts: this.parts, placeholder: this.isPlaceholder });
  }

  /** Chuẩn hoá tỉ lệ, đặt mô hình đứng trên mặt đất và tính hướng tách rời của từng chi tiết. */
  _fit() {
    for (const p of this.parts) if (p.base) p.mesh.position.copy(p.base);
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

    // Hướng tách rời tính trong hệ toạ độ của assembly
    const asmBox = new THREE.Box3();
    const centers = this.parts.map((p) => {
      p.mesh.updateMatrix();
      const b = p.mesh.geometry.boundingBox.clone().applyMatrix4(p.mesh.matrix);
      asmBox.union(b);
      return b.getCenter(new THREE.Vector3());
    });
    const asmCenter = asmBox.getCenter(new THREE.Vector3());
    this.parts.forEach((p, i) => {
      p.base = p.mesh.position.clone();
      p.dir = centers[i].sub(asmCenter);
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

  // ---------- Điều khiển hiển thị ----------
  setExplode(f) {
    this.explode = f;
    for (const p of this.parts) if (p.base) p.mesh.position.copy(p.base).addScaledVector(p.dir, f);
  }

  animateExplode(to, ms = 700) {
    const from = this.explode;
    this._tweens = this._tweens.filter((tw) => !tw.explode);
    this._tweens.push({ explode: true, ms, step: (k) => this.setExplode(from + (to - from) * k) });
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
    if (this.selected) this.selected.mesh.material.emissive.set(0x000000);
    this.selected = part;
    if (part) {
      part.mesh.material.emissive.copy(HIGHLIGHT);
      part.mesh.material.emissiveIntensity = 0.3;
    }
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
