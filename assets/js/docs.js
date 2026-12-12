import { DuckViewer, formatSize } from './duck-viewer.js';
import { renderMarkdown, resolvePath } from './markdown.js';
import { $, escapeHtml, fileUrl, fmtNum, toast } from './util.js';

export function initDocs(ctx) {
  const viewer = setupViewer(ctx);
  const nav = $('doc-nav');
  const content = $('doc-content');
  let pages = [];
  let renderToken = 0;

  const ready = ctx.docs.then((d) => {
    pages = d.sections.flatMap((s) => s.pages);
    nav.innerHTML = d.sections
      .map((s) => `<h4>${escapeHtml(s.title)}</h4>${s.pages.map((p) => `<a href="#/docs/${escapeHtml(p.slug)}" data-slug="${escapeHtml(p.slug)}">${escapeHtml(p.title)}</a>`).join('')}`)
      .join('') || '<p class="muted" style="padding:8px">Chưa có trang tài liệu nào trong <code>docs/</code>.</p>';
  });

  async function show(slug) {
    await ready;
    const i = Math.max(0, pages.findIndex((p) => p.slug === slug));
    const page = pages[i];
    nav.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.slug === page?.slug));
    if (!page) {
      content.innerHTML = '<h1>Tài liệu</h1><p>Thêm file markdown vào <code>docs/&lt;nhóm&gt;/</code> rồi chạy <code>python scripts/build_data.py</code>.</p>';
      $('doc-pager').innerHTML = '';
      return;
    }

    const token = ++renderToken;
    let text;
    try {
      text = await (await fetch(fileUrl(page.file), { cache: 'no-cache' })).text();
    } catch {
      text = `# ${page.title}\n\nKhông tải được \`${page.file}\`.`;
    }
    if (token !== renderToken) return;
    renderMarkdown(content, text, page.file, ctx.linkFor);
    await fillEmbeds(content, ctx, page.file);

    const prev = pages[i - 1];
    const next = pages[i + 1];
    $('doc-pager').innerHTML =
      (prev ? `<a href="#/docs/${escapeHtml(prev.slug)}"><small>Trước</small>${escapeHtml(prev.title)}</a>` : '') +
      (next ? `<a class="next" href="#/docs/${escapeHtml(next.slug)}"><small>Tiếp theo</small>${escapeHtml(next.title)}</a>` : '');

    // Đang đọc tài liệu ở dưới thì cuộn về đầu bài mới, không cuộn ngược lên khung 3D
    const top = document.querySelector('.doc-layout').getBoundingClientRect().top + scrollY - 110;
    if (scrollY > top) window.scrollTo({ top });
  }

  return { show, viewer };
}

/**
 * Thay các thẻ đặc biệt trong markdown bằng nội dung sinh từ dữ liệu:
 *   <div data-parts-table></div>                 bảng chi tiết in 3D từ models/manifest.json
 *   <div data-wiring="duong/dan/so-do.json"></div> sơ đồ điện tương tác (đường dẫn tính từ file markdown)
 */
