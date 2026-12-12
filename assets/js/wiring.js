// Sơ đồ điện tương tác.
//
// Dữ liệu đọc từ một file JSON (xem electronics/so-do-dien.json):
//   parts   linh kiện, mỗi cái có các cổng (ports) nằm trên một cạnh: l, r, t, b
//   cables  cáp nối cổng với cổng; mỗi cáp gồm một hoặc nhiều dây (wires) vẽ song song.
//           Một đầu cáp có thể rẽ nhánh từ cáp khác: { "splice": "<id cáp>", "at": [x, y] }.
//           "via": [{ "x": 650 }, { "y": 300 }] bẻ góc dây qua các làn cho gọn.
//
// Bấm vào linh kiện, dây, net hoặc một dòng trong bảng để xem dây đó nối từ đâu tới đâu.

const NS = 'http://www.w3.org/2000/svg';
const STUB = 14; // đoạn dây thẳng ra khỏi cổng trước khi bẻ góc
const GAP = 4.6; // khoảng cách giữa các dây trong một cáp

const WIRE_COLORS = {
  red: '#ef4444', black: '#556072', yellow: '#facc15', orange: '#fb923c', brown: '#b07a45',
  blue: '#3b82f6', sky: '#38bdf8', green: '#34d399', violet: '#a78bfa', pink: '#f472b6',
  purple: '#c084fc', white: '#e5e7eb', grey: '#94a3b8', ribbon: '#d4d4d8', usb: '#8b8b95',
};

const WIRE_KINDS = {
  bat: ['Pin 7.4V', '#ef4444'],
  v5: ['5V', '#fb923c'],
  v3: ['3.3V', '#facc15'],
  gnd: ['GND', '#556072'],
  gpio: ['GPIO', '#a78bfa'],
  i2c: ['I2C', '#38bdf8'],
  audio: ['Âm thanh', '#f472b6'],
  bus: ['Bus servo', '#3b82f6'],
  data: ['USB · CSI', '#a1a1aa'],
};

const PART_KINDS = {
  power: ['Nguồn', '#f87171'],
  compute: ['Xử lý', '#a78bfa'],
  sensor: ['Cảm biến', '#2dd4bf'],
  actuator: ['Chấp hành', '#60a5fa'],
  control: ['Điều khiển', '#fbbf24'],
  conn: ['Đầu nối', '#a1a1aa'],
};

const DIR = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const r1 = (n) => Math.round(n * 10) / 10;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let uidCounter = 0;

function svgEl(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
}

// ---------- Hình học ----------
function portPoint(part, port) {
  const { x, y, w, h } = part;
  return { l: [x, y + port.at], r: [x + w, y + port.at], t: [x + port.at, y], b: [x + port.at, y + h] }[port.side];
}

/** Đường gấp khúc vuông góc từ đầu A tới đầu B, đi qua các làn trong `via`. */
function route(A, B, via) {
  const pts = [A.pt];
  let cur = A.pt;
  let axis = null; // hướng của đoạn vừa đi: 'h' ngang, 'v' dọc
  if (A.dir) {
    cur = [A.pt[0] + A.dir[0] * STUB, A.pt[1] + A.dir[1] * STUB];
    pts.push(cur);
    axis = A.dir[0] ? 'h' : 'v';
  }
  for (const v of via) {
    if ('x' in v) { cur = [v.x, cur[1]]; axis = 'h'; } else { cur = [cur[0], v.y]; axis = 'v'; }
    pts.push(cur);
  }
  const q1 = B.dir ? [B.pt[0] + B.dir[0] * STUB, B.pt[1] + B.dir[1] * STUB] : B.pt;
  if (cur[0] !== q1[0] && cur[1] !== q1[1]) pts.push(axis === 'h' ? [cur[0], q1[1]] : [q1[0], cur[1]]);
  pts.push(q1);
  if (B.dir) pts.push(B.pt);
  return simplify(pts);
}

function simplify(pts) {
  const out = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    const prev = out[out.length - 2];
    if (prev && ((prev[0] === last[0] && last[0] === p[0]) || (prev[1] === last[1] && last[1] === p[1]))) out.pop();
    out.push(p);
  }
  return out;
}

