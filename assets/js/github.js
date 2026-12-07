// Gọi GitHub REST API công khai (không cần token, giới hạn 60 lượt/giờ cho mỗi IP).
// Kết quả được lưu 10 phút trong sessionStorage để không tốn lượt gọi khi chuyển tab.

const TTL = 10 * 60 * 1000;

export async function gh(path) {
  const key = `gh:${path}`;
  try {
    const hit = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (hit && Date.now() - hit.t < TTL) return hit.d;
  } catch { /* bỏ qua cache hỏng */ }

  const res = await fetch(`https://api.github.com/${path}`, { headers: { Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`GitHub API ${path}: HTTP ${res.status}`);
  const d = await res.json();
  try {
    sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), d }));
  } catch { /* hết chỗ thì thôi */ }
  return d;
}
