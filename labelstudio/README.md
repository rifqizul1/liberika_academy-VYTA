# Pelabelan dan Pelatihan Model dengan Label Studio

Alur: **foto nampan → Label Studio (kotak) → ekspor "YOLO with Images" (.zip) → export_to_yolo.py → dataset.zip →
Google Colab → best.pt → models/best.pt**

Model yang dilatih adalah **YOLOv8 deteksi (kotak)**. Berat makanan diperkirakan dari luas kotak.

## 1. Pasang Label Studio (di virtual environment terpisah)
```
python -m venv .venv-ls
.venv-ls\Scripts\activate            # macOS/Linux: source .venv-ls/bin/activate
pip install -r requirements-labeling.txt
label-studio start                   # buka http://localhost:8080
```
Buat akun lokal saat pertama dibuka. Pakai venv terpisah agar tidak bentrok dengan paket proyek utama.

## 2. Siapkan foto
- Beri nama unik. Foto dari nampan yang sama (difoto beberapa kali) harus masuk ke split yang sama, supaya
  skor evaluasi jujur. `export_to_yolo.py` mengenali ini dari:
  - awalan sesi: `S01_001.jpg`, `S01_002.jpg`, `S02_001.jpg`, ... (cara paling pasti);
  - nama asli kamera `IMG_20261110_122135.jpg` (foto pada menit yang sama dianggap satu sesi);
  - foto yang isinya sama walau namanya berbeda (dideteksi otomatis).
  Jam pada nama `WhatsApp_Image_...` adalah jam kirim, jadi foto WhatsApp dibagi per foto.
- Foto dari atas, nampan memenuhi sebagian besar bingkai, jarak kamera kurang lebih konsisten,
  cahaya merata. Variasikan sesi (lokasi, jam, jenis piring).

## 3. Buat project
1. Edit `labelstudio/classes.txt` bila perlu (urutan = id kelas; jangan diubah setelah mulai melabel).
2. `python labelstudio/make_label_config.py`
3. Di Label Studio: *Create Project* → tab *Data Import*: seret semua foto → tab *Labeling Setup* →
   *Custom template* → *Code*: tempel isi `labelstudio/label_config.xml` → *Save*.

## 4. Cara melabel
- Pilih kelas (tombol angka 1-9 = hotkey), lalu tarik kotak dari sudut ke sudut makanan.
- **Pakai nama kelas dari `classes.txt`** (nasi, ayam_goreng, tahu, ...). Jangan mengetik nama menu baru
  seperti "ayam karage" atau "sayur mix (buncis, wortel)": menu rinci cukup dicatat di kolom komentar.
- Beri kotak pada **setiap** makanan di nampan. Makanan yang tidak diberi label dianggap "bukan makanan"
  oleh model, jadi item yang terlewat merusak training.
- Kotak rapat ke tepi makanan, bukan ke sekat nampan. Satu sekat berisi dua makanan berbeda = dua kotak.
- Makanan yang sebagian tertutup: beri kotak pada bagian yang terlihat.
- Tekan *Submit* untuk tiap gambar. Hanya gambar yang sudah di-submit yang ikut diekspor.

## 5. Ekspor dari Label Studio dengan format "YOLO with Images"
1. Buka project → *Data Manager* → tombol **Export**.
2. Pilih format **YOLO with Images** → **Export**. Browser mengunduh file zip, misalnya
   `project-2-at-2026-12-12-10-00-abcd1234.zip` (berisi `images/`, `labels/`, `classes.txt`).
3. Jangan diekstrak; langsung ubah menjadi dataset siap latih (jalankan dari folder proyek, venv proyek utama):
   ```
   python labelstudio/export_to_yolo.py C:\Users\<nama>\Downloads\project-2-at-....zip
   ```
   macOS/Linux: `python labelstudio/export_to_yolo.py ~/Downloads/project-2-at-....zip`

Yang dilakukan skrip:
- Nama label dari Label Studio dipetakan ke kelas di `classes.txt` lewat `class_groups.json`
  (mis. "ayam karage" → `ayam_tepung`), jadi data di Label Studio tidak perlu diubah.
- Foto yang diunggah dua kali dipakai sekali (versi dengan label terbanyak).
- Data dibagi per sesi menjadi train/valid/test = 70/20/10 (ubah dengan `--ratios 0.8 0.1 0.1` bila perlu).

Hasil: folder `dataset/` dan **`dataset.zip`** (train/valid/test, `data.yaml`).
Baca ringkasan di terminal: jumlah objek per kelas dan **label yang belum terpetakan** (dilewati, tidak ikut
dilatih). Jika ada, tambahkan label itu ke `class_groups.json` lalu jalankan ulang perintah di atas.

