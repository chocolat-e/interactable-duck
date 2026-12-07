import { DuckViewer } from './duck-viewer.js';
import { gh } from './github.js';
import { $, escapeHtml, copyText, fmtNum, timeAgo, fileUrl, icon } from './util.js';

export function initOverview(ctx) {
  const { project, repoUrl } = ctx;

  $('ov-name').textContent = project.name;
  $('ov-tagline').textContent = project.tagline;
  $('ov-about').textContent = project.about || project.tagline;

  // ---------- Nút thao tác ----------
  if (repoUrl) {
    $('ov-clone').addEventListener('click', () => copyText(`git clone ${repoUrl}.git`, 'Đã sao chép lệnh git clone'));
    $('ov-zip').href = `${repoUrl}/archive/refs/heads/${project.branch}.zip`;
    $('ov-star').href = repoUrl;
  } else {
    ['ov-clone', 'ov-zip', 'ov-star'].forEach((id) => $(id).classList.add('hidden'));
  }
  $('ov-share').addEventListener('click', () => copyText(location.href.split('#')[0], 'Đã sao chép đường dẫn trang'));

  // ---------- Người duy trì và link ----------
  const meta = $('ov-meta');
  const renderMeta = (contributors) => {
    const bits = [];
    if (project.maintainer) {
      const u = escapeHtml(project.maintainer);
      bits.push(`<img src="https://github.com/${u}.png?size=48" alt="" /> Duy trì bởi <a href="https://github.com/${u}" target="_blank" rel="noopener"><strong>@${u}</strong></a>`);
    }
    if (contributors) bits.push(`${contributors} người đóng góp`);
    bits.push('Công khai');
    meta.innerHTML = bits.join('<span class="sep">·</span>');
  };
  renderMeta(0);

  $('ov-links').innerHTML = (project.links || [])
    .map((l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${/github\.com/.test(l.url) ? icon('i-gh') : ''}${escapeHtml(l.label)}${icon('i-ext')}</a>`)
    .join('');

  // ---------- Thống kê ----------
  const stats = { stars: null, forks: null, parts: null, files: null, pages: null };
  const renderStats = () => {
    const item = (id, n, label) => (n == null ? '' : `<span>${icon(id)}<b>${fmtNum(n)}</b> ${label}</span>`);
    $('ov-stats').innerHTML = [
      '<span class="label">Thống kê</span>',
      item('i-star', stats.stars, 'sao'),
      item('i-fork', stats.forks, 'fork'),
      item('i-cube', stats.parts, 'chi tiết in 3D'),
      item('i-book', stats.pages, 'trang tài liệu'),
      item('i-file', stats.files, 'tệp'),
    ].join('');
  };
  ctx.manifest.then((m) => { stats.parts = (m.parts || []).length; renderStats(); });
  ctx.docs.then((d) => { stats.pages = d.sections.reduce((n, s) => n + s.pages.length, 0); renderStats(); });
  ctx.files.then((f) => { stats.files = f.files.length; renderStats(); });

  if (project.repo) {
    gh(`repos/${project.repo}`)
      .then((r) => { stats.stars = r.stargazers_count; stats.forks = r.forks_count; renderStats(); })
      .catch((e) => console.info('Không lấy được thông tin repo từ GitHub:', e.message));
    gh(`repos/${project.repo}/contributors?per_page=100`)
      .then((list) => renderMeta(list.length))
      .catch(() => {});
    gh(`repos/${project.repo}/commits?per_page=6&sha=${encodeURIComponent(project.branch)}`)
      .then((commits) => {
        $('ov-commits').innerHTML = commits
          .map((c) => {
            const msg = c.commit.message.split('\n')[0];
            const when = c.commit.author?.date || c.commit.committer?.date;
            return `<li><a href="${escapeHtml(c.html_url)}" target="_blank" rel="noopener" title="${escapeHtml(msg)}">${escapeHtml(msg)}</a><time datetime="${escapeHtml(when)}">${escapeHtml(timeAgo(when))}</time></li>`;
          })
          .join('');
        $('ov-commits-sec').classList.toggle('hidden', !commits.length);
      })
      .catch(() => {});
  }

  // ---------- Hình ảnh ----------
  if (project.gallery?.length) {
    $('ov-gallery').innerHTML = project.gallery.map((src) => `<img src="${escapeHtml(fileUrl(src))}" alt="" loading="lazy" />`).join('');
    $('ov-gallery-sec').classList.remove('hidden');
  }

  // ---------- Mô hình 3D: tự xoay, bấm vào mới điều khiển được (để cuộn trang không bị kẹt) ----------
  const stage = $('ov-stage');
  const viewer = new DuckViewer(stage, { autoRotate: true, pickable: false });
  viewer.setInteractive(false);
  stage.addEventListener('click', () => {
    if (stage.classList.contains('live')) return;
    stage.classList.add('live');
    viewer.setInteractive(true);
    viewer.setAutoRotate(false);
  });
  viewer.load();

  return { show() {} };
}
