import { DuckViewer } from './duck-viewer.js';
import { renderMarkdown } from './markdown.js';
import { $, escapeHtml, fileUrl, fmtBytes, fileKind, KIND_ICON, icon } from './util.js';

const MAX_TEXT = 1.5 * 1024 * 1024; // file văn bản lớn hơn thì không xem trước

export function initFiles(ctx) {
  const treeEl = $('tree');
  const body = $('file-body');
  const open = new Set();
  let root = null;
  let sizes = new Map();
  let selected = '';
  let filter = '';
  let token = 0;
  let stl = null; // { stage, viewer } tạo khi cần lần đầu

  const ready = ctx.files.then(({ files }) => {
    root = { dirs: new Map(), files: [] };
    for (const f of files) {
      sizes.set(f.path, f.size);
      const parts = f.path.split('/');
      let node = root;
      parts.slice(0, -1).forEach((name, i) => {
        if (!node.dirs.has(name)) node.dirs.set(name, { dirs: new Map(), files: [], path: parts.slice(0, i + 1).join('/') });
        node = node.dirs.get(name);
      });
      node.files.push(f.path);
    }
    // Mặc định mở các thư mục cấp đầu, giống cách xem repo trên GitHub
    for (const d of root.dirs.values()) open.add(d.path);
  });

  // ---------- Cây thư mục ----------
  function renderTree() {
    const q = filter.toLowerCase();
    const rows = [];
    const matches = (node) => node.files.some((p) => p.toLowerCase().includes(q)) || [...node.dirs.values()].some(matches);

    const walk = (node, depth) => {
      const pad = `style="padding-left:${6 + depth * 16}px"`;
      for (const [name, dir] of [...node.dirs].sort(([a], [b]) => a.localeCompare(b))) {
        if (q && !matches(dir)) continue;
        const isOpen = q || open.has(dir.path);
        rows.push(`<div class="tree-row ${isOpen ? 'open' : ''}" role="treeitem" aria-expanded="${!!isOpen}" data-dir="${escapeHtml(dir.path)}" ${pad}>
          <svg class="chev"><use href="#i-chev"/></svg>${icon('i-folder', 'ft-folder')}<span class="name">${escapeHtml(name)}</span>${ghBadge(dir.path, true)}</div>`);
        if (isOpen) walk(dir, depth + 1);
      }
      for (const path of [...node.files].sort((a, b) => a.localeCompare(b))) {
        if (q && !path.toLowerCase().includes(q)) continue;
        const kind = fileKind(path);
        rows.push(`<div class="tree-row ${path === selected ? 'active' : ''}" role="treeitem" data-file="${escapeHtml(path)}" ${pad}>
          <span class="spacer-chev"></span>${icon(KIND_ICON[kind], `ft-${kind === 'text' ? 'file' : kind}`)}<span class="name">${escapeHtml(path.split('/').pop())}</span>${ghBadge(path)}</div>`);
      }
    };
    walk(root, 0);
    treeEl.innerHTML = rows.join('') || '<p class="muted" style="padding:10px">Không có tệp nào khớp.</p>';
  }

  const ghBadge = (path, dir) => (ctx.repoUrl ? `<a class="gh" href="${escapeHtml(ctx.ghUrl(path, dir))}" target="_blank" rel="noopener" title="Xem trên GitHub">GITHUB</a>` : '');

  treeEl.addEventListener('click', (e) => {
    if (e.target.closest('.gh')) return;
    const row = e.target.closest('.tree-row');
    if (!row) return;
    if (row.dataset.dir) {
      const p = row.dataset.dir;
      open.has(p) ? open.delete(p) : open.add(p);
      renderTree();
    } else {
      location.hash = `#/files/${fileUrl(row.dataset.file)}`;
    }
  });
  $('file-filter').addEventListener('input', (e) => {
    filter = e.target.value.trim();
    renderTree();
  });

  // ---------- Xem trước ----------
  async function show(path) {
    await ready;
    if (!path || !sizes.has(path)) path = sizes.has('README.md') ? 'README.md' : [...sizes.keys()][0] || '';
    selected = path;
    // mở các thư mục cha để thấy tệp đang chọn
    path.split('/').slice(0, -1).forEach((_, i, arr) => open.add(arr.slice(0, i + 1).join('/')));
    renderTree();
    treeEl.querySelector('.tree-row.active')?.scrollIntoView({ block: 'nearest' });
    preview(path);
  }

  async function preview(path) {
    const t = ++token;
    const size = sizes.get(path) ?? 0;
    const kind = path ? fileKind(path) : 'none';
    const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
    $('file-path').innerHTML = path ? `${escapeHtml(dir)}<b>${escapeHtml(path.slice(dir.length))}</b> · ${fmtBytes(size)}` : '';
    $('file-dl').href = fileUrl(path);
    $('file-gh').href = ctx.ghUrl(path);
    $('file-gh').classList.toggle('hidden', !ctx.repoUrl);
    $('file-dl').classList.toggle('hidden', !path);
    body.className = 'file-body';
    if (stl) stl.stage.remove();

    if (!path) return empty('Repo chưa có tệp nào', 'Chạy python scripts/build_data.py để tạo danh sách tệp.');

    if (kind === 'stl') {
      stl ??= createStlViewer();
      body.replaceChildren(stl.stage);
      const loading = stl.stage.querySelector('.loading');
      loading.innerHTML = '<div>Đang tải STL…</div>';
      loading.classList.remove('done');
      await stl.viewer.loadSingle(fileUrl(path), { units: (await ctx.manifest).units || 'mm', upAxis: (await ctx.manifest).upAxis || 'z' });
      return;
    }
    if (kind === 'img') {
      body.className = 'file-body center';
      body.innerHTML = `<img class="file-img" src="${escapeHtml(fileUrl(path))}" alt="${escapeHtml(path)}" />`;
      return;
    }
    if (kind === 'md' || kind === 'code' || kind === 'text') {
      if (size > MAX_TEXT) return empty('Tệp quá lớn để xem trước', `${fmtBytes(size)}. Hãy tải xuống để xem.`, true);
      body.innerHTML = '<p class="muted" style="padding:20px">Đang tải…</p>';
      let text;
      try {
        const res = await fetch(fileUrl(path), { cache: 'no-cache' });
        if (!res.ok) throw new Error(res.status);
        text = await res.text();
      } catch {
        if (t === token) empty('Không tải được tệp', 'Tệp có thể chưa được đưa lên trang web.', true);
        return;
      }
      if (t !== token) return;
      if (kind === 'md') {
        const div = document.createElement('div');
        div.className = 'md';
        renderMarkdown(div, text, path, ctx.linkFor);
        body.replaceChildren(div);
      } else {
        const lines = text.replace(/\n$/, '').split('\n');
        body.innerHTML = `<pre class="code">${lines.map((l) => `<span>${escapeHtml(l) || ' '}</span>`).join('')}</pre>`;
      }
      return;
    }
    empty('Không xem trước được loại tệp này', 'Hãy tải xuống để mở bằng phần mềm phù hợp.', true);
  }

  function empty(title, msg, withDownload = false) {
    body.className = 'file-body center';
    body.innerHTML = `<div class="empty"><strong>${escapeHtml(title)}</strong>${escapeHtml(msg)}${
      withDownload ? `<br /><a class="btn" href="${escapeHtml(fileUrl(selected))}" download>${icon('i-dl')}Tải xuống</a>` : ''
    }</div>`;
  }

  function createStlViewer() {
    const stage = document.createElement('div');
    stage.className = 'stage';
    stage.innerHTML = '<div class="loading"><div>Đang tải STL…</div></div>';
    body.replaceChildren(stage);
    const viewer = new DuckViewer(stage, { pickable: false });
    viewer.addEventListener('loaded', () => {
      const loading = stage.querySelector('.loading');
      if (viewer.parts.length) loading.classList.add('done');
      else loading.innerHTML = '<div>Không đọc được file STL này.</div>';
    });
    return { stage, viewer };
  }

  return { show };
}
