"""Kalibrasi default_portion_g dan ref_area_ratio dari portion_data.csv.

Pemakaian:
    python labelstudio/calibrate_portions.py            # hanya tampilkan usulan
    python labelstudio/calibrate_portions.py --apply    # tulis ke app/nutrition_data.json (cadangan .bak dibuat)

Rumus di app/main.py:  gram = default_portion_g x (luas_objek / ref_area_ratio)
Di sini: default_portion_g = median berat, ref_area_ratio = median luas polygon (dari baris yang sama).
Hasilnya baik hanya jika foto diambil dengan jarak/tinggi kamera yang kurang lebih konsisten.
"""
import argparse
import csv
import json
import shutil
import statistics
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", default=str(ROOT / "dataset" / "portion_data.csv"))
    ap.add_argument("--nutrition", default=str(ROOT / "app" / "nutrition_data.json"))
    ap.add_argument("--min-n", type=int, default=5, help="minimal contoh berbobot per kelas")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    data = defaultdict(list)
    with open(args.csv, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["berat_g"].strip():
                data[row["class"]].append((float(row["berat_g"]), float(row["area_ratio"])))

    nd_path = Path(args.nutrition)
    db = json.loads(nd_path.read_text(encoding="utf-8"))
    foods = db["foods"]

    print(f"{'kelas':<16}{'n':>4}  {'porsi lama':>10} -> {'baru':<6}  {'luas lama':>9} -> {'baru':<7}")
    changed = 0
    for cls, rows in sorted(data.items()):
        if cls not in foods:
            print(f"{cls:<16}{len(rows):>4}  (tidak ada di nutrition_data.json, dilewati)")
            continue
        if len(rows) < args.min_n:
            print(f"{cls:<16}{len(rows):>4}  (kurang dari {args.min_n} contoh, dilewati)")
            continue
        new_g = round(statistics.median(r[0] for r in rows))
        new_a = round(statistics.median(r[1] for r in rows), 4)
        f_ = foods[cls]
        print(f"{cls:<16}{len(rows):>4}  {f_['default_portion_g']:>10} -> {new_g:<6}  {f_['ref_area_ratio']:>9} -> {new_a:<7}")
        if args.apply:
            f_["default_portion_g"], f_["ref_area_ratio"] = new_g, new_a
            changed += 1

    if args.apply and changed:
        shutil.copy(nd_path, str(nd_path) + ".bak")
        nd_path.write_text(json.dumps(db, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\n{changed} kelas diperbarui. Cadangan: {nd_path}.bak")
    elif args.apply:
        print("\nTidak ada yang diperbarui.")
    else:
        print("\n(Hanya usulan. Tambahkan --apply untuk menulis.)")


if __name__ == "__main__":
    main()
