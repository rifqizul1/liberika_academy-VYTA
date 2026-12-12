"""Ubah hasil ekspor Label Studio menjadi dataset YOLO deteksi (kotak) untuk Colab.

Pemakaian (dari folder proyek), pilih salah satu sumber:
    python labelstudio/export_to_yolo.py project-2-at-....zip          # ekspor "YOLO with Images" (zip/folder)
    python labelstudio/export_to_yolo.py export.json --images-dir C:\\foto_nampan   # ekspor "JSON" + folder foto

Label kotak (RectangleLabels) dan polygon (PolygonLabels, diubah menjadi kotak pembungkusnya) sama-sama diterima.
Nama label dari Label Studio dipetakan ke kelas di classes.txt lewat class_groups.json
(mis. "ayam karage" -> ayam_tepung), jadi data di Label Studio tidak perlu diubah.

Keluaran di folder dataset/:
    train|valid|test / images + labels   (format YOLO deteksi: id cx cy w h)
    data.yaml
    portion_data.csv                      (luas objek + berat gram, untuk kalibrasi porsi)
dataset.zip                               (unggah ke Google Drive)

Pembagian train/valid/test dilakukan PER SESI agar foto yang mirip tidak tersebar di train dan test:
- nama berawalan sesi, mis. S01_001.jpg -> sesi "S01";
- nama file kamera berisi tanggal+jam ambil (IMG_20261110_122135) -> foto pada menit yang sama;
- selain itu per foto (jam di nama WhatsApp_Image_... adalah jam kirim, bukan jam foto).
Foto yang diunggah lebih dari sekali ke Label Studio dipakai satu kali (versi dengan label terbanyak).
Foto yang isinya sama tetapi namanya berbeda dimasukkan ke split yang sama (tidak bocor dari train ke test).
"""
import argparse
import csv
import json
import random
import re
import shutil
import sys
import tempfile
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import unquote

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
HASH_PREFIX = re.compile(r"^[0-9a-f]{8}-")  # awalan yang ditambahkan Label Studio saat upload
IMAGE_EXT = (".jpg", ".jpeg", ".png", ".webp")
# Luas objek dari kotak = luas kotak x 0.7, sama dengan app/main.py (model deteksi tidak punya masker).
BOX_FILL = 0.7


def read_classes(path: Path):
    lines = path.read_text(encoding="utf-8").splitlines()
    return [l.strip() for l in lines if l.strip() and not l.strip().startswith("#")]


def norm(label: str) -> str:
    return re.sub(r"\s+", " ", label.strip().lower())


def read_groups(path: Path, classes):
    """label Label Studio (dinormalisasi) -> nama kelas. Nama kelas sendiri selalu diterima."""
    mapping = {norm(c): c for c in classes}
    if path.exists():
        groups = json.loads(path.read_text(encoding="utf-8"))["groups"]
        for cls, labels in groups.items():
            if cls not in classes:
                sys.exit(f"class_groups.json memakai kelas '{cls}' yang tidak ada di classes.txt")
            for label in labels:
                mapping[norm(label)] = cls
    return mapping


def clean_name(ref: str) -> str:
    name = Path(unquote(ref).replace("\\", "/")).name
    return HASH_PREFIX.sub("", name)


def clip01(v):
    return min(max(v, 0.0), 1.0)


def box_from_corners(x1, y1, x2, y2):
    """Kotak (0..1) -> (cx, cy, w, h), dipotong ke tepi gambar. None jika kosong."""
    x1, y1, x2, y2 = clip01(x1), clip01(y1), clip01(x2), clip01(y2)
    if x2 - x1 <= 0 or y2 - y1 <= 0:
        return None
    return ((x1 + x2) / 2, (y1 + y2) / 2, x2 - x1, y2 - y1)


def session_key(name: str) -> str:
    stem = Path(name).stem
    m = re.match(r"(S\d+)_", stem, re.I)
    if m:
        return m.group(1).upper()
    m = re.search(r"(?:IMG|PXL|VID)?_?(20\d{6})_(\d{4})\d{2}", stem)
    if m:
        return f"{m.group(1)}-{m.group(2)}"  # tanggal-jam-menit pengambilan foto
    return stem