/** Dời cả đường gấp khúc vuông góc sang một bên `d` px (để vẽ nhiều dây song song trong một cáp). */
function offsetPolyline(pts, d) {
  if (!d || pts.length < 2) return pts;
  const n = pts.length;
  const normals = [];
  for (let i = 0; i < n - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const L = Math.hypot(x2 - x1, y2 - y1) || 1;
    normals.push([(-(y2 - y1) / L) * d, ((x2 - x1) / L) * d]);
  }
  return pts.map((p, i) => {
    const a = normals[Math.max(0, i - 1)];
    const b = normals[Math.min(n - 2, i)];
    if (i === 0) return [p[0] + b[0], p[1] + b[1]];
    if (i === n - 1) return [p[0] + a[0], p[1] + a[1]];
    return [p[0] + a[0] + b[0], p[1] + a[1] + b[1]]; // góc vuông: dời theo cả hai pháp tuyến
  });
}

function pathD(pts, radius = 9) {
  let d = `M${r1(pts[0][0])},${r1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(x - px, y - py);
    const l2 = Math.hypot(nx - x, ny - y);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    d += ` L${r1(x - ((x - px) / l1) * r)},${r1(y - ((y - py) / l1) * r)} Q${r1(x)},${r1(y)} ${r1(x + ((nx - x) / l2) * r)},${r1(y + ((ny - y) / l2) * r)}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L${r1(last[0])},${r1(last[1])}`;
}

function bboxOf(points, pad = 0) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
}

// ---------- Thành phần ----------
export async function mountWiring(host, url, opts = {}) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return new WiringDiagram(host, await res.json(), opts);
}

export class WiringDiagram {
  constructor(host, data, { fill = false } = {}) {
    this.data = data;
    this.uid = `wd${++uidCounter}`;
    this.parts = new Map(data.parts.map((p, i) => [p.id, { ...p, n: i + 1, ports: p.ports || [] }]));
    this.cables = new Map();
    this.wires = [];
    for (const c of data.cables) this.addCable(c);
    for (const w of this.wires) {
      w.A = this.endInfo(w, 'a');
      w.B = this.endInfo(w, 'b');
      w.text = [w.num, `dây ${w.num}`, w.A.name, w.A.pin, w.B.name, w.B.pin, w.net, WIRE_KINDS[w.k]?.[0]].join(' ').toLowerCase();
    }
    this.view = { x: 0, y: 0, k: 1 };
    this.sel = null;
    this.touched = false;
    this.buildDom(host, fill);
    this.drawSvg();
    this.renderLegend();
    this.renderTable();
    this.bind();
    requestAnimationFrame(() => this.fit(false));
    new ResizeObserver(() => !this.touched && this.fit(false)).observe(this.canvas);
  }

  addCable(c) {
    const A = this.end(c.from);
    const B = this.end(c.to);
    const pts = route(A, B, c.via || []);
    const n = c.wires.length;
    const cable = { ...c, A, B, pts, wires: [] };
    c.wires.forEach((w, i) => {
      const wire = {
        ...w, i, cable,
        num: this.wires.length + 1,
        color: WIRE_COLORS[w.c] || w.c || '#aaa',
        width: w.c === 'ribbon' ? 8 : w.c === 'usb' ? 5 : n > 1 ? 2.6 : 3.2,
        pts: offsetPolyline(pts, (i - (n - 1) / 2) * GAP),
      };
      cable.wires.push(wire);
      this.wires.push(wire);
    });
    this.cables.set(c.id, cable);
  }

  end(ref) {
    if (typeof ref === 'object') {
      const trunk = this.cables.get(ref.splice);
      if (!trunk) throw new Error(`Sơ đồ điện: cáp ${ref.splice} phải khai báo trước cáp rẽ nhánh từ nó`);
      return { splice: trunk, pt: ref.at, dir: null };
    }
    const [pid, portId] = ref.split('.');
    const part = this.parts.get(pid);
    const port = part?.ports.find((p) => p.id === portId);
    if (!port) throw new Error(`Sơ đồ điện: không có cổng ${ref}`);
    return { part, port, pt: portPoint(part, port), dir: DIR[port.side] };
  }

  endInfo(wire, side) {
    const e = side === 'a' ? wire.cable.A : wire.cable.B;
    if (e.splice) {
      const t = e.splice.wires[Math.min(wire.i, e.splice.wires.length - 1)];
      return { name: `Dây ${t.num}`, pin: wire[side] || `nối rẽ (${t.net})`, wire: t };
    }
    return { name: e.part.name, pin: wire[side] || e.port.label || '', part: e.part };
  }

  // ---------- DOM ----------
  buildDom(host, fill) {
    const root = document.createElement('div');
    root.className = `wd${fill ? ' fill' : ''}`;
    root.innerHTML = `
      <div class="wd-body">
        <div class="wd-canvas" tabindex="0" aria-label="Sơ đồ điện. Bấm vào linh kiện hoặc dây để xem kết nối, kéo để di chuyển, cuộn để phóng to.">
          <svg role="img" aria-label="${esc(this.data.title || 'Sơ đồ điện')}"></svg>
          <div class="wd-tools tl">
            <button class="chip" data-act="full" type="button" title="Toàn màn hình"><svg class="i"><use href="#i-expand"/></svg></button>
            <span class="chip wd-hint"><svg class="i"><use href="#i-hand"/></svg>Bấm để tương tác</span>
          </div>
          <div class="wd-tools tr"><button class="chip" data-act="panel" type="button" aria-pressed="true" title="Bảng kết nối"><svg class="i"><use href="#i-list"/></svg>Kết nối</button></div>
          <div class="panel wd-info hidden" aria-live="polite"></div>
          <div class="wd-legend" role="toolbar" aria-label="Lọc theo loại dây"></div>
          <div class="wd-zoom">
            <button type="button" data-act="in" title="Phóng to" aria-label="Phóng to">+</button>
            <button type="button" data-act="out" title="Thu nhỏ" aria-label="Thu nhỏ">−</button>
            <button type="button" data-act="fit" title="Vừa khung" aria-label="Vừa khung"><svg class="i"><use href="#i-expand"/></svg></button>
          </div>
          <div class="wd-tip hidden"></div>
        </div>
        <aside class="wd-panel">
          <div class="wd-panel-head">
            <span class="label">Kết nối <span class="wd-count"></span></span>
            <button class="wd-x" data-act="panel" type="button" aria-label="Ẩn bảng kết nối">×</button>
          </div>
          <input class="search" type="search" placeholder="Tìm linh kiện, chân, net…" autocomplete="off" aria-label="Tìm trong sơ đồ" />
          <div class="wd-filter hidden"></div>
          <div class="wd-table">
            <table>
              <thead><tr><th>Dây</th><th>Từ</th><th>Đến</th><th>Net</th></tr></thead>
              <tbody></tbody>
            </table>
          </div>
        </aside>
      </div>`;
    host.replaceChildren(root);
    const q = (s) => root.querySelector(s);
    Object.assign(this, {
      root,
      canvas: q('.wd-canvas'),
      svg: q('svg'),
      info: q('.wd-info'),
      tip: q('.wd-tip'),
      legend: q('.wd-legend'),
      search: q('.search'),
      filter: q('.wd-filter'),
      tbody: q('tbody'),
      tableWrap: q('.wd-table'),
      count: q('.wd-count'),
    });
  }

  drawSvg() {
    const [W, H] = this.data.size;
    const defs = svgEl('defs', {}, this.svg);
    const pat = svgEl('pattern', { id: `${this.uid}-dots`, width: 20, height: 20, patternUnits: 'userSpaceOnUse' }, defs);
    svgEl('circle', { cx: 1, cy: 1, r: 1, fill: '#262626' }, pat);

    const g = (this.g = svgEl('g', {}, this.svg));
    svgEl('rect', { x: -3000, y: -3000, width: W + 6000, height: H + 6000, fill: `url(#${this.uid}-dots)` }, g);

    const regions = svgEl('g', { class: 'wd-regions' }, g);
    for (const r of this.data.regions || []) {
      svgEl('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 16 }, regions);
      svgEl('text', { x: r.x + 4, y: r.y - 9 }, regions).textContent = r.label.toUpperCase();
    }

    const cases = svgEl('g', {}, g);
    const lines = svgEl('g', {}, g);
    this.flowLayer = svgEl('g', {}, g);
    const hits = svgEl('g', {}, g);
    const splices = svgEl('g', {}, g);
    const parts = svgEl('g', {}, g);

    for (const c of this.cables.values()) {
      const n = c.wires.length;
      const caseWidth = n > 1 ? n * GAP + 3 : c.wires[0].width + 3.5;
      c.el = svgEl('path', { class: 'wd-case', d: pathD(c.pts), 'stroke-width': caseWidth }, cases);
      for (const w of c.wires) {
        const d = pathD(w.pts);
        w.el = svgEl('path', { class: 'wd-wire', d, stroke: w.color, 'stroke-width': w.width, style: `color:${w.color}` }, lines);
        w.d = d;
        svgEl('path', { class: 'wd-hit', d, 'stroke-width': n > 1 ? GAP + 0.6 : 12, 'data-wire': w.num }, hits);
      }
      if (c.A.splice) svgEl('rect', { class: 'wd-splice', x: c.A.pt[0] - 6, y: c.A.pt[1] - 6, width: 12, height: 12, rx: 3 }, splices);
      if (c.B.splice) svgEl('rect', { class: 'wd-splice', x: c.B.pt[0] - 6, y: c.B.pt[1] - 6, width: 12, height: 12, rx: 3 }, splices);
    }

    // số dây tại mỗi cổng, để vẽ đầu cắm vừa với cáp
    const portWires = new Map();
    for (const c of this.cables.values()) {
      for (const e of [c.A, c.B]) if (e.part) portWires.set(`${e.part.id}.${e.port.id}`, Math.max(portWires.get(`${e.part.id}.${e.port.id}`) || 0, c.wires.length));
    }
    for (const p of this.parts.values()) this.drawPart(p, parts, portWires);
  }

  drawPart(p, layer, portWires) {
    const g = (p.el = svgEl('g', { class: 'wd-part', 'data-part': p.id, transform: `translate(${p.x},${p.y})` }, layer));
    svgEl('rect', { class: 'wd-card', width: p.w, height: p.h, rx: 10 }, g);
    const [kindLabel, kindColor] = PART_KINDS[p.kind] || PART_KINDS.conn;

    if (p.compact) {
      const rows = (p.label || p.name).split('\n');
      rows.forEach((t, i) => {
        svgEl('text', { class: 'wd-title sm', x: p.w / 2, y: p.h / 2 + 4 + (i - (rows.length - 1) / 2) * 14, 'text-anchor': 'middle' }, g).textContent = t;
      });
    } else {
      svgEl('circle', { cx: 15, cy: 16.5, r: 3.5, fill: kindColor }, g);
      svgEl('text', { class: 'wd-kind', x: 24, y: 20 }, g).textContent = kindLabel.toUpperCase();
      svgEl('text', { class: 'wd-title', x: 12, y: 38 }, g).textContent = p.name;
      if (p.sub) svgEl('text', { class: 'wd-sub', x: 12, y: 53 }, g).textContent = p.sub;
      (p.lines || []).forEach((t, i) => {
        if (t) svgEl('text', { class: 'wd-line', x: 12, y: 78 + i * 17 }, g).textContent = t;
      });
      if (p.art === 'header40') this.drawHeader(g, p);
    }

    for (const port of p.ports) {
      const [px, py] = portPoint(p, port).map((v, i) => v - (i ? p.y : p.x));
      const n = portWires.get(`${p.id}.${port.id}`) || 1;
      const len = Math.max(10, n * GAP + 6);
      const vertical = port.side === 'l' || port.side === 'r';
      svgEl('rect', {
        class: `wd-pad${portWires.has(`${p.id}.${port.id}`) ? '' : ' free'}`,
        x: vertical ? px - 3 : px - len / 2, y: vertical ? py - len / 2 : py - 3,
        width: vertical ? 6 : len, height: vertical ? len : 6, rx: 2,
      }, g);
      if (!port.label) continue;
      let attrs;
      if (port.side === 'l') attrs = { x: 10, y: py + 3.5 };
      else if (port.side === 'r') attrs = { x: p.w - 10, y: py + 3.5, 'text-anchor': 'end' };
      else if (port.in) attrs = { x: px, y: port.side === 't' ? 17 : p.h - 9, 'text-anchor': 'middle' };
      else attrs = { x: px + len / 2 + 4, y: port.side === 't' ? -6 : p.h + 13 };
      svgEl('text', { class: 'wd-plabel', ...attrs }, g).textContent = port.label;
    }

    const mk = svgEl('g', { class: 'wd-mk', transform: `translate(${p.w},0)` }, g);
    svgEl('circle', { r: 9 }, mk);
    svgEl('text', { y: 3.5, 'text-anchor': 'middle' }, mk).textContent = p.n;
  }

  /** Hình header 40 chân của Pi, chỉ để trang trí. */
  drawHeader(g, p) {
    const pitch = 13;
    const w = 20 * pitch;
    const x0 = p.w / 2 - w / 2;
    const y0 = p.h / 2 - 2;
    svgEl('rect', { class: 'wd-header', x: x0 - 8, y: y0 - 8, width: w + 3, height: pitch + 16, rx: 4 }, g);
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 2; j++) svgEl('circle', { class: 'wd-pin', cx: x0 + i * pitch, cy: y0 + j * pitch, r: 3 }, g);
    }
    svgEl('text', { class: 'wd-line', x: p.w / 2, y: y0 + pitch + 26, 'text-anchor': 'middle' }, g).textContent = 'Header GPIO 40 chân';
  }

  renderLegend() {
    const kinds = [...new Set(this.wires.map((w) => w.k))].filter((k) => WIRE_KINDS[k]);
    this.legend.innerHTML = kinds
      .map((k) => `<button type="button" class="wd-lg" data-kind="${k}" aria-pressed="false"><i style="background:${WIRE_KINDS[k][1]}"></i>${esc(WIRE_KINDS[k][0])}</button>`)
      .join('');
  }

  // ---------- Bảng kết nối ----------
  scope() {
    const s = this.sel;
    if (!s || s.type === 'wire') return null;
    return new Set(this.wiresFor(s));
  }

  wiresFor(s) {
    if (!s) return [];
    if (s.type === 'wire') return [this.wires[s.id - 1]];
    if (s.type === 'net') return this.wires.filter((w) => w.net === s.id);
    if (s.type === 'kind') return this.wires.filter((w) => w.k === s.id);
    const part = this.parts.get(s.id);
    return this.wires.filter((w) => w.cable.A.part === part || w.cable.B.part === part);
  }

  renderTable() {
    const q = this.search.value.trim().toLowerCase();
    const scope = this.scope();
    const selWire = this.sel?.type === 'wire' ? this.sel.id : null;
    const rows = this.wires.filter((w) => (!scope || scope.has(w)) && (!q || w.text.includes(q)));
    const cell = (e) => `<b>${esc(e.name)}</b>${e.pin ? `<small>${esc(e.pin)}</small>` : ''}`;
    this.tbody.innerHTML =
      rows
        .map((w) => `<tr data-wire="${w.num}" class="${w.num === selWire ? 'on' : ''}" tabindex="0">
          <td class="num"><span class="sw" style="background:${w.color}"></span>${w.num}</td>
          <td>${cell(w.A)}</td><td>${cell(w.B)}</td>
          <td class="net"><button type="button" data-net="${esc(w.net)}" title="Xem cả net ${esc(w.net)}">${esc(w.net)}</button></td>
        </tr>`)
        .join('') || '<tr class="empty"><td colspan="4">Không có dây nào khớp.</td></tr>';
    this.count.textContent = rows.length === this.wires.length ? this.wires.length : `${rows.length}/${this.wires.length}`;

    const s = this.sel;
    this.filter.classList.toggle('hidden', !scope);
    if (scope) {
      const name = s.type === 'part' ? this.parts.get(s.id).name : s.type === 'net' ? `net ${s.id}` : WIRE_KINDS[s.id][0];
      this.filter.innerHTML = `Đang lọc: <b>${esc(name)}</b> <button type="button" data-act="clear" aria-label="Bỏ lọc">×</button>`;
    }
    // cuộn riêng bảng tới dòng đang chọn (scrollIntoView sẽ cuộn cả trang)
    const row = selWire && this.tbody.querySelector('tr.on');
    if (row) {
      const wrap = this.tableWrap;
      const head = this.tbody.previousElementSibling?.offsetHeight || 0;
      if (row.offsetTop - head < wrap.scrollTop) wrap.scrollTop = row.offsetTop - head;
      else if (row.offsetTop + row.offsetHeight > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = row.offsetTop + row.offsetHeight - wrap.clientHeight;
    }
  }

  // ---------- Chọn ----------
  select(sel, { zoom = false } = {}) {
    if (sel && this.sel && sel.type === this.sel.type && sel.id === this.sel.id && !zoom) sel = null;
    this.sel = sel;
    const on = new Set(this.wiresFor(sel));
    const parts = new Set();
    for (const w of on) {
      for (const e of [w.cable.A, w.cable.B]) {
        if (e.part) parts.add(e.part);
        if (e.splice) for (const x of [e.splice.A, e.splice.B]) x.part && parts.add(x.part);
      }
    }
    if (sel?.type === 'part') parts.add(this.parts.get(sel.id));

    this.root.classList.toggle('sel', !!sel);
    for (const w of this.wires) w.el.classList.toggle('on', on.has(w));
    for (const c of this.cables.values()) c.el.classList.toggle('on', c.wires.some((w) => on.has(w)));
    for (const p of this.parts.values()) {
      p.el.classList.toggle('on', parts.has(p));
      p.el.classList.toggle('cur', sel?.type === 'part' && sel.id === p.id);
    }
    this.legend.querySelectorAll('.wd-lg').forEach((b) => b.setAttribute('aria-pressed', sel?.type === 'kind' && sel.id === b.dataset.kind));

    // dòng chảy chạy dọc dây đang chọn
    this.flowLayer.replaceChildren();
    if (sel && sel.type !== 'kind' && on.size <= 12) {
      for (const w of on) svgEl('path', { class: 'wd-flow', d: w.d, 'stroke-width': Math.max(1.4, w.width - 1) }, this.flowLayer);
    }

    this.renderInfo();
    this.renderTable();
    if (zoom && on.size) this.fitBox(bboxOf([...on].flatMap((w) => w.pts), 70), true, 1.4);
  }

  renderInfo() {
    const s = this.sel;
    this.info.classList.toggle('hidden', !s || s.type === 'kind');
    if (!s || s.type === 'kind') return;
    const close = '<button class="close" type="button" data-act="clear" aria-label="Đóng">×</button>';
    if (s.type === 'part') {
      const p = this.parts.get(s.id);
      const n = this.wiresFor(s).length;
      this.info.innerHTML = `${close}
        <div class="grp">${esc((PART_KINDS[p.kind] || PART_KINDS.conn)[0])} · #${p.n}</div>
        <h3>${esc(p.name)}</h3>
        ${p.sub ? `<p class="muted">${esc(p.sub)}</p>` : ''}
        ${p.note ? `<p>${esc(p.note)}</p>` : ''}
        <dl>${p.qty ? `<dt>Số lượng</dt><dd>${esc(p.qty)}</dd>` : ''}<dt>Số dây nối</dt><dd>${n}</dd></dl>`;
      return;
    }
    if (s.type === 'net') {
      const ws = this.wiresFor(s);
      const names = [...new Set(ws.flatMap((w) => [w.A, w.B]).filter((e) => e.part).map((e) => e.name))];
      this.info.innerHTML = `${close}
        <div class="grp">Net · ${ws.length} dây</div>
        <h3><span class="sw" style="background:${ws[0]?.color}"></span>${esc(s.id)}</h3>
        <p>Mọi điểm trên net này thông nhau: ${esc(names.join(', '))}.</p>`;
      return;
    }
    const w = this.wires[s.id - 1];
    const end = (label, e) => `<div><small>${label}</small><b>${esc(e.name)}</b>${e.pin ? `<span>${esc(e.pin)}</span>` : ''}</div>`;
    this.info.innerHTML = `${close}
      <div class="grp">Dây ${w.num} · ${esc(WIRE_KINDS[w.k]?.[0] || '')}</div>
      <h3><span class="sw" style="background:${w.color}"></span>${esc(w.net)}</h3>
      <div class="wd-route">${end('Từ', w.A)}<div class="arrow" aria-hidden="true">↓</div>${end('Đến', w.B)}</div>
      ${w.cable.note ? `<p class="muted">${esc(w.cable.note)}</p>` : ''}
      ${w.cable.wires.length > 1 ? `<p class="muted">Nằm trong cáp ${w.cable.wires.length} dây: ${w.cable.wires.map((x) => x.num).join(', ')}.</p>` : ''}`;
  }

  // ---------- Thu phóng ----------
  apply() {
    this.g.setAttribute('transform', `translate(${r1(this.view.x)},${r1(this.view.y)}) scale(${this.view.k.toFixed(4)})`);
  }

  fitBox([x0, y0, x1, y1], animate, maxK = 2.5) {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // chừa chỗ cho thanh công cụ, chú thích, và thẻ thông tin nếu đang mở
    const left = !this.info.classList.contains('hidden') && r.width > 700 ? this.info.offsetWidth + 28 : 24;
    const right = 24;
    const top = 50;
    const bottom = 46;
    const k = Math.min((r.width - left - right) / (x1 - x0), (r.height - top - bottom) / (y1 - y0), maxK);
    const t = {
      k,
      x: left + (r.width - left - right) / 2 - ((x0 + x1) / 2) * k,
      y: top + (r.height - top - bottom) / 2 - ((y0 + y1) / 2) * k,
    };
    if (animate) this.animateTo(t);
    else { this.stopAnim(); this.view = t; this.apply(); }
  }

  fit(animate = true) {
    const [W, H] = this.data.size;
    this.fitBox([0, 0, W, H], animate);
    this.touched = false;
  }

  zoomAt(f, cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    const sx = cx ?? r.width / 2;
    const sy = cy ?? r.height / 2;
    this.stopAnim();
    const k = clamp(this.view.k * f, 0.2, 5);
    this.view.x = sx - (sx - this.view.x) * (k / this.view.k);
    this.view.y = sy - (sy - this.view.y) * (k / this.view.k);
    this.view.k = k;
    this.touched = true;
    this.apply();
  }

  animateTo(t) {
    this.stopAnim();
    const jump = () => { this.stopAnim(); this.view = t; this.apply(); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { jump(); this.touched = true; return; }
    const s = { ...this.view };
    const t0 = performance.now();
    const step = (now) => {
      const u = clamp((now - t0) / 320, 0, 1);
      const e = 1 - (1 - u) ** 3;
      this.view = { x: s.x + (t.x - s.x) * e, y: s.y + (t.y - s.y) * e, k: s.k + (t.k - s.k) * e };
      this.apply();
      if (u < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
    this.animEnd = setTimeout(jump, 450); // trình duyệt bỏ khung hình (tab nền…) thì vẫn tới đích
    this.touched = true;
  }

  stopAnim() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.animEnd);
  }

  // ---------- Sự kiện ----------
  activate(on) {
    this.active = on;
    this.canvas.classList.toggle('active', on);
  }

  showTip(w, e) {
    const r = this.canvas.getBoundingClientRect();
    this.tip.innerHTML = `<b>Dây ${w.num}</b> · ${esc(w.net)}<br>${esc(w.A.name)}${w.A.pin ? ` · ${esc(w.A.pin)}` : ''} → ${esc(w.B.name)}${w.B.pin ? ` · ${esc(w.B.pin)}` : ''}`;
    this.tip.classList.remove('hidden');
    const x = Math.min(e.clientX - r.left, r.width - this.tip.offsetWidth - 16);
    this.tip.style.left = `${Math.max(4, x)}px`;
    this.tip.style.top = `${e.clientY - r.top}px`;
  }

  hideTip() {
    this.tip.classList.add('hidden');
  }

  setHover(num) {
    if (this.hovered === num) return;
    if (this.hovered) this.wires[this.hovered - 1].el.classList.remove('hover');
    this.hovered = num;
    if (num) this.wires[num - 1].el.classList.add('hover');
  }

  bind() {
    const c = this.canvas;
    let drag = null;
    const pointers = new Map();
    let pinch = null;

    c.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, .wd-info, .wd-legend')) return;
      this.activate(true);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
        drag = null;
        return;
      }
      drag = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y, moved: false, id: e.pointerId };
    });
    c.addEventListener('pointermove', (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const r = c.getBoundingClientRect();
        this.zoomAt(d / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
        pinch.d = d;
        return;
      }
      if (drag && e.pointerId === drag.id) {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 4) {
          drag.moved = true;
          c.setPointerCapture(e.pointerId);
          c.classList.add('dragging');
          this.hideTip();
        }
        if (drag.moved) {
          this.stopAnim();
          this.view.x = drag.vx + dx;
          this.view.y = drag.vy + dy;
          this.touched = true;
          this.apply();
        }
        return;
      }
      const hit = e.target.closest?.('[data-wire]');
      this.setHover(hit ? +hit.dataset.wire : null);
      if (hit) this.showTip(this.wires[hit.dataset.wire - 1], e);
      else this.hideTip();
    });
    const up = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      c.classList.remove('dragging');
      if (moved) return;
      const wire = e.target.closest?.('[data-wire]');
      const part = e.target.closest?.('[data-part]');
      if (wire) this.select({ type: 'wire', id: +wire.dataset.wire });
      else if (part) this.select({ type: 'part', id: part.dataset.part });
      else if (this.sel) this.select(null);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { this.hideTip(); this.setHover(null); });
    c.addEventListener('wheel', (e) => {
      if (!this.active && !e.ctrlKey) return; // chưa bấm vào thì để trang cuộn bình thường
      e.preventDefault();
      const r = c.getBoundingClientRect();
      this.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    document.addEventListener('pointerdown', (e) => { if (!this.root.contains(e.target)) this.activate(false); });

    c.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.select(null);
      else if (e.key === '+' || e.key === '=') this.zoomAt(1.25);
      else if (e.key === '-') this.zoomAt(0.8);
      else if (e.key === '0') this.fit();
      else return;
      e.preventDefault();
    });

    this.root.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'full') document.fullscreenElement ? document.exitFullscreen() : this.root.requestFullscreen?.();
      else if (act === 'panel') {
        const hidden = this.root.classList.toggle('no-panel');
        this.root.querySelector('.wd-tools.tr [data-act="panel"]').setAttribute('aria-pressed', !hidden);
      } else if (act === 'in') this.zoomAt(1.3);
      else if (act === 'out') this.zoomAt(1 / 1.3);
      else if (act === 'fit') this.fit();
      else if (act === 'clear') this.select(null);
    });

    this.legend.addEventListener('click', (e) => {
      const b = e.target.closest('[data-kind]');
      if (b) this.select({ type: 'kind', id: b.dataset.kind });
    });

    this.search.addEventListener('input', () => this.renderTable());
    this.tbody.addEventListener('click', (e) => {
      const net = e.target.closest('[data-net]');
      if (net) return this.select({ type: 'net', id: net.dataset.net }, { zoom: true });
      const tr = e.target.closest('tr[data-wire]');
      if (tr) this.select({ type: 'wire', id: +tr.dataset.wire }, { zoom: true });
    });
    this.tbody.addEventListener('keydown', (e) => {
      const tr = e.target.closest('tr[data-wire]');
      if (!tr || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      this.select({ type: 'wire', id: +tr.dataset.wire }, { zoom: true });
    });
    this.tbody.addEventListener('mouseover', (e) => {
      const tr = e.target.closest('tr[data-wire]');
      this.setHover(tr ? +tr.dataset.wire : null);
    });
    this.tbody.addEventListener('mouseleave', () => this.setHover(null));
  }
}
