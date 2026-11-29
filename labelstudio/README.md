# Pelabelan dengan Label Studio

Alur: **foto nampan → Label Studio (polygon + berat) → export_to_yolo.py → dataset.zip → Colab → best.pt**

## 1. Pasang Label Studio (di virtual environment terpisah)
```
python -m venv .venv-ls
.venv-ls\Scripts\activate            # macOS/Linux: source .venv-ls/bin/activate
pip install -r requirements-labeling.txt
label-studio start                   # buka http://localhost:8080
```
Buat akun lokal saat pertama dibuka. Pakai venv terpisah agar tidak bentrok dengan paket proyek utama.

## 2. Siapkan foto
- Beri nama unik dengan awalan sesi: `S01_001.jpg`, `S01_002.jpg`, `S02_001.jpg`, ...
  (satu sesi = satu hari/lokasi/set nampan). Foto satu sesi akan masuk ke split yang sama.
- Foto dari atas, nampan memenuhi sebagian besar bingkai, jarak kamera kurang lebih konsisten,
  cahaya merata. Variasikan sesi (lokasi, jam, jenis piring).
- Simpan foto ASLI di satu folder (mis. `C:\foto_nampan`). Folder ini dibutuhkan saat ekspor.

## 3. Buat project
1. Edit `labelstudio/classes.txt` bila perlu (urutan = id kelas; jangan diubah setelah mulai melabel).
2. `python labelstudio/make_label_config.py`
3. Di Label Studio: *Create Project* → tab *Data Import*: seret semua foto → tab *Labeling Setup* →
   *Custom template* → *Code*: tempel isi `labelstudio/label_config.xml` → *Save*.

## 4. Cara melabel
- Pilih kelas (tombol angka 1-9 = hotkey), lalu klik titik-titik di tepi makanan, tutup polygon dengan
  klik titik pertama atau Enter. Zoom (scroll) supaya tepi akurat.
- Beri polygon pada **setiap** makanan di nampan. Makanan yang tidak diberi label dianggap "bukan makanan"
  oleh model, jadi item yang terlewat merusak training.
- Polygon hanya pada makanannya, bukan piring/nampan, dan rapat ke tepi.
- Makanan yang sebagian tertutup: beri polygon pada bagian yang terlihat.
- Opsional tapi sangat berguna: timbang tiap makanan sebelum difoto, lalu pilih polygon dan isi kolom
  `berat_g` (gram) di panel kanan. Data ini dipakai untuk kalibrasi estimasi porsi (langkah 6).
- Tekan *Submit* untuk tiap gambar. Hanya gambar yang sudah di-submit yang ikut diekspor.

## 5. Ekspor ke dataset YOLO
Di Data Manager: *Export* → format **JSON** (bukan JSON-MIN) → simpan sebagai `export.json`.
```
python labelstudio/export_to_yolo.py export.json --images-dir C:\foto_nampan
```
Hasil: folder `dataset/` dan `dataset.zip` (train/valid/test per sesi, `data.yaml`, `portion_data.csv`).
Baca ringkasan di terminal: jumlah objek per kelas, peringatan label tak dikenal, split kosong, dsb.
Unggah `dataset.zip` ke `MyDrive/food_project/` lalu jalankan `train_food_seg.ipynb` di Colab.

## 6. Kalibrasi estimasi porsi dari berat hasil timbangan
```
python labelstudio/calibrate_portions.py            # lihat usulan
python labelstudio/calibrate_portions.py --apply    # tulis ke app/nutrition_data.json (ada cadangan .bak)
```
Mengisi `default_portion_g` dan `ref_area_ratio` per kelas (minimal 5 contoh berbobot per kelas).
Hanya valid bila jarak/tinggi kamera saat memotret kurang lebih konsisten.

## Foto menu baru dari aplikasi
Saat pengguna melaporkan menu yang belum dikenal (tombol *Report a new menu*), aplikasi menyimpan fotonya di
`dataset_inbox/<tanggal>/<id>.jpg` beserta `<id>.json` (nama menu yang diketik pengguna). Untuk menambahkannya ke dataset:
1. Ganti nama foto dengan awalan sesi, misalnya `S07_001.jpg`, lalu salin ke folder foto asli.
2. Tambahkan nama menu baru ke `classes.txt` dan data gizinya ke `app/nutrition_data.json` (lihat bagian berikut).
3. Impor foto ke Label Studio, beri label, lalu ulangi langkah 5 (ekspor) dan latih ulang model.

## Menambah kelas baru
Tambahkan di BAWAH `classes.txt`, tambahkan entri gizinya di `app/nutrition_data.json`, jalankan
`make_label_config.py`, lalu tempel ulang XML di Label Studio (anotasi lama tetap aman).

## Opsional: pelabelan dibantu SAM
Label Studio punya ML backend untuk Segment Anything (repo `label-studio-ml-backend` dari HumanSignal) yang
membuat polygon dari satu klik. Pengaturannya lebih rumit dan idealnya butuh GPU. Ikuti dokumentasi
resminya setelah alur manual berjalan.