async function fillEmbeds(root, ctx, baseFile) {
  const wiringSlots = root.querySelectorAll('[data-wiring]');
  if (wiringSlots.length) {
    const { mountWiring } = await import('./wiring.js');
    for (const slot of wiringSlots) {
      const src = slot.getAttribute('data-wiring') || ctx.project.wiring;
      const path = src.startsWith('/') || !baseFile ? src.replace(/^\//, '') : resolvePath(src, baseFile);
      mountWiring(slot, fileUrl(path)).catch((err) => {
        console.error(err);
        slot.innerHTML = `<p class="muted">Không tải được sơ đồ điện <code>${escapeHtml(path)}</code>.</p>`;
      });
    }
  }

  const slots = root.querySelectorAll('[data-parts-table]');
  if (!slots.length) return;
  const manifest = await ctx.manifest;
  const parts = manifest.parts || [];
  const rows = parts.length
    ? parts
        .map((p) => {
          const path = `models/${p.file}`;
          return `<tr>
            <td>${escapeHtml(p.name || p.file)}</td>
            <td>${escapeHtml(p.group || '')}</td>
            <td><a href="${escapeHtml(fileUrl(path))}" download>Tải file</a> · <a href="#/files/${escapeHtml(fileUrl(path))}">Xem 3D</a></td>
            <td class="n">${escapeHtml(p.qty ?? 1)}</td>
          </tr>`;
        })
        .join('')
    : '<tr><td colspan="4" class="muted">Chưa có chi tiết nào trong <code>models/manifest.json</code>.</td></tr>';
  const html = `<div class="table-wrap"><table>
    <thead><tr><th>Tên chi tiết</th><th>Cụm</th><th>File STL</th><th class="n">Số lượng in</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
  slots.forEach((s) => (s.outerHTML = html));
}

// ---------- Khung 3D phía trên tài liệu ----------
function setupViewer(ctx) {
  const stage = $('docs-stage');
  const viewer = new DuckViewer(stage);
  $('stage-name').textContent = ctx.project.name;

  viewer.addEventListener('progress', ({ detail: { done, total } }) => ($('docs-progress').style.width = `${(done / total) * 100}%`));
  viewer.addEventListener('error', ({ detail }) => toast(`Không tải được ${detail.file}`));
  viewer.addEventListener('loaded', ({ detail }) => {
    $('docs-loading').classList.add('done');
    $('docs-note').classList.toggle('hidden', !detail.placeholder);
    $('parts-count').textContent = viewer.parts.length;
    renderParts();
  });

  // Danh sách chi tiết
  const panel = $('parts-panel');
  const list = $('part-list');
  const partById = (id) => viewer.parts.find((p) => p.id === id);

  function renderParts() {
    const q = $('parts-search').value.trim().toLowerCase();
    const groups = new Map();
    for (const p of viewer.parts) {
      if (q && !`${p.name} ${p.group}`.toLowerCase().includes(q)) continue;
      if (!groups.has(p.group)) groups.set(p.group, []);
      groups.get(p.group).push(p);
    }
    list.innerHTML = [...groups]
      .map(([g, items]) => `
        <div class="part-group">
          <header><input type="checkbox" data-group="${escapeHtml(g)}" ${items.every((p) => p.visible) ? 'checked' : ''} title="Ẩn/hiện cả cụm" />${escapeHtml(g)}<span class="count">${items.length}</span></header>
          ${items.map((p) => `
            <div class="part-item ${p.visible ? '' : 'off'} ${viewer.selected === p ? 'selected' : ''}" data-id="${p.id}">
              <input type="checkbox" data-toggle ${p.visible ? 'checked' : ''} title="Ẩn/hiện" />
              <span class="sw" style="background:${escapeHtml(p.color)}"></span>
              <span class="name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</span>
            </div>`).join('')}
        </div>`)
      .join('') || '<p class="muted" style="padding:12px">Không tìm thấy chi tiết nào.</p>';
  }

  $('btn-parts').addEventListener('click', (e) => {
    const on = panel.classList.toggle('hidden') === false;
    e.currentTarget.setAttribute('aria-pressed', on);
  });
  $('parts-search').addEventListener('input', renderParts);
  list.addEventListener('click', (e) => {
    const item = e.target.closest('.part-item');
    if (!item || e.target.matches('input')) return;
    const part = partById(item.dataset.id);
    if (!part.visible) viewer.setPartVisible(part, true);
    viewer.select(part);
    viewer.focusPart(part);
  });
  list.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.group !== undefined) viewer.parts.filter((p) => p.group === t.dataset.group).forEach((p) => viewer.setPartVisible(p, t.checked));
    else if (t.matches('[data-toggle]')) viewer.setPartVisible(partById(t.closest('.part-item').dataset.id), t.checked);
    renderParts();
  });

  // Thẻ thông tin chi tiết đang chọn
  viewer.addEventListener('select', ({ detail: { part } }) => {
    $('info').classList.toggle('hidden', !part);
    list.querySelectorAll('.part-item').forEach((el) => el.classList.toggle('selected', el.dataset.id === part?.id));
    if (!part) return;
    $('info-group').textContent = part.group;
    $('info-name').textContent = part.name;
    $('info-size').textContent = formatSize(part, viewer.units);
    $('info-qty').textContent = part.qty;
    $('info-tris').textContent = fmtNum(part.triangles);
    $('info-file').textContent = part.file ? part.file + (part.local ? ' (trên máy bạn)' : '') : 'mô hình tạm';
    $('info-dl').classList.toggle('hidden', !part.url);
    if (part.url) $('info-dl').href = part.url;
  });
  $('info-close').addEventListener('click', () => viewer.select(null));
  $('info-focus').addEventListener('click', () => viewer.focusPart(viewer.selected));
  $('info-hide').addEventListener('click', () => { viewer.setPartVisible(viewer.selected, false); renderParts(); });

  // Công cụ hiển thị
  const toggleBtn = (id, fn) =>
    $(id).addEventListener('click', (e) => {
      const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
      e.currentTarget.setAttribute('aria-pressed', on);
      fn(on);
    });
  toggleBtn('btn-grid', (on) => viewer.setGrid(on));
  toggleBtn('btn-xray', (on) => viewer.setXray(on));
  $('btn-full').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen?.()));

  $('viewpad').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (!b) return;
    $('viewpad').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    viewer.frame(true, b.dataset.view);
  });

  // Lắp ráp / Tách rời / Sơ đồ điện
  // project.wiring là ảnh thì hiện ảnh, là file .json thì hiện sơ đồ tương tác
  const wiring = ctx.project.wiring;
  const live = /\.json$/i.test(wiring || '');
  let liveMounted = false;
  if (wiring) {
    $('mode-wiring').classList.remove('hidden');
    if (!live) $('wiring-img').src = fileUrl(wiring);
  }
  $('mode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    $('mode').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    const mode = b.dataset.mode;
    const show = mode === 'wiring';
    $(live ? 'wiring-live' : 'wiring-overlay').classList.toggle('hidden', !show);
    if (show && live && !liveMounted) {
      liveMounted = true;
      import('./wiring.js')
        .then(({ mountWiring }) => mountWiring($('wiring-live'), fileUrl(wiring), { fill: true }))
        .catch(() => toast('Không tải được sơ đồ điện'));
    }
    if (!show) viewer.animateExplode(mode === 'exploded' ? 1 : 0);
  });

  // Kéo thả STL từ máy
  let depth = 0;
  stage.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; stage.classList.add('dragging'); });
  stage.addEventListener('dragover', (e) => e.preventDefault());
  stage.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; stage.classList.remove('dragging'); } });
  stage.addEventListener('drop', async (e) => {
    e.preventDefault();
    depth = 0;
    stage.classList.remove('dragging');
    const n = await viewer.addFiles(e.dataTransfer.files);
    toast(n ? `Đã thêm ${n} file STL (chỉ trên máy bạn)` : 'Chỉ hỗ trợ file .stl');
  });

  viewer.load();
  return viewer;
}
