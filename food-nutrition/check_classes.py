"""Cek apakah nama kelas model cocok dengan app/nutrition_data.json.

Pemakaian:  python check_classes.py models/best.pt
"""
import json
import sys
from pathlib import Path

from ultralytics import YOLO

model_path = sys.argv[1] if len(sys.argv) > 1 else "models/best.pt"
model = YOLO(model_path)

db = json.loads(Path("app/nutrition_data.json").read_text(encoding="utf-8"))
foods, aliases = set(db["foods"]), db.get("aliases", {})

missing = 0
for idx, name in model.names.items():
    key = name.strip().lower().replace(" ", "_")
    key = aliases.get(key, key)
    ok = key in foods
    missing += not ok
    print(f"{idx:>3}  {name:<25} {'OK' if ok else 'TIDAK ADA di nutrition_data.json'}")

print("\nSemua kelas sudah punya data gizi." if not missing
      else f"\n{missing} kelas belum punya data gizi. Tambahkan ke app/nutrition_data.json.")
