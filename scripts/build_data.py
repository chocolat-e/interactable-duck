#!/usr/bin/env python3
"""Sinh dữ liệu cho trang web. Chạy lại mỗi khi thêm/xoá file:

    python scripts/build_data.py

Ghi ra:
- models/manifest.json  : danh sách chi tiết STL cho trình xem 3D (giữ nguyên phần đã sửa tay)
- data/files.json       : cây thư mục của repo cho tab "Tệp"
- data/docs.json        : mục lục tab "Tài liệu", đọc từ docs/<nhóm>/<trang>.md

Workflow deploy GitHub Pages cũng tự chạy script này.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "models"
DOCS = ROOT / "docs"
DATA = ROOT / "data"
MANIFEST = MODELS / "manifest.json"

PALETTE = ["#f2f2ef", "#ffc83d", "#4a4f5a", "#ff8a3d", "#7cc6fe", "#9bd18b", "#e86a92", "#b8a9ff"]
SKIP_DIRS = {".git", ".github", "_site", "node_modules", "__pycache__", ".claude", ".venv", "venv", "data"}
SKIP_FILES = {".DS_Store", "Thumbs.db"}
ORDER_PREFIX = re.compile(r"^\d+[-_ .]*")


def pretty(stem: str) -> str:
    return ORDER_PREFIX.sub("", stem).replace("_", " ").replace("-", " ").strip().capitalize()


def slugify(stem: str) -> str:
    return ORDER_PREFIX.sub("", stem).strip().lower()


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


# ---------- models/manifest.json ----------
def build_manifest() -> str:
    manifest = {"name": "Interactable Duck", "units": "mm", "upAxis": "z", "parts": []}
    if MANIFEST.exists():
        manifest.update(json.loads(MANIFEST.read_text(encoding="utf-8")))

    files = sorted(
        p.relative_to(MODELS).as_posix()
        for p in MODELS.rglob("*")
        if p.is_file() and p.suffix.lower() == ".stl"
    )
    existing = set(files)
    kept = [p for p in manifest.get("parts", []) if p.get("file") in existing]
    removed = len(manifest.get("parts", [])) - len(kept)
    known = {p["file"] for p in kept}

    added = []
    for f in files:
        if f in known:
            continue
        parts = f.split("/")
        added.append({
            "file": f,
            "name": pretty(Path(f).stem),
            "group": pretty(parts[0]) if len(parts) > 1 else "Khác",
            "qty": 1,
            "color": PALETTE[(len(kept) + len(added)) % len(PALETTE)],
        })

    manifest["parts"] = kept + added
    write_json(MANIFEST, manifest)
    return f"models/manifest.json: {len(manifest['parts'])} chi tiết (+{len(added)} mới, -{removed} đã xoá)"


# ---------- data/files.json ----------
def build_files() -> str:
    files = []
    for p in ROOT.rglob("*"):
        rel = p.relative_to(ROOT)
        if any(part in SKIP_DIRS for part in rel.parts) or not p.is_file() or p.name in SKIP_FILES:
            continue
        files.append({"path": rel.as_posix(), "size": p.stat().st_size})
    files.sort(key=lambda f: f["path"].lower())
    write_json(DATA / "files.json", {"files": files})
    return f"data/files.json: {len(files)} tệp"


# ---------- data/docs.json ----------
def page_title(md: Path) -> str:
    for line in md.read_text(encoding="utf-8").splitlines():
        if line.startswith("# "):
            return line[2:].strip()
    return pretty(md.stem)


def build_docs() -> str:
    sections = []
    if DOCS.exists():
        for folder in sorted(d for d in DOCS.iterdir() if d.is_dir()):
            meta_file = folder / "_meta.json"
            meta = json.loads(meta_file.read_text(encoding="utf-8")) if meta_file.exists() else {}
            pages = [
                {
                    "slug": f"{slugify(folder.name)}/{slugify(md.stem)}",
                    "title": page_title(md),
                    "file": md.relative_to(ROOT).as_posix(),
                }
                for md in sorted(folder.glob("*.md"))
            ]
            if pages:
                sections.append({"title": meta.get("title", pretty(folder.name)), "pages": pages})
    write_json(DATA / "docs.json", {"sections": sections})
    count = sum(len(s["pages"]) for s in sections)
    return f"data/docs.json: {len(sections)} nhóm, {count} trang"


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # console Windows mặc định không in được tiếng Việt
    print(build_manifest())
    print(build_docs())
    print(build_files())  # chạy cuối để thấy cả các file vừa sinh
    return 0


if __name__ == "__main__":
    sys.exit(main())
