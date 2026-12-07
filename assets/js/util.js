export { escapeHtml } from './duck-viewer.js';

export const $ = (id) => document.getElementById(id);

export async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

let toastTimer;
export function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

export async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    toast('Trình duyệt không cho sao chép, hãy copy thủ công: ' + text);
  }
}

export function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

export const fmtNum = (n) => Math.round(n).toLocaleString('vi-VN');

export function timeAgo(iso) {
  const diff = (new Date(iso) - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' });
  const steps = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [unit, s] of steps) if (Math.abs(diff) >= s) return rtf.format(Math.round(diff / s), unit);
  return 'vừa xong';
}

/** Đường dẫn file trong repo -> URL tương đối để tải (giữ dấu /, mã hoá ký tự đặc biệt). */
export const fileUrl = (path) => path.split('/').map(encodeURIComponent).join('/');

/** Loại file để chọn icon và cách xem trước. */
const TEXT_EXT = new Set(['txt', 'py', 'js', 'mjs', 'ts', 'json', 'yaml', 'yml', 'toml', 'cfg', 'ini', 'xml', 'csv', 'html', 'css', 'sh', 'bat', 'ps1', 'c', 'cc', 'cpp', 'h', 'hpp', 'ino', 'rs', 'go', 'java', 'urdf', 'sdf', 'xacro', 'drawio', 'svgz', 'scad', 'gcode', 'log']);
const CODE_EXT = new Set(['py', 'js', 'mjs', 'ts', 'json', 'yaml', 'yml', 'toml', 'xml', 'html', 'css', 'sh', 'bat', 'ps1', 'c', 'cc', 'cpp', 'h', 'hpp', 'ino', 'rs', 'go', 'java', 'urdf', 'sdf', 'xacro', 'scad']);
const IMG_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif']);

export function fileKind(path) {
  const name = path.split('/').pop();
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  if (ext === 'stl') return 'stl';
  if (ext === 'md' || ext === 'markdown') return 'md';
  if (IMG_EXT.has(ext)) return 'img';
  if (CODE_EXT.has(ext)) return 'code';
  if (TEXT_EXT.has(ext) || !ext || name.startsWith('.')) return 'text';
  return 'file';
}

export const KIND_ICON = { stl: 'i-cube', md: 'i-md', img: 'i-img', code: 'i-code', text: 'i-file', file: 'i-file' };
export const icon = (id, cls = '') => `<svg class="i ${cls}"><use href="#${id}"/></svg>`;
