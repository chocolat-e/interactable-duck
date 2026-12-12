// Tab "Sơ đồ điện": hiện sơ đồ ghi trong project.json (trường "wiring") trên cả màn hình.
// File .json thì vẽ sơ đồ tương tác, file ảnh thì hiện ảnh.

import { $, escapeHtml, fileUrl } from './util.js';

export function initWiring(ctx) {
  const host = $('wiring-page');
  const src = ctx.project.wiring;
  let started = false;

  function show() {
    if (started) return;
    started = true;
    if (!/\.json$/i.test(src)) {
      host.innerHTML = `<div class="overlay-img" style="position:static;height:100%"><img src="${escapeHtml(fileUrl(src))}" alt="Sơ đồ điện" /></div>`;
      return;
    }
    import('./wiring.js')
      .then(({ mountWiring }) => mountWiring(host, fileUrl(src), { fill: true }))
      .catch((err) => {
        console.error(err);
        host.innerHTML = `<div class="file-body center"><div class="empty"><strong>Không tải được sơ đồ điện</strong><code>${escapeHtml(src)}</code></div></div>`;
      });
  }

  return { show };
}