def same_photo_groups(paths, max_diff=10.0):
    """Kelompokkan foto yang isinya sama (nama beda, kompresi beda). Hasil: {indeks: indeks_wakil}.
    Ukuran: rata-rata selisih piksel abu-abu 16x16 (0-255). Foto sama < 7, foto berbeda > 18 pada data uji."""
    import numpy as np
    from PIL import Image, ImageOps

    fps = np.stack([np.asarray(ImageOps.exif_transpose(Image.open(p)).convert("L").resize((16, 16)), dtype=np.int16)
                    .ravel() for p in paths])
    parent = list(range(len(paths)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(len(paths) - 1):
        diffs = np.abs(fps[i + 1:] - fps[i]).mean(axis=1)
        for j in np.nonzero(diffs < max_diff)[0]:
            parent[find(i + 1 + int(j))] = find(i)
    return {i: find(i) for i in range(len(paths))}


def load_json_export(path: Path, images_dir: Path):
    """Ekspor JSON: label + nama file; foto diambil dari images_dir. Hasil: [(nama, path, [(label, box, berat)])]."""
    if images_dir is None:
        sys.exit("Ekspor JSON tidak berisi foto. Tambahkan --images-dir <folder foto>.")
    index = {}
    for p in images_dir.rglob("*"):
        if p.is_file() and p.suffix.lower() in IMAGE_EXT:
            index.setdefault(p.name, p)
            index.setdefault(HASH_PREFIX.sub("", p.name), p)
    if not index:
        sys.exit(f"Tidak ada gambar ditemukan di {images_dir}")

    records, skipped_types, missing = [], Counter(), 0
    for task in json.loads(path.read_text(encoding="utf-8")):
        anns = [a for a in task.get("annotations", []) if not a.get("was_cancelled")]
        if not anns:
            continue
        name = clean_name(task["data"].get("image", ""))
        src = index.get(name)
        if src is None:
            missing += 1
            print(f"  [!] foto tidak ditemukan: {name}")
            continue
        regions = defaultdict(dict)
        for r in anns[-1].get("result", []):
            rid, rtype, val = r.get("id"), r.get("type"), r.get("value", {})
            if rtype == "rectanglelabels" and not all(isinstance(val.get(k), (int, float))
                                                      for k in ("x", "y", "width", "height")):
                skipped_types["kotak tanpa koordinat"] += 1
            elif rtype == "rectanglelabels" and not val.get("rotation"):
                x, y = val["x"] / 100, val["y"] / 100
                regions[rid]["label"] = val["rectanglelabels"][0]
                regions[rid]["box"] = box_from_corners(x, y, x + val["width"] / 100, y + val["height"] / 100)
            elif rtype == "polygonlabels" and len(val.get("points", [])) >= 3:
                xs = [p[0] / 100 for p in val["points"]]
                ys = [p[1] / 100 for p in val["points"]]
                regions[rid]["label"] = val["polygonlabels"][0]
                regions[rid]["box"] = box_from_corners(min(xs), min(ys), max(xs), max(ys))
            elif rtype == "number":
                regions[rid]["berat_g"] = val.get("number")
            else:
                skipped_types[rtype if rtype != "rectanglelabels" else "kotak miring"] += 1
        objs = [(g["label"], g["box"], g.get("berat_g")) for g in regions.values() if g.get("box")]
        records.append((name, src, objs))
    if skipped_types:
        print("[!] Anotasi diabaikan:", dict(skipped_types))
    return records, missing


def load_yolo_export(src: Path):
    """Ekspor "YOLO with Images" (folder hasil ekstrak zip, berisi classes.txt, images/, labels/)."""
    names_file = next(src.rglob("classes.txt"), None)
    if names_file is None:
        sys.exit(f"classes.txt tidak ditemukan di {src}. Pastikan formatnya 'YOLO with Images'.")
    base = names_file.parent
    ls_names = [l.rstrip("\r\n") for l in names_file.read_text(encoding="utf-8").splitlines()]
    labels_dir = base / "labels"

    records, missing = [], 0
    for img in sorted((base / "images").iterdir()):
        if img.suffix.lower() not in IMAGE_EXT:
            continue
        lab = labels_dir / (img.stem + ".txt")
        if not lab.exists():
            missing += 1
            continue
        objs = []
        for line in lab.read_text(encoding="utf-8").splitlines():
            parts = line.split()
            if len(parts) != 5:
                continue
            cx, cy, w, h = map(float, parts[1:])
            box = box_from_corners(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
            if box:
                objs.append((ls_names[int(parts[0])], box, None))
        records.append((HASH_PREFIX.sub("", img.name), img, objs))
    return records, missing


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", help="Ekspor Label Studio: zip/folder 'YOLO with Images', atau file JSON")
    ap.add_argument("--images-dir", help="Folder foto (wajib untuk ekspor JSON, dicari rekursif)")
    ap.add_argument("--classes", default=str(HERE / "classes.txt"))
    ap.add_argument("--groups", default=str(HERE / "class_groups.json"))
    ap.add_argument("--out", default=str(ROOT / "dataset"))
    ap.add_argument("--ratios", type=float, nargs=3, default=[0.7, 0.2, 0.1], metavar=("TRAIN", "VALID", "TEST"))
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    classes = read_classes(Path(args.classes))
    to_class = read_groups(Path(args.groups), classes)

    source = Path(args.source)
    with tempfile.TemporaryDirectory(prefix="ls_yolo_") as tmp:
        if source.suffix.lower() == ".json":
            raw, n_nofile = load_json_export(source, Path(args.images_dir) if args.images_dir else None)
        else:
            if source.is_file():
                with zipfile.ZipFile(source) as z:
                    z.extractall(tmp)
                source = Path(tmp)
            raw, n_nofile = load_yolo_export(source)
        build_dataset(raw, n_nofile, classes, to_class, args)


def build_dataset(raw, n_nofile, classes, to_class, args):
    cid_of = {c: i for i, c in enumerate(classes)}
    by_name, unknown = {}, Counter()
    n_empty = n_dup = 0
    for name, src, objs in raw:
        mapped = []
        for label, box, berat in objs:
            cls = to_class.get(norm(label))
            if cls is None:
                unknown[label] += 1
                continue
            mapped.append((cid_of[cls], cls, box, berat))
        if not mapped:
            n_empty += 1
            continue
        if name in by_name:
            n_dup += 1
            if len(mapped) <= len(by_name[name]["objs"]):
                continue
        by_name[name] = {"name": name, "src": src, "objs": mapped}
    records = list(by_name.values())
    if n_dup:
        print(f"[!] {n_dup} foto diunggah lebih dari sekali; dipakai versi dengan label terbanyak.")

    if not records:
        sys.exit("Tidak ada anotasi yang bisa dipakai.")

    # ---- pembagian per sesi ----
    rep = same_photo_groups([r["src"] for r in records])
    key_of = [session_key(r["name"]) for r in records]
    n_same = sum(1 for i, j in rep.items() if i != j)
    if n_same:
        print(f"[!] {n_same} foto berisi gambar yang sama dengan foto lain (nama beda); dimasukkan ke split yang sama.")
    groups = defaultdict(list)
    for i, r in enumerate(records):
        groups[key_of[rep[i]]].append(r)
    if len(groups) == len(records):
        print("[!] Tidak ada sesi foto yang dikenali. Pembagian dilakukan per gambar,")
        print("    sehingga foto yang mirip bisa tersebar di train dan test (skor evaluasi jadi terlalu optimis).")

    keys = sorted(groups)
    random.Random(args.seed).shuffle(keys)
    total = len(records)
    splits = ("train", "valid", "test")
    targets = {n: max(r * total, 1e-9) for n, r in zip(splits, args.ratios)}
    current = {n: 0 for n in splits}
    split_of = {}
    for k in keys:
        # pilih split dengan kekurangan relatif terbesar (agar valid/test tidak kosong bila sesi >= 3)
        best = max(splits, key=lambda n: (targets[n] - current[n]) / targets[n] if args.ratios[splits.index(n)] > 0 else -1)
        for r in groups[k]:
            split_of[r["name"]] = best
        current[best] += len(groups[k])

    # ---- tulis dataset ----
    out = Path(args.out)
    if out.exists():
        shutil.rmtree(out)
    for s in splits:
        (out / s / "images").mkdir(parents=True)
        (out / s / "labels").mkdir(parents=True)

    stats = defaultdict(Counter)
    csv_rows = []
    for r in records:
        split = split_of[r["name"]]
        shutil.copy2(r["src"], out / split / "images" / r["name"])
        lines = []
        for cid, cls, (cx, cy, w, h), berat in r["objs"]:
            lines.append(f"{cid} {cx:.6f} {cy:.6f} {w:.6f} {h:.6f}")
            stats[split][cls] += 1
            csv_rows.append([r["name"], split, cls, f"{w * h * BOX_FILL:.5f}", "" if berat in (None, "") else berat])
        (out / split / "labels" / (Path(r["name"]).stem + ".txt")).write_text("\n".join(lines) + "\n")

    (out / "data.yaml").write_text(
        "path: .\ntrain: train/images\nval: valid/images\ntest: test/images\n"
        f"nc: {len(classes)}\nnames: {json.dumps(classes)}\n", encoding="utf-8")

    with open(out / "portion_data.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["image", "split", "class", "area_ratio", "berat_g"])
        w.writerows(csv_rows)

    zip_path = shutil.make_archive(str(out), "zip", root_dir=out)

    # ---- ringkasan ----
    print(f"\nGambar dipakai: {total} | tanpa label terpakai: {n_empty} | "
          f"foto/label hilang: {n_nofile} | nama ganda: {n_dup} | sesi: {len(groups)}")
    for s in splits:
        n_img = sum(1 for v in split_of.values() if v == s)
        print(f"  {s:<6} gambar={n_img:<5} objek={sum(stats[s].values())}")
    print("\nObjek per kelas (train/valid/test):")
    for c in classes:
        print(f"  {c:<18} {stats['train'][c]:>4} / {stats['valid'][c]:>4} / {stats['test'][c]:>4}")
    if unknown:
        print("\n[!] Label belum ada di classes.txt / class_groups.json (dilewati):", dict(unknown))
    if not any(v == "test" for v in split_of.values()):
        print("[!] Split test kosong (sesi terlalu sedikit). Tambah sesi foto agar ada data uji terpisah.")
    n_w = sum(1 for row in csv_rows if row[4] != "")
    print(f"\nObjek dengan berat (g): {n_w}/{len(csv_rows)}")
    print(f"\nSelesai. Unggah ke Google Drive: {zip_path}")


if __name__ == "__main__":
    main()
