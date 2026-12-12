import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { fileUrl } from './util.js';

const isExternal = (u) => /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(u);

/** Đường dẫn tương đối trong file markdown -> đường dẫn tính từ gốc repo. */
export function resolvePath(href, baseFile) {
  if (href.startsWith('/')) return decodeURIComponent(href.slice(1));
  const baseDir = baseFile.includes('/') ? baseFile.slice(0, baseFile.lastIndexOf('/') + 1) : '';
  return decodeURIComponent(new URL(href, `https://repo.invalid/${fileUrl(baseDir)}`).pathname.slice(1));
}

/**
 * Hiển thị markdown vào `el`.
 * linkFor(path) quyết định link nội bộ trỏ đi đâu (trang tài liệu hay tab Tệp).
 */
export function renderMarkdown(el, text, baseFile, linkFor) {
  el.innerHTML = DOMPurify.sanitize(marked.parse(text, { gfm: true }));

  for (const img of el.querySelectorAll('img[src]')) {
    const src = img.getAttribute('src');
    if (!isExternal(src) && !src.startsWith('data:')) img.src = fileUrl(resolvePath(src, baseFile));
    img.loading = 'lazy';
  }

  for (const a of el.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (href.startsWith('#')) continue;
    if (isExternal(href)) {
      a.target = '_blank';
      a.rel = 'noopener';
      continue;
    }
    a.href = linkFor(resolvePath(href.split('#')[0], baseFile));
  }

  for (const table of el.querySelectorAll('table')) {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    table.replaceWith(wrap);
    wrap.append(table);
  }
}
