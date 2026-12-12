# VYTA — Dokumentasi Teknis

> Untuk pengguna lanjut. Panduan pemula ada di [README](../README.md).

Prototipe deteksi gizi makanan dari foto nampan: model **YOLOv8 deteksi** memberi kotak pada tiap makanan, luas kotak
dipakai untuk memperkirakan berat (gram), lalu berat dikalikan nilai gizi per 100 g dari `app/nutrition_data.json`.
Model bawaan (`yolov8n-seg.pt`, COCO) hanya untuk demo; model MBG dilatih dari 20 kelas di `labelstudio/classes.txt`.

> Estimasi kasar (galat 20–40%). Nilai gizi diambil dari TKPI 2017 (Kemenkes RI); beberapa item non-TKPI
> masih perkiraan dan ditandai di kolom `sumber`.

---

## Daftar isi

1. [Arsitektur](#1-arsitektur)
2. [Struktur repository](#2-struktur-repository)
3. [Instalasi dan menjalankan (command line)](#3-instalasi-dan-menjalankan-command-line)
4. [Konfigurasi](#4-konfigurasi)
5. [API](#5-api)
6. [Penilaian kecukupan makan siang MBG](#6-penilaian-kecukupan-makan-siang-mbg)
7. [Perkiraan berat](#7-perkiraan-berat)
8. [Database gizi](#8-database-gizi)
9. [Alur pelatihan model](#9-alur-pelatihan-model)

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

Frontend adalah aplikasi web statis tanpa build step (`app/static/index.html`, `app.css`, `app.js`), mengikuti desain di canvas "VYTA Mobile App". Riwayat, dashboard, dan profil disimpan di `localStorage` browser, bukan di server.

## 2. Struktur repository

```
app/
  main.py                 server FastAPI + inferensi + perhitungan gizi
  nutrition_data.json     database gizi, alias, porsi rujukan
  static/index.html       kerangka halaman
  static/app.js           layar aplikasi: beranda, scan, pengenalan, porsi, analisis, riwayat, dashboard, profil
  static/app.css          gaya (design system VYTA)
  static/logo_liberika_academy.png  logo untuk kredit pengembang (Beranda dan Profil)
labelstudio/
  README.md               panduan pelabelan
  classes.txt             daftar 20 kelas (urutan = id kelas YOLO)
  class_groups.json       pemetaan nama label Label Studio (168 nama menu) → 20 kelas
  make_label_config.py    classes.txt → label_config.xml
  label_config.xml        template Label Studio (kotak + berat_g)
  export_to_yolo.py       ekspor Label Studio (YOLO with Images / JSON) → dataset YOLO deteksi + dataset.zip
  calibrate_portions.py   kalibrasi default_portion_g / ref_area_ratio dari berat hasil timbangan
colab/train_food_detect.ipynb  training di Google Colab (GPU)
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
| `MODEL_PATH` | `models/best.pt` jika ada, selain itu `yolov8n-seg.pt` | Bobot model. `yolov8n-seg.pt` = model demo COCO (diunduh otomatis) |
| `DATASET_INBOX` | `dataset_inbox/` | Folder penyimpanan foto menu baru / makanan tak dikenal untuk dilabel |
| `AUTO_SAVE_UNKNOWN` | `0` untuk model COCO bawaan, `1` untuk model sendiri | Simpan otomatis foto yang berisi label tanpa data gizi |
| `CONF` | `0.25` | Ambang confidence deteksi |

```bash
export MODEL_PATH=models/best_v2.pt   # hanya jika ingin memakai bobot lain; PowerShell: $env:MODEL_PATH="..."
```

## 5. API

| Method | Path | Keterangan |
|---|---|---|
| `GET` | `/` | Antarmuka web |
| `GET` | `/health` | `{"status": "ok", "model": "<MODEL_PATH>"}` |
| `GET` | `/foods` | Database gizi: `id`, `nama`, `per_100g`, `default_portion_g` per makanan. Dipakai UI untuk koreksi label, tambah makanan, dan hitung ulang porsi |
| `POST` | `/dataset/new-menu` | `multipart/form-data`: `file` (foto), `names` (nama menu, dipisah koma, maks 5), `note` (opsional). Menyimpan foto ke `DATASET_INBOX` untuk dilabel. 422 bila `names` kosong |
| `POST` | `/analyze` | `multipart/form-data`, field `file` (gambar) |

Contoh:
```bash
curl -F "file=@nampan.jpg" http://localhost:8000/analyze
```

Respons `/analyze`:
```json
{
  "saved_for_dataset": false,
  "items": [
    {"id": "nasi", "nama": "Rice", "berat_g": 150, "color": "#2e7d4f", "confidence": 0.91,
     "kcal": 270.0, "carb_g": 59.7, "protein_g": 4.5, "fat_g": 0.4, "fiber_g": 0.3}
  ],
  "total": {"berat_g": 150, "kcal": 270.0, "carb_g": 59.7, "protein_g": 4.5, "fat_g": 0.4, "fiber_g": 0.3},
  "tidak_ada_di_database": [],
  "image_base64": "<JPEG beranotasi>",
  "catatan": "Estimasi kasar ..."
}
```

`tidak_ada_di_database` berisi label yang terdeteksi model tetapi tidak punya entri di `nutrition_data.json`.
Gambar yang tidak valid menghasilkan HTTP 400.

## 6. Penilaian kecukupan makan siang MBG

VYTA hanya menilai **satu porsi makan siang MBG** (satu catatan per hari sekolah). Logika ada di `app/static/app.js`.

1. **AKG harian** diambil dari tabel PMK 28/2019 menurut usia dan jenis kelamin di Profil.
2. **Koreksi berat badan**: AKG × (berat aktual ÷ berat acuan AKG), dibatasi 0,75–1,25.
3. **Target makan siang = 30–35% AKG harian**, sesuai standar porsi makan siang MBG dari BGN.
4. Status per zat gizi: `meets` (≥ 30%), `almost` (27–30%), `below` (< 27%), `above` (energi/lemak > 45%). Lemak rendah tidak dihitung sebagai masalah.
5. Status keseluruhan: *Meets* bila tidak ada `below`/`above`, *Almost* bila hanya ada `almost`, selain itu *Does not meet*.
6. Pesan dan saran disesuaikan peran (siswa, orang tua, sekolah). Peran sekolah bisa menyalin laporan teks untuk dapur MBG (SPPG).

Riwayat, dashboard, dan profil disimpan di `localStorage` browser.

## 7. Perkiraan berat

```
area_ratio = luas_masker / luas_gambar        (tanpa masker: luas_kotak × 0.7)
faktor     = clamp(area_ratio / ref_area_ratio, 0.3, 2.5)
gram       = default_portion_g × faktor
```

`ref_area_ratio` awal = median luas kotak label (× 0.7) per kelas dari dataset, sehingga makanan berukuran
median diperkirakan seberat `default_portion_g` (perkiraan porsi MBG). Keduanya bisa dikalibrasi dari berat hasil timbangan dengan
`labelstudio/calibrate_portions.py` (median per kelas, minimal 5 contoh). Hanya valid bila jarak/tinggi kamera
konsisten; metode berbasis depth atau objek referensi direncanakan untuk fase berikutnya.

## 8. Database gizi

`app/nutrition_data.json`:
```json
{
  "foods": {
    "nasi": {
      "nama": "Rice",
      "per_100g": {"kcal": 180, "carb_g": 39.8, "protein_g": 3.0, "fat_g": 0.3, "fiber_g": 0.2},
      "default_portion_g": 150,
      "ref_area_ratio": 0.0944,
      "sumber": "TKPI 2017 AP001 (Nasi)"
    }
  },
  "aliases": {"nasi_putih": "nasi", "banana": "pisang"}
}
```

`per_100g` diambil dari TKPI 2017 per 100 g bagian yang dapat dimakan (BDD), dalam bentuk **sudah dimasak**
sesuai cara penyajian MBG (mis. nasi, tempe goreng, cap cai). Setiap kelas mewakili beberapa menu
(`class_groups.json`), jadi nilainya diambil dari menu yang paling umum di kelas itu. Kolom `sumber` mencatat kode TKPI agar nilainya
bisa ditelusuri. Saat menambah menu baru, cari nama masakan di TKPI dan isi `sumber` dengan kodenya; jika tidak ada,
tulis asal datanya dan tandai sebagai perkiraan.

Nama kelas model dinormalisasi (huruf kecil, spasi → `_`), lalu dipetakan lewat `aliases` sebelum dicari di
`foods`. `aliases` juga memetakan kelas lama (`nasi_putih`, `tempe_goreng`, ...) dan label COCO model demo
(`banana`, `orange`, `broccoli`, ...) ke kelas MBG. Cek kecocokan dengan `python check_classes.py models/best.pt`.

## 9. Alur pelatihan model

1. **Label** di Label Studio (kotak + `berat_g` opsional) — [labelstudio/README.md](../labelstudio/README.md)
2. **Ekspor** "YOLO with Images" → `python labelstudio/export_to_yolo.py <zip>`
   (atau JSON → `python labelstudio/export_to_yolo.py export.json --images-dir <folder foto>`).
   Label dipetakan ke 20 kelas lewat `class_groups.json`. Split train/valid/test dibuat **per sesi** (awalan
   `S01_...` atau menit pengambilan `IMG_YYYYMMDD_HHMMSS`); foto yang isinya sama dimasukkan ke split yang sama.
3. **Latih** di Colab: `colab/train_food_detect.ipynb` (unggah `dataset.zip` ke `MyDrive/food_project/`)
4. **Pasang** `best.pt` ke `models/`, cek: `python check_classes.py models/best.pt`
5. **Kalibrasi porsi** (opsional): `python labelstudio/calibrate_portions.py --apply`
