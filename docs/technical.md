# VYTA — Dokumentasi Teknis

> Untuk pengguna lanjut. Panduan pemula ada di [README](../README.md).

Prototipe deteksi gizi makanan dari foto nampan: model **YOLOv8-seg** menyegmentasi tiap makanan, luas masker
dipakai untuk memperkirakan berat (gram), lalu berat dikalikan nilai gizi per 100 g dari `app/nutrition_data.json`.

> Estimasi kasar (galat 20–40%). Nilai gizi di JSON adalah contoh; ganti dengan data TKPI/USDA yang
> diverifikasi ahli gizi.

---

## Daftar isi

1. [Arsitektur](#1-arsitektur)
2. [Struktur repository](#2-struktur-repository)
3. [Instalasi dan menjalankan (command line)](#3-instalasi-dan-menjalankan-command-line)
4. [Konfigurasi](#4-konfigurasi)
5. [API](#5-api)
6. [Perkiraan berat](#6-perkiraan-berat)
7. [Database gizi](#7-database-gizi)
8. [Alur pelatihan model](#8-alur-pelatihan-model)

---

## 1. Arsitektur

```
HP/browser ──POST /analyze (foto)──► FastAPI (app/main.py)
                                       ├─ resize ≤1280 px, koreksi orientasi EXIF
                                       ├─ YOLO.predict  → kotak + masker per objek
                                       ├─ luas masker / luas gambar → estimate_grams()
                                       ├─ gram × per_100g (nutrition_data.json)
                                       └─ gambar beranotasi (base64 JPEG)
           ◄──JSON (items, total, image_base64)──
```

Frontend adalah satu file statis (`app/static/index.html`) tanpa build step.

## 2. Struktur repository

```
app/
  main.py                 server FastAPI + inferensi + perhitungan gizi
  nutrition_data.json     database gizi, alias, porsi rujukan
  static/index.html       antarmuka web (mobile-friendly, bisa membuka kamera)
labelstudio/
  README.md               panduan pelabelan
  classes.txt             daftar kelas (urutan = id kelas YOLO)
  make_label_config.py    classes.txt → label_config.xml
  label_config.xml        template Label Studio (polygon + berat_g)
  export_to_yolo.py       ekspor JSON Label Studio → dataset YOLO-seg + dataset.zip
  calibrate_portions.py   kalibrasi default_portion_g / ref_area_ratio dari berat hasil timbangan
colab/train_food_seg.ipynb  training di Google Colab (GPU)
check_classes.py          cek kelas model vs nutrition_data.json
models/                   letakkan best.pt di sini (diabaikan git)
requirements.txt          dependensi aplikasi
requirements-labeling.txt dependensi Label Studio (venv terpisah)
```

## 3. Instalasi dan menjalankan (command line)

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Laptop: http://localhost:8000 | HP (WiFi sama): http://IP-LAPTOP:8000

Python 3.11/3.12 direkomendasikan (kompatibilitas wheel PyTorch).

## 4. Konfigurasi

| Variabel | Bawaan | Fungsi |
|---|---|---|
| `MODEL_PATH` | `yolov8n-seg.pt` | Bobot model. Bawaan = model COCO (diunduh otomatis); pakai `models/best.pt` untuk model hasil training |
| `CONF` | `0.25` | Ambang confidence deteksi |

```bash
export MODEL_PATH=models/best.pt   # PowerShell: $env:MODEL_PATH="models/best.pt"
```

## 5. API

| Method | Path | Keterangan |
|---|---|---|
| `GET` | `/` | Antarmuka web |
| `GET` | `/health` | `{"status": "ok", "model": "<MODEL_PATH>"}` |
| `POST` | `/analyze` | `multipart/form-data`, field `file` (gambar) |

Contoh:
```bash
curl -F "file=@nampan.jpg" http://localhost:8000/analyze
```

Respons `/analyze`:
```json
{
  "items": [
    {"id": "nasi_putih", "nama": "Nasi putih", "berat_g": 175, "confidence": 0.91,
     "kcal": 227.5, "carb_g": 49.4, "protein_g": 4.7, "fat_g": 0.5, "fiber_g": 0.7}
  ],
  "total": {"berat_g": 175, "kcal": 227.5, "carb_g": 49.4, "protein_g": 4.7, "fat_g": 0.5, "fiber_g": 0.7},
  "tidak_ada_di_database": [],
  "image_base64": "<JPEG beranotasi>",
  "catatan": "Estimasi kasar ..."
}
```

`tidak_ada_di_database` berisi label yang terdeteksi model tetapi tidak punya entri di `nutrition_data.json`.
Gambar yang tidak valid menghasilkan HTTP 400.

## 6. Perkiraan berat

```
area_ratio = luas_masker / luas_gambar        (tanpa masker: luas_kotak × 0.7)
faktor     = clamp(area_ratio / ref_area_ratio, 0.3, 2.5)
gram       = default_portion_g × faktor
```

`default_portion_g` dan `ref_area_ratio` per kelas bisa dikalibrasi dari berat hasil timbangan dengan
`labelstudio/calibrate_portions.py` (median per kelas, minimal 5 contoh). Hanya valid bila jarak/tinggi kamera
konsisten; metode berbasis depth atau objek referensi direncanakan untuk fase berikutnya.

## 7. Database gizi

`app/nutrition_data.json`:
```json
{
  "foods": {
    "nasi_putih": {
      "nama": "Nasi putih",
      "per_100g": {"kcal": 130, "carb_g": 28.2, "protein_g": 2.7, "fat_g": 0.3, "fiber_g": 0.4},
      "default_portion_g": 180,
      "ref_area_ratio": 0.1
    }
  },
  "aliases": {"rice": "nasi_putih"}
}
```

Nama kelas model dinormalisasi (huruf kecil, spasi → `_`), lalu dipetakan lewat `aliases` sebelum dicari di
`foods`. Cek kecocokan dengan `python check_classes.py models/best.pt`.

## 8. Alur pelatihan model

1. **Label** di Label Studio (polygon + `berat_g` opsional) — [labelstudio/README.md](../labelstudio/README.md)
2. **Ekspor** JSON (bukan JSON-MIN) → `python labelstudio/export_to_yolo.py export.json --images-dir <folder foto>`
   Split train/valid/test dibuat **per sesi** (awalan nama file `S01_...`) untuk mencegah kebocoran data.
3. **Latih** di Colab: `colab/train_food_seg.ipynb` (unggah `dataset.zip` ke `MyDrive/food_project/`)
4. **Pasang** `best.pt` ke `models/`, cek: `python check_classes.py models/best.pt`
5. **Kalibrasi porsi** (opsional): `python labelstudio/calibrate_portions.py --apply`
