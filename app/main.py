"""Food Nutrition Detection System - prototype.

Jalankan dari folder proyek:
    uvicorn app.main:app --host 0.0.0.0 --port 8000
"""
import base64
import io
import json
import os
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps
from ultralytics import YOLO

BASE_DIR = Path(__file__).parent
# Ganti dengan model hasil training Anda, mis. MODEL_PATH=models/best.pt
MODEL_PATH = os.getenv("MODEL_PATH", "yolov8n-seg.pt")
CONF = float(os.getenv("CONF", "0.25"))
MAX_SIDE = 1280

NUTRIENTS = ["kcal", "carb_g", "protein_g", "fat_g", "fiber_g"]

model = YOLO(MODEL_PATH)
_db = json.loads((BASE_DIR / "nutrition_data.json").read_text(encoding="utf-8"))
FOODS = _db["foods"]
ALIASES = _db.get("aliases", {})

app = FastAPI(title="Food Nutrition Detection")
app.mount("/static", StaticFiles(directory=BASE_DIR / "static"), name="static")


def find_food(label: str):
    key = label.strip().lower().replace(" ", "_")
    key = ALIASES.get(key, key)
    return key, FOODS.get(key)


def estimate_grams(food: dict, area_ratio: float) -> int:
    """Estimasi kasar: porsi standar dikali rasio luas objek terhadap luas rujukan.
    Ganti dengan metode depth/objek referensi pada fase berikutnya."""
    factor = area_ratio / food["ref_area_ratio"]
    factor = min(max(factor, 0.3), 2.5)
    return round(food["default_portion_g"] * factor)


def load_image(data: bytes) -> np.ndarray:
    img = Image.open(io.BytesIO(data))
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    return np.array(img)  # RGB


def to_base64_jpeg(rgb: np.ndarray) -> str:
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return base64.b64encode(buf.tobytes()).decode("ascii")


COLORS = [(46, 125, 79), (214, 120, 40), (60, 110, 190), (180, 60, 90),
          (120, 90, 170), (30, 150, 160), (150, 130, 30), (90, 90, 90)]


@app.get("/")
def index():
    return FileResponse(BASE_DIR / "static" / "index.html")


@app.get("/health")
def health():
    return {"status": "ok", "model": MODEL_PATH}


@app.post("/analyze")
async def analyze(file: UploadFile = File(...)):
    data = await file.read()
    try:
        rgb = load_image(data)
    except Exception:
        raise HTTPException(400, "File bukan gambar yang valid.")

    h, w = rgb.shape[:2]
    result = model.predict(rgb, conf=CONF, verbose=False)[0]
    names = result.names
    annotated = rgb.copy()

    items, unmatched = [], []
    total = {k: 0.0 for k in NUTRIENTS}
    total_g = 0

    for i, box in enumerate(result.boxes):
        label = names[int(box.cls)]
        conf = float(box.conf)
        x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].tolist()]

        # Luas objek: pakai masker segmentasi jika ada, jika tidak pakai bounding box.
        if result.masks is not None:
            poly = result.masks.xy[i].astype(np.int32)
            area = cv2.contourArea(poly) if len(poly) >= 3 else (x2 - x1) * (y2 - y1) * 0.7
        else:
            poly = None
            area = (x2 - x1) * (y2 - y1) * 0.7
        area_ratio = area / float(w * h)

        color = COLORS[i % len(COLORS)]
        if poly is not None and len(poly) >= 3:
            overlay = annotated.copy()
            cv2.fillPoly(overlay, [poly], color)
            annotated = cv2.addWeighted(overlay, 0.35, annotated, 0.65, 0)
            cv2.polylines(annotated, [poly], True, color, 2)
        else:
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)

        key, food = find_food(label)
        if food is None:
            unmatched.append(label)
            cv2.putText(annotated, label, (x1, max(y1 - 6, 14)),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2)
            continue

        grams = estimate_grams(food, area_ratio)
        nutri = {k: round(food["per_100g"][k] * grams / 100, 1) for k in NUTRIENTS}
        for k in NUTRIENTS:
            total[k] += nutri[k]
        total_g += grams

        cv2.putText(annotated, f'{food["nama"]} ~{grams} g', (x1, max(y1 - 6, 14)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2)
        items.append({"id": key, "nama": food["nama"], "berat_g": grams,
                      "confidence": round(conf, 2), **nutri})

    return {
        "items": items,
        "total": {"berat_g": total_g, **{k: round(v, 1) for k, v in total.items()}},
        "tidak_ada_di_database": unmatched,
        "image_base64": to_base64_jpeg(annotated),
        "catatan": "Estimasi kasar (perkiraan galat bisa 20-40%). Periksa dan koreksi hasilnya.",
    }
