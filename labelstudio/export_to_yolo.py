"""Ubah ekspor JSON Label Studio (polygon) menjadi dataset YOLO-seg untuk Colab.

Pemakaian (dari folder proyek):
    python labelstudio/export_to_yolo.py export.json --images-dir C:\\foto_nampan

Keluaran di folder dataset/:
    train|valid|test / images + labels   (format YOLO segmentation)
    data.yaml
    portion_data.csv                      (luas polygon + berat gram, untuk kalibrasi porsi)
dataset.zip                               (unggah ke Google Drive)

Pembagian train/valid/test dilakukan PER SESI: nama file S01_001.jpg -> sesi "S01".
Semua foto dari satu sesi masuk ke split yang sama agar tidak ada kebocoran data.
"""
import argparse
import csv
import json
import random
import re
import shutil
import sys
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import unquote

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
HASH_PREFIX = re.compile(r"^[0-9a-f]{8}-")  # awalan yang ditambahkan Label Studio saat upload


def read_classes(path: Path):
    lines = path.read_text(encoding="utf-8").splitlines()
    return [l.strip() for l in lines if l.strip() and not l.strip().startswith("#")]


def clean_name(ref: str) -> str:
    name = Path(unquote(ref).replace("\\", "/")).name
    return HASH_PREFIX.sub("", name)


def poly_area(pts):
    s = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2


def clip01(v):
    return min(max(v, 0.0), 1.0)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("export_json", help="File ekspor Label Studio (format JSON, bukan JSON-MIN)")
    ap.add_argument("--images-dir", required=True, help="Folder foto ASLI (dicari rekursif)")
    ap.add_argument("--classes", default=str(HERE / "classes.txt"))
    ap.add_argument("--out", default=str(ROOT / "dataset"))
    ap.add_argument("--ratios", type=float, nargs=3, default=[0.7, 0.2, 0.1], metavar=("TRAIN", "VALID", "TEST"))
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    classes = read_classes(Path(args.classes))
    cid_of = {c: i for i, c in enumerate(classes)}

    # indeks foto asli berdasarkan nama file
    index = {}
    for p in Path(args.images_dir).rglob("*"):
        if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp"):
            index.setdefault(p.name, p)
    if not index:
        sys.exit(f"Tidak ada gambar ditemukan di {args.images_dir}")

    tasks = json.loads(Path(args.export_json).read_text(encoding="utf-8"))
    records, seen = [], set()
    n_noann = n_empty = n_nofile = n_dup = 0
    unknown = Counter()
    skipped_types = Counter()

    for task in tasks:
        anns = [a for a in task.get("annotations", []) if not a.get("was_cancelled")]
        if not anns:
            n_noann += 1
            continue
        ann = anns[-1]
        name = clean_name(task["data"].get("image", ""))
        src = index.get(name)
        if src is None:
            n_nofile += 1
            print(f"  [!] foto asli tidak ditemukan: {name}")
            continue
        if name in seen:
            n_dup += 1
            print(f"  [!] nama file ganda dilewati: {name}")
            continue

        regions = defaultdict(dict)
        for r in ann.get("result", []):
            rid, rtype, val = r.get("id"), r.get("type"), r.get("value", {})
            if rtype == "polygonlabels":
                regions[rid]["label"] = val["polygonlabels"][0]
                regions[rid]["pts"] = [(clip01(x / 100), clip01(y / 100)) for x, y in val["points"]]
            elif rtype == "number":
                regions[rid]["berat_g"] = val.get("number")
            else:
                skipped_types[rtype] += 1

        objs = []
        for reg in regions.values():
            if "pts" not in reg:
                continue
            label = reg["label"]
            if label not in cid_of:
                unknown[label] += 1
                continue
            if len(reg["pts"]) < 3:
                continue
            objs.append((cid_of[label], label, reg["pts"], reg.get("berat_g")))
        if not objs:
            n_empty += 1
            continue
        seen.add(name)
        records.append({"name": name, "src": src, "objs": objs})

    if not records:
        sys.exit("Tidak ada anotasi polygon yang bisa dipakai.")

    # ---- pembagian per sesi ----
    groups = defaultdict(list)
    for r in records:
        stem = Path(r["name"]).stem
        groups[stem.split("_")[0] if "_" in stem else stem].append(r)
    if len(groups) == len(records):
        print("[!] Nama file tidak memakai awalan sesi (mis. S01_001.jpg). Pembagian dilakukan per gambar,")
        print("    sehingga foto yang mirip bisa tersebar di train dan test (skor evaluasi jadi terlalu optimis).")

    keys = sorted(groups)
    random.Random(args.seed).shuffle(keys)
    total = len(records)
    names = ("train", "valid", "test")
    targets = {n: max(r * total, 1e-9) for n, r in zip(names, args.ratios)}
    current = {n: 0 for n in names}
    split_of = {}
    for k in keys:
        # pilih split dengan kekurangan relatif terbesar (agar valid/test tidak kosong bila sesi >= 3)
        best = max(names, key=lambda n: (targets[n] - current[n]) / targets[n] if args.ratios[names.index(n)] > 0 else -1)
        for r in groups[k]:
            split_of[r["name"]] = best
        current[best] += len(groups[k])

    # ---- tulis dataset ----
    out = Path(args.out)
    if out.exists():
        shutil.rmtree(out)
    for s in ("train", "valid", "test"):
        (out / s / "images").mkdir(parents=True)
        (out / s / "labels").mkdir(parents=True)

    stats = defaultdict(Counter)
    csv_rows = []
    for r in records:
        split = split_of[r["name"]]
        shutil.copy2(r["src"], out / split / "images" / r["name"])
        lines = []
        for cid, label, pts, berat in r["objs"]:
            lines.append(f"{cid} " + " ".join(f"{x:.6f} {y:.6f}" for x, y in pts))
            stats[split][label] += 1
            csv_rows.append([r["name"], split, label, f"{poly_area(pts):.5f}",
                             "" if berat in (None, "") else berat])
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
    print(f"\nGambar dipakai: {total} | tanpa anotasi: {n_noann} | anotasi kosong: {n_empty} | "
          f"foto asli hilang: {n_nofile} | nama ganda: {n_dup}")
    for s in ("train", "valid", "test"):
        n_img = sum(1 for v in split_of.values() if v == s)
        print(f"  {s:<6} gambar={n_img:<5} objek={sum(stats[s].values())}")
    print("\nObjek per kelas (train/valid/test):")
    for c in classes:
        print(f"  {c:<18} {stats['train'][c]:>4} / {stats['valid'][c]:>4} / {stats['test'][c]:>4}")
    if unknown:
        print("\n[!] Label tidak ada di classes.txt (dilewati):", dict(unknown))
    if skipped_types:
        print("[!] Tipe anotasi diabaikan (hanya polygon + number yang dipakai):", dict(skipped_types))
    if not any(v == "test" for v in split_of.values()):
        print("[!] Split test kosong (sesi terlalu sedikit). Tambah sesi foto agar ada data uji terpisah.")
    n_w = sum(1 for row in csv_rows if row[4] != "")
    print(f"\nObjek dengan berat (g): {n_w}/{len(csv_rows)}")
    print(f"\nSelesai. Unggah ke Google Drive: {zip_path}")


if __name__ == "__main__":
    main()