## 6. Latih model di Google Colab
1. Unggah `dataset.zip` ke Google Drive di folder `MyDrive/food_project/`.
2. Buka `colab/train_food_detect.ipynb` di Google Colab (*File → Upload notebook*).
3. Menu *Runtime → Change runtime type → **T4 GPU*** → *Save*.
4. Jalankan sel secara berurutan (*Runtime → Run all*), izinkan akses Google Drive saat diminta:
   - instal `ultralytics`, salin dan ekstrak `dataset.zip`, tulis ulang `data.yaml`;
   - periksa dataset: jumlah gambar/label per split, `label_bukan_kotak` dan `id_kelas_salah` harus 0;
   - training `yolov8n.pt` (`epochs=100`, `patience=20`). Hasil tersimpan di
     `MyDrive/food_project/runs/food_det_v1/` sehingga aman bila sesi terputus.
     Jika muncul *CUDA out of memory*, ubah `batch=16` menjadi `batch=8`;
   - evaluasi pada data test: lihat `mAP50` (makin mendekati 1 makin baik), grafik hasil, dan confusion matrix;
   - contoh prediksi pada beberapa foto test.
5. Sel terakhir mengunduh **`best.pt`**.

Jika sesi Colab terputus: jalankan lagi sel instal sampai tulis `data.yaml`, lalu aktifkan sel
`model = YOLO(.../last.pt)` + `model.train(resume=True)` untuk melanjutkan.

## 7. Pasang model ke aplikasi
1. Simpan file yang diunduh sebagai `models/best.pt` di folder proyek (timpa yang lama).
2. Cek nama kelas model cocok dengan `app/nutrition_data.json`:
   ```
   python check_classes.py models/best.pt
   ```
3. Jalankan ulang aplikasi. `app/main.py` otomatis memakai `models/best.pt` bila file itu ada.

## Kelas dan `class_groups.json`
Pelabelan awal memakai 168 nama menu bebas, banyak yang hanya muncul 1-5 kali sehingga tidak bisa dipelajari
model. Nama-nama itu digabung menjadi 20 kelas yang mirip bentuk dan gizinya (`classes.txt`), dengan pemetaan di
`class_groups.json`. Jika ringkasan ekspor menampilkan label yang belum terpetakan, tambahkan label itu ke
kelompok yang sesuai di `class_groups.json`.

## Foto menu baru dari aplikasi
Saat pengguna melaporkan menu yang belum dikenal (tombol *Report a new menu*), aplikasi menyimpan fotonya di
`dataset_inbox/<tanggal>/<id>.jpg` beserta `<id>.json` (nama menu yang diketik pengguna). Untuk menambahkannya ke dataset:
1. Ganti nama foto dengan awalan sesi, misalnya `S07_001.jpg`.
2. Jika menu itu cocok dengan kelas yang ada (mis. menu ayam baru → `ayam_masak`), cukup beri label dengan kelas
   itu. Jika benar-benar baru dan sering muncul, tambahkan kelas baru (lihat bagian berikut).
3. Impor foto ke project Label Studio yang sama, beri label, lalu ulangi langkah 5-7 (ekspor, latih, pasang).

## Menambah kelas baru
Tambahkan di BAWAH `classes.txt`, tambahkan entri gizinya di `app/nutrition_data.json` (nilai TKPI, kode di
kolom `sumber`), jalankan `make_label_config.py`, lalu tempel ulang XML di Label Studio (anotasi lama tetap aman).
Buat kelas baru hanya jika menunya cukup sering muncul (idealnya 20+ foto); jika jarang, gabungkan ke kelas yang ada.

## Opsional: kalibrasi estimasi porsi dari berat timbangan
Ekspor "YOLO with Images" **tidak membawa** kolom `berat_g`, sehingga kalibrasi porsi butuh ekspor terpisah:
1. Saat melabel, timbang tiap makanan sebelum difoto, pilih kotaknya, isi `berat_g` (gram) di panel kanan.
2. Ekspor format **JSON** (bukan JSON-MIN), lalu buat dataset dari JSON + folder foto asli:
   ```
   python labelstudio/export_to_yolo.py export.json --images-dir C:\foto_nampan
   python labelstudio/calibrate_portions.py            # lihat usulan
   python labelstudio/calibrate_portions.py --apply    # tulis ke app/nutrition_data.json (ada cadangan .bak)
   ```
Mengisi `default_portion_g` dan `ref_area_ratio` per kelas (minimal 5 contoh berbobot per kelas).
Hanya valid bila jarak/tinggi kamera saat memotret kurang lebih konsisten.

## Opsional: pelabelan lebih cepat dengan model sendiri
Setelah model pertama jadi, Label Studio bisa menampilkan tebakan kotak dari `best.pt` (ML backend
`label-studio-ml-backend` dari HumanSignal), sehingga pelabel tinggal memperbaiki. Pengaturannya lebih rumit;
ikuti dokumentasi resminya setelah alur manual berjalan.
