"""Food Nutrition Detection System - prototype.

Jalankan dari folder proyek:
    uvicorn app.main:app --host 0.0.0.0 --port 8000
"""
import base64
import io
import json
import os
import re
import uuid
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps
from ultralytics import YOLO

BASE_DIR = Path(__file__).parent
# Model hasil training (models/best.pt) dipakai otomatis jika ada; jika belum ada, model demo COCO.
# Bisa ditimpa dengan environment variable MODEL_PATH.
_TRAINED = BASE_DIR.parent / "models" / "best.pt"
MODEL_PATH = os.getenv("MODEL_PATH") or (str(_TRAINED) if _TRAINED.exists() else "yolov8n-seg.pt")
CONF = float(os.getenv("CONF", "0.25"))
MAX_SIDE = 1280
MAX_UPLOAD_BYTES = 15 * 1024 * 1024
# Foto menu baru / makanan yang belum dikenal disimpan di sini untuk dilabel di Label Studio.
DATASET_INBOX = Path(os.getenv("DATASET_INBOX", BASE_DIR.parent / "dataset_inbox"))
# Simpan otomatis foto yang berisi label tanpa data gizi. Mati untuk model bawaan COCO,
# karena label "tak dikenal"-nya kebanyakan benda non-makanan (orang, sendok, meja).
AUTO_SAVE_UNKNOWN = os.getenv("AUTO_SAVE_UNKNOWN", "0" if MODEL_PATH == "yolov8n-seg.pt" else "1") == "1"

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


def save_to_inbox(data: bytes, meta: dict) -> str:
    """Simpan foto asli + metadata ke DATASET_INBOX/<tanggal>/<id>.<ext> untuk ditambahkan ke dataset."""
    fmt = (Image.open(io.BytesIO(data)).format or "JPEG").lower()
    ext = {"jpeg": "jpg", "png": "png", "webp": "webp"}.get(fmt, "jpg")
    now = datetime.now()
    folder = DATASET_INBOX / now.strftime("%Y-%m-%d")
    folder.mkdir(parents=True, exist_ok=True)
    sample_id = uuid.uuid4().hex[:12]
    (folder / f"{sample_id}.{ext}").write_bytes(data)
    meta = {"id": sample_id, "saved_at": now.isoformat(timespec="seconds"), "model": MODEL_PATH, **meta}
    (folder / f"{sample_id}.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return sample_id


def clean_names(raw: str) -> list:
    """Nama menu dari pengguna: maks 5 nama, masing-masing maks 60 karakter, tanpa karakter kontrol."""
    names = [re.sub(r"[\x00-\x1f\x7f]", "", n).strip()[:60] for n in raw.split(",")]
    return [n for n in names if n][:5]


async def read_upload(file: UploadFile) -> bytes:
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "The photo is too large (max 15 MB).")
    return data


COLORS = [(46, 125, 79), (214, 120, 40), (60, 110, 190), (180, 60, 90),
          (120, 90, 170), (30, 150, 160), (150, 130, 30), (90, 90, 90)]


@app.get("/")
def index():
    return FileResponse(BASE_DIR / "static" / "index.html")


@app.get("/health")
def health():
    return {"status": "ok", "model": MODEL_PATH}


@app.get("/foods")
def foods():
    """Database gizi untuk antarmuka: koreksi label, tambah makanan manual, hitung ulang porsi."""
    return {"foods": [
        {"id": key, "nama": f["nama"], "per_100g": f["per_100g"],
         "default_portion_g": f["default_portion_g"]}
        for key, f in FOODS.items()
    ]}


@app.post("/dataset/new-menu")
async def report_new_menu(file: UploadFile = File(...), names: str = Form(""), note: str = Form("")):
    """Pengguna melaporkan menu yang belum dikenali model. Foto disimpan untuk dilabel dan dilatih ulang."""
    data = await read_upload(file)
    try:
        load_image(data)
    except Exception:
        raise HTTPException(400, "The file is not a valid image.")
    menu = clean_names(names)
    if not menu:
        raise HTTPException(422, "Please enter the name of the new menu item.")
    sample_id = save_to_inbox(data, {"reason": "new_menu", "names": menu,
                                     "note": re.sub(r"[\x00-\x1f\x7f]", " ", note).strip()[:300]})
    return {"saved": True, "id": sample_id}


@app.post("/analyze")
async def analyze(file: UploadFile = File(...)):
    data = await read_upload(file)
    try:
        rgb = load_image(data)
    except Exception:
        raise HTTPException(400, "The file is not a valid image.")

    h, w = rgb.shape[:2]
    # Ultralytics membaca array numpy sebagai BGR (seperti cv2.imread); kirim RGB apa adanya = warna tertukar.
    result = model.predict(np.ascontiguousarray(rgb[:, :, ::-1]), conf=CONF, verbose=False)[0]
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
                      "color": "#%02x%02x%02x" % color,
                      "confidence": round(conf, 2), **nutri})

    # Makanan terdeteksi tetapi belum ada di database gizi: simpan fotonya untuk dataset.
    saved_id = None
    if unmatched and AUTO_SAVE_UNKNOWN:
        saved_id = save_to_inbox(data, {"reason": "unknown_label", "labels": unmatched})

    return {
        "saved_for_dataset": saved_id is not None,
        "items": items,
        "total": {"berat_g": total_g, **{k: round(v, 1) for k, v in total.items()}},
        "tidak_ada_di_database": unmatched,
        "image_base64": to_base64_jpeg(annotated),
        "catatan": "Rough estimate (error may be 20-40%). Please review and correct the results.",
    }
