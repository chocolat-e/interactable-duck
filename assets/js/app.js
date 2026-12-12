// Khung ứng dụng: đọc project.json, điền thanh trên cùng, và điều hướng giữa các tab theo hash:
//   #/overview   #/docs/<nhóm>/<trang>   #/wiring   #/files/<đường dẫn tệp>

import { $, fetchJson, fileUrl } from './util.js';
import { initOverview } from './overview.js';
import { initDocs } from './docs.js';
import { initFiles } from './files.js';
import { initWiring } from './wiring-tab.js';

const DEFAULT_PROJECT = { name: 'Interactable Duck', tagline: '', about: '', repo: '', branch: 'main', links: [], gallery: [] };

const project = { ...DEFAULT_PROJECT, ...(await fetchJson('project.json').catch(() => ({}))) };
const repoUrl = project.repo ? `https://github.com/${project.repo}` : '';

const ctx = {
  project,
  repoUrl,
  /** Link GitHub cho một tệp hoặc thư mục trong repo. */
  ghUrl: (path, dir = false) => (repoUrl ? `${repoUrl}/${dir ? 'tree' : 'blob'}/${project.branch}/${fileUrl(path)}` : ''),
  manifest: fetchJson('models/manifest.json').catch(() => ({ parts: [] })),
  docs: fetchJson('data/docs.json').catch(() => ({ sections: [] })),
  files: fetchJson('data/files.json').catch(() => ({ files: [] })),
};

// Link nội bộ trong markdown: trang tài liệu -> tab Tài liệu, còn lại -> tab Tệp
const docsByFile = new Map();
ctx.docs.then((d) => d.sections.forEach((s) => s.pages.forEach((p) => docsByFile.set(p.file, p.slug))));
ctx.linkFor = (path) => (docsByFile.has(path) ? `#/docs/${docsByFile.get(path)}` : `#/files/${fileUrl(path)}`);

// ---------- Thanh trên cùng ----------
document.title = project.name;
$('crumb-name').textContent = project.name;
$('tabbar-name').textContent = project.name;
if (repoUrl) {
  const owner = project.repo.split('/')[0];
  Object.assign($('crumb-owner'), { textContent: owner, href: `https://github.com/${owner}` });
  $('top-gh').href = repoUrl;
  $('top-star').href = repoUrl;
  $('tab-prs').href = `${repoUrl}/pulls`;
  $('tab-issues').href = `${repoUrl}/issues`;
} else {
  for (const id of ['crumb-owner', 'top-gh', 'top-star', 'tab-prs', 'tab-issues']) $(id).classList.add('hidden');
}

// ---------- Điều hướng ----------
const INIT = { overview: initOverview, docs: initDocs, wiring: initWiring, files: initFiles };
if (project.wiring) $('tab-wiring').classList.remove('hidden');
const tabs = {};
let current = null;

function route() {
  const [tab, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  const name = Object.hasOwn(INIT, tab) && (tab !== 'wiring' || project.wiring) ? tab : 'overview';
  const arg = decodeURIComponent(rest.join('/'));

  if (name !== current) {
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${name}`));
    document.querySelectorAll('.tab[data-tab]').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    window.scrollTo(0, 0);
    current = name;
  }
  tabs[name] ??= INIT[name](ctx);
  tabs[name].show(arg);
}

addEventListener('hashchange', route);
route();
