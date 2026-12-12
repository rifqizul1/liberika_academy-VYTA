# VYTA 🍱📸

**Aplikasi yang memeriksa apakah makan siang MBG (Makan Bergizi Gratis) di sekolah sudah memenuhi kebutuhan gizi, hanya dari satu foto nampan.**

Panduan ini dibuat untuk pemula yang memakai **Windows**. Ikuti langkahnya **berurutan dari atas ke bawah**, jangan
dilompati. Kalau bingung dengan suatu istilah, lihat [Kamus Istilah](#-kamus-istilah) di bagian bawah.

---

## 📑 Daftar isi

1. [Apa itu VYTA?](#-apa-itu-vyta)
2. [Yang perlu disiapkan](#-yang-perlu-disiapkan)
3. [Langkah 1 — Instal Python](#langkah-1--instal-python)
4. [Langkah 2 — Instal Git dan VS Code](#langkah-2--instal-git-dan-vs-code)
5. [Langkah 3 — Ambil (clone) project ini](#langkah-3--ambil-clone-project-ini)
6. [Langkah 4 — Instal bahan-bahan project](#langkah-4--instal-bahan-bahan-project)
7. [Langkah 5 — Jalankan dan coba aplikasinya](#langkah-5--jalankan-dan-coba-aplikasinya)
8. [Langkah 6 — Buka dari HP](#langkah-6--buka-dari-hp)
9. [Langkah 7 — Ajari AI mengenali makanan sendiri](#langkah-7--ajari-ai-mengenali-makanan-sendiri)
10. [Kalau ada masalah](#-kalau-ada-masalah)
11. [Kamus istilah](#-kamus-istilah)
12. [Untuk pengguna lanjut](#-untuk-pengguna-lanjut)

---

## 🧠 Apa itu VYTA?

Program **MBG (Makan Bergizi Gratis)** membagikan makan siang di sekolah. Menurut BGN, satu porsi makan siang MBG
dirancang memenuhi sekitar **30–35% Angka Kecukupan Gizi (AKG)** harian anak. Tapi siswa, orang tua, dan sekolah
sulit mengecek apakah porsi yang benar-benar diterima sudah sesuai.

VYTA membantu dengan **satu foto nampan MBG yang diambil horizontal dari atas**. Aplikasi akan:

1. **Mengenali** makanan di nampan (misalnya nasi putih, ayam goreng, tempe, sayur).
2. **Memperkirakan berat** setiap makanan (gram) dari luasnya di foto.
3. **Menghitung gizinya**: energi, protein, karbohidrat, lemak, dan serat.
4. **Membandingkan** dengan target makan siang (30–35% AKG) sesuai usia, jenis kelamin, dan berat badan anak.
5. **Memberi informasi** sesuai peran: siswa (bahasa sederhana), orang tua (gizi yang didapat anak dari MBG),
   dan sekolah (saran untuk dapur MBG/SPPG, bisa disalin sebagai laporan).
6. **Menyimpan foto menu baru** yang belum dikenali AI ke server, untuk ditambahkan ke dataset pelatihan.

Cara kerjanya:

```
 📷 Foto nampan  →  🤖 AI mengenali makanan  →  📏 Perkiraan berat  →  📊 Gizi vs target
                     (model YOLO)                (dari luas di foto)    (30–35% AKG)
```

Project ini terdiri dari **dua bagian**:

| Bagian | Isinya | Tugasnya |
|---|---|---|
| **Aplikasi** (`app/`) | Server Python + halaman web | Menerima foto, menjalankan AI, menampilkan hasil gizi |
| **Pelatihan AI** (`labelstudio/`, `colab/`) | Alat pelabelan + notebook Google Colab | Mengajari AI mengenali makanan Indonesia |

> ℹ️ Tanpa pelatihan, aplikasi memakai **AI bawaan** yang hanya mengenal beberapa makanan umum
> (pisang, apel, jeruk, brokoli, wortel, pizza, donat, sandwich). Supaya bisa mengenali **nasi, ayam goreng,
> tempe**, dan lainnya, AI perlu dilatih dulu dengan foto-foto sendiri ([Langkah 7](#langkah-7--ajari-ai-mengenali-makanan-sendiri)).

> ⚠️ **Penting:** Hasilnya hanya **perkiraan kasar** (meleset 20–40% itu hal biasa). Nilai gizi di project ini
> masih **contoh** dan belum diperiksa ahli gizi. Jangan dipakai untuk keputusan medis atau diet tanpa
> pendampingan tenaga kesehatan.

---

## 🧰 Yang perlu disiapkan

**Barang:**
- [ ] Laptop/komputer Windows (RAM minimal 8 GB disarankan)
- [ ] Koneksi internet (untuk mengunduh program, sekitar 2–3 GB)
- [ ] HP dengan kamera (opsional, untuk memotret langsung dari HP)

**Program (software), semuanya gratis:**
- [ ] Python **3.11** atau **3.12**
- [ ] Git
- [ ] Visual Studio Code (VS Code)

**Akun (hanya untuk melatih AI di [Langkah 7](#langkah-7--ajari-ai-mengenali-makanan-sendiri)):**
- [ ] Akun Google (untuk Google Drive dan Google Colab)
- [ ] Akun GitHub (opsional, hanya perlu kalau mau menyimpan perubahan ke GitHub)

---

## Langkah 1 — Instal Python

Python adalah bahasa pemrograman yang dipakai untuk menjalankan aplikasi ini.

1. Buka https://www.python.org/downloads/windows/ lalu unduh **Python 3.12** (pilih *Windows installer (64-bit)*).
2. Jalankan file yang terunduh.
3. ⚠️ **Sebelum klik apa pun**, centang kotak **"Add python.exe to PATH"** di bagian bawah jendela.
   Kalau lupa, perintah `python` tidak akan dikenali.
4. Klik **Install Now**, tunggu sampai selesai, lalu klik **Close**.

✅ **Cek berhasil:** klik tombol Start, ketik **cmd**, buka **Command Prompt**, lalu ketik
`python --version`, tekan Enter. Kalau muncul tulisan seperti `Python 3.12.x`, berarti berhasil.

> 💡 Hindari Python versi terbaru yang baru saja rilis. Beberapa bahan AI (seperti PyTorch) sering belum
> mendukungnya, sehingga instalasi di Langkah 4 bisa gagal.

---

## Langkah 2 — Instal Git dan VS Code

**A. Instal Git**

Git adalah program untuk mengambil dan menyimpan project dari GitHub.

1. Buka https://git-scm.com/download/win — unduhan akan mulai otomatis.
2. Jalankan file yang terunduh, klik **Next** terus sampai selesai (pengaturan bawaan sudah benar), lalu klik **Finish**.

✅ **Cek berhasil:** di Command Prompt, ketik `git --version`. Kalau muncul `git version 2.xx`, berarti berhasil.

**B. Instal VS Code**
1. Buka https://code.visualstudio.com/ dan klik tombol **Download**.
2. Jalankan file yang terunduh, klik **Next** sampai selesai.
   Centang **"Add to PATH"** jika ada pilihannya.
3. Buka VS Code, klik ikon **Extensions** di sebelah kiri (ikon 4 kotak) atau tekan `Ctrl + Shift + X`,
   ketik **Python**, lalu klik **Install** pada ekstensi buatan **Microsoft**.

---

## Langkah 3 — Ambil (clone) project ini

"Clone" artinya menyalin project dari GitHub ke komputermu.

> 💡 Simpan project di folder dengan nama sederhana, misalnya `C:\Proyek\`.
> Hindari nama folder yang mengandung spasi atau simbol aneh.

**Cara A — Clone lewat VS Code (disarankan)**
1. Di halaman GitHub project ini, klik tombol hijau **`<> Code`**, lalu klik ikon 📋
   untuk menyalin link (alamatnya berakhiran `.git`).
2. Di VS Code, tekan `Ctrl + Shift + P`, ketik **Git: Clone**, tekan Enter.
3. Tempel link tadi (`Ctrl + V`), tekan Enter.
4. Pilih folder tempat menyimpan (misalnya `C:\Proyek\`).
5. Saat ditanya *"Would you like to open the cloned repository?"*, klik **Open**.
6. Jika muncul *"Do you trust the authors?"*, klik **Yes, I trust the authors**.

**Cara B — Download ZIP (kalau Git bermasalah)**
1. Di halaman GitHub, klik tombol hijau **`<> Code`** → **Download ZIP**.
2. Klik kanan file ZIP → **Extract All** → **Extract**.
3. Di VS Code: **File → Open Folder** → pilih folder hasil ekstrak.
   Pastikan yang kamu buka adalah folder yang **langsung berisi file `requirements.txt`**
   (kadang ada folder di dalam folder).

✅ **Cek berhasil:** di panel kiri VS Code terlihat folder `app`, `labelstudio`, `colab`, `models`, dan file
`requirements.txt`.

---

## Langkah 4 — Instal bahan-bahan project

Aplikasi ini butuh beberapa "bahan" (library) Python, misalnya untuk AI dan server web. Kita pasang semuanya
di dalam **virtual environment**, yaitu "kotak" khusus supaya bahan project ini tidak tercampur dengan project lain.

1. Di VS Code, buka terminal: menu **Terminal → New Terminal** (atau tekan ``Ctrl + ` ``).
   Terminal akan muncul di bagian bawah.
2. Buat virtual environment (cukup sekali saja):
   ```
   python -m venv .venv
   ```
3. Aktifkan virtual environment:
   ```
   .venv\Scripts\activate
   ```
   ✅ Berhasil jika di awal baris terminal muncul tulisan **`(.venv)`**.
   Kalau muncul error merah tentang *"running scripts is disabled"*, lihat [Kalau ada masalah](#-kalau-ada-masalah).
4. Instal semua bahan:
   ```
   pip install -r requirements.txt
   ```
   **Tunggu** sampai selesai. Ini bisa 5–15 menit karena bahan AI-nya cukup besar (sekitar 2 GB).

✅ **Cek berhasil:** baris terakhir di terminal berisi `Successfully installed ...` tanpa tulisan `ERROR`.

> 💡 **Setiap kali** membuka terminal baru, aktifkan lagi virtual environment dengan
> `.venv\Scripts\activate` sebelum menjalankan aplikasi. (VS Code biasanya melakukannya otomatis.)

---

## Langkah 5 — Jalankan dan coba aplikasinya

1. Pastikan terminal menampilkan **`(.venv)`**, lalu ketik:
   ```
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
2. Jika `models/best.pt` (AI hasil training) belum ada, aplikasi akan **mengunduh AI demo** (`yolov8n-seg.pt`, sekitar 7 MB). Tunggu sampai
   muncul tulisan:
   ```
   Uvicorn running on http://0.0.0.0:8000
   ```
3. Jika muncul jendela **Windows Security / Firewall**, klik **Allow access** (dibutuhkan supaya HP bisa terhubung).
4. Buka browser (Chrome/Edge), ketik alamat **http://localhost:8000**, tekan Enter.
5. Ikuti tabel ini dan centang yang berhasil:

| ✔ | Lakukan ini | Yang harus terjadi |
|---|---|---|
| [ ] | Buka http://localhost:8000 | Muncul halaman **Home** VYTA dengan tombol ungu **"Scan now"** |
| [ ] | Ketuk **Scan now**, lalu **Gallery**, pilih foto **pisang, apel, atau jeruk** | Muncul pratinjau foto dengan tombol **Retake** dan **Analyze** |
| [ ] | Ketuk **Analyze** | Muncul **Recognition results**: foto dengan **warna** di atas buahnya dan tingkat keyakinan AI |
| [ ] | Ketuk **Next: check portions**, lalu **Check lunch nutrition** | Muncul status kecukupan makan siang, pesan untuk siswa/orang tua/sekolah, dan rincian gizi |
| [ ] | Ketuk **Save today’s MBG lunch** | Catatan muncul di tab **History** dan **Dashboard** |

🎉 Kalau semua tercentang, aplikasimu sudah bekerja!

> ℹ️ Kalau kamu memfoto **nasi atau lauk Indonesia** dengan AI bawaan, hasilnya kosong atau salah. Itu wajar,
> karena AI bawaan belum pernah belajar makanan Indonesia. Lanjut ke [Langkah 7](#langkah-7--ajari-ai-mengenali-makanan-sendiri).

Untuk **menghentikan** aplikasi, klik di terminal lalu tekan `Ctrl + C`.

---

## Langkah 6 — Buka dari HP

Kamu bisa memotret langsung dari kamera HP, asalkan **HP dan laptop tersambung ke WiFi yang sama**.

1. Pastikan aplikasi sedang berjalan (Langkah 5).
2. Cari alamat IP laptop: buka **Command Prompt** baru, ketik `ipconfig`, tekan Enter.
   Cari baris **IPv4 Address** di bagian *Wireless LAN adapter Wi-Fi*, misalnya `192.168.1.7`.
3. Di browser HP, ketik **`http://192.168.1.7:8000`** (ganti dengan angka IP laptopmu).
4. Ketuk tombol pilih foto. HP akan menawarkan **kamera** untuk memotret langsung.

**Tips memotret supaya hasilnya bagus:**
- Pegang HP **horizontal (landscape)**, lalu foto **dari atas**, tegak lurus ke nampan.
- Nampan **memenuhi sebagian besar** layar.
- Cahaya **terang dan merata** (hindari bayangan tangan atau HP).
- Usahakan **jarak kamera selalu sama**, karena perkiraan gram dihitung dari luas makanan di foto.

---

## Langkah 7 — Ajari AI mengenali makanan sendiri

Supaya AI mengenali makanan Indonesia, kita perlu **melatihnya** dengan contoh foto yang sudah diberi tanda
("dilabel"). Gambarannya seperti mengajari anak kecil: tunjukkan banyak foto nasi sambil berkata "ini nasi".

```
 1. Label di        2. Ekspor zip         3. Ubah ke            4. Latih di notebook     5. Pasang
    Label Studio →     "YOLO with     →      dataset.zip    →      Jupyter (.ipynb)   →     best.pt
                        Images"              (laptop)               di Google Colab         ke models/
```

Pelatihan memakai notebook Jupyter [`colab/train_food_detect.ipynb`](colab/train_food_detect.ipynb) yang dijalankan
di **Google Colab** (GPU gratis dari Google). Bagian yang dikerjakan di laptop (langkah 7.1–7.3 dan 7.8–7.10)
punya perintah berbeda untuk **Windows** dan **Linux/macOS**; pilih sesuai komputermu.

**Yang perlu disiapkan:**

| Data | Keterangan | Wajib? |
|---|---|---|
| **Foto + label** | Ekspor dari Label Studio dengan format **YOLO with Images** (file `.zip`, foto ikut di dalamnya) | ✅ Wajib |
| **Daftar makanan** | [`labelstudio/classes.txt`](labelstudio/classes.txt), 20 kelompok makanan MBG (nasi, ayam_goreng, tahu, ...) | ✅ Sudah ada |
| **Pemetaan label** | [`labelstudio/class_groups.json`](labelstudio/class_groups.json), mengubah nama menu rinci (mis. "ayam karage") ke kelompoknya | ✅ Sudah ada |
| **Data gizi** | [`app/nutrition_data.json`](app/nutrition_data.json), gizi per 100 gram dari TKPI 2017 untuk setiap kelompok | ✅ Sudah ada |
| **Akun Google** | Untuk Google Drive dan Google Colab | ✅ Wajib |

### 7.1 Beri label dan ekspor dari Label Studio
1. Beri label foto di Label Studio. Panduan lengkap ada di [`labelstudio/README.md`](labelstudio/README.md).
2. Buka project → **Export** → pilih **YOLO with Images** → **Export**. File seperti
   `project-2-at-2026-12-07-21-20-xxxx.zip` terunduh ke folder **Downloads**.

> ⚠️ Zip ini **belum bisa langsung dilatih** (isinya `classes.txt`, `images`, `labels`, `notes.json`).
> Jangan diunggah ke Drive; ubah dulu di langkah 7.3.

### 7.2 Aktifkan virtual environment
Buka terminal di folder project (lihat [Langkah 4](#langkah-4--instal-bahan-bahan-project) jika `.venv` belum dibuat).

| Windows (PowerShell, terminal VS Code) | Linux / macOS |
|---|---|
| `.venv\Scripts\activate` | `source .venv/bin/activate` |

Belum punya `.venv`? Buat dulu: `python -m venv .venv` (Linux/macOS: `python3 -m venv .venv`), aktifkan,
lalu `pip install -r requirements.txt`.

✅ Berhasil jika di awal baris terminal muncul **`(.venv)`**.

### 7.3 Ubah zip Label Studio menjadi `dataset.zip`
Ganti nama zip dengan nama file milikmu:

**Windows** (PowerShell, terminal bawaan VS Code)
```
python labelstudio\export_to_yolo.py "$HOME\Downloads\project-2-at-....zip"
```

**Linux / macOS**
```
python labelstudio/export_to_yolo.py ~/Downloads/project-2-at-....zip
```

Baca ringkasan di terminal: jumlah foto train/valid/test, jumlah objek per kelas, dan **label yang belum
terpetakan**. Jika ada label belum terpetakan, tambahkan ke `labelstudio/class_groups.json` lalu ulangi perintah.

✅ **Cek berhasil:** muncul file **`dataset.zip`** di folder project. Isinya harus `train`, `valid`, `test`,
`data.yaml`, `portion_data.csv`.

### 7.4 Unggah ke Google Drive
1. Buka [drive.google.com](https://drive.google.com) → *My Drive* → buat folder **`food_project`**.
2. Unggah **`dataset.zip`** (dari folder project, hasil 7.3) ke folder itu. Namanya harus persis `dataset.zip`.
   Hapus dulu `dataset.zip` lama jika ada.

### 7.5 Buka notebook di Google Colab
1. Buka [colab.research.google.com](https://colab.research.google.com) → *File → Upload notebook* →
   pilih `colab/train_food_detect.ipynb` dari folder project.
2. Menu *Runtime → Change runtime type* → pilih **T4 GPU** → *Save*.

### 7.6 Jalankan sel notebook satu per satu
Klik sel lalu tekan **Shift + Enter**. Tunggu satu sel selesai (tanda ▶ kembali muncul) sebelum lanjut.

| Sel | Fungsinya | Hasil yang benar |
|---|---|---|
| 1. `!nvidia-smi` + instal | Cek GPU, pasang YOLO | Muncul **Tesla T4** |
| 2. `drive.mount(...)` | Hubungkan Google Drive | Izinkan akses, muncul `Mounted at /content/drive` |
| 3. Ekstrak dataset | Buka `dataset.zip` | `['data.yaml', 'portion_data.csv', 'test', 'train', 'valid']` |
| 4. Tulis `data.yaml` | Baca daftar kelas | `nc: 20` dan `names: ['nasi', ...]` |
| 5. Periksa dataset | Cek label | `label_bukan_kotak=0` dan `id_kelas_salah=0` |
| 6. **Training** | AI belajar (10–30 menit) | `box_loss`/`cls_loss` turun, `mAP50` naik |
| 7. *Resume* (bertanda `#`) | **Lewati** | Hanya dipakai jika koneksi putus |
| 8. Evaluasi | Uji dengan foto test | Muncul nilai `mAP50` (di atas 0.5 lumayan, di atas 0.7 bagus) |
| 9. Grafik | Kurva belajar + confusion matrix | Gambar tampil |
| 10. Contoh prediksi | Coba 4 foto test | Kotak dan nama makanan terlihat |
| 11. Unduh | Ambil hasil | **`best.pt`** terunduh ke folder Downloads |

### 7.7 Kalau ada masalah di notebook

| Masalah | Coba ini |
|---|---|
| Sel 3 error `... tidak ada` | Baca pesannya: folder `food_project` belum dibuat, `dataset.zip` belum diunggah, atau namanya berbeda |
| Sel 3 hasilnya `classes.txt images labels notes.json` | Yang diunggah zip mentah Label Studio. Unggah `dataset.zip` hasil langkah 7.3 |
| `CUDA out of memory` di sel 6 | Ubah `batch=16` menjadi `batch=8`, jalankan ulang sel 6 |
| Koneksi Colab terputus | Jalankan lagi sel 1–4, hapus tanda `#` di sel 7, lalu jalankan sel 7. Hasil aman di `MyDrive/food_project/runs/` |

### 7.8 Pindahkan `best.pt` ke folder `models/`

| Windows | Linux / macOS |
|---|---|
| `Move-Item "$HOME\Downloads\best.pt" models\best.pt -Force` | `mv ~/Downloads/best.pt models/best.pt` |

Bisa juga dengan menyeret file di File Explorer / Finder ke folder `models` di project (timpa file lama jika ada).

### 7.9 Cek semua makanan punya data gizi
Sama untuk semua sistem operasi (virtual environment harus aktif):
```
python check_classes.py models/best.pt
```
✅ **Cek berhasil:** semua baris `OK`, diakhiri `Semua kelas sudah punya data gizi.`

### 7.10 Jalankan ulang aplikasi
Tekan `Ctrl + C` di terminal server (jika masih berjalan), lalu:
```
uvicorn app.main:app --host 0.0.0.0 --port 8000
```
Buka `http://localhost:8000/health`: bagian `"model"` harus berakhiran `models/best.pt`. Lalu coba scan foto nampan.

### Melatih ulang setelah ada label baru
Ulangi 7.1 → 7.10. Di sel 6 notebook ganti `name='food_det_v1'` menjadi `'food_det_v2'`, dan ganti juga
`food_det_v1` di sel 8 dan 9, supaya hasil lama tidak tertimpa.

> 💡 Saat melabel foto baru, pakai **nama kelompok dari `classes.txt`** (misalnya `ayam_tepung`, bukan "ayam katsu").
> Nama kelompok harus sama di `classes.txt` dan `nutrition_data.json`: huruf kecil dan garis bawah.

---

## 🆘 Kalau ada masalah

| Masalah | Coba ini |
|---|---|
| `'python' is not recognized ...` | Python belum masuk PATH. Instal ulang Python dan **centang "Add python.exe to PATH"** ([Langkah 1](#langkah-1--instal-python)), lalu tutup dan buka lagi VS Code |
| `running scripts is disabled on this system` saat aktivasi | Jalankan `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` di terminal, ketik `Y`, lalu coba aktifkan lagi |
| Tidak muncul `(.venv)` di terminal | Jalankan `.venv\Scripts\activate` lagi. Pastikan terminal dibuka di folder project |
| `pip install` gagal dengan error tentang `torch` | Versi Python terlalu baru. Instal **Python 3.12**, hapus folder `.venv`, lalu ulangi [Langkah 4](#langkah-4--instal-bahan-bahan-project) |
| `ModuleNotFoundError: No module named ...` | Virtual environment belum aktif, atau `pip install -r requirements.txt` belum selesai |
| `Address already in use` / port 8000 dipakai | Aplikasi masih berjalan di terminal lain. Tekan `Ctrl + C` di sana, atau ganti `--port 8001` |
| `localhost:8000` tidak bisa dibuka | Pastikan terminal masih menampilkan `Uvicorn running ...` dan tidak ada error |
| HP tidak bisa membuka alamat laptop | Pastikan WiFi sama, IP benar, dan izinkan Python di **Windows Firewall** |
| Muncul "No food detected" | AI tidak mengenali makanannya. Pakai AI bawaan untuk buah, atau latih AI sendiri ([Langkah 7](#langkah-7--ajari-ai-mengenali-makanan-sendiri)) |
| Muncul "Detected but no nutrition data yet" | Makanan terdeteksi tapi belum punya data gizi. Tambahkan ke `app/nutrition_data.json` |
| Perkiraan gram jauh dari asli | Foto dari atas dengan jarak konsisten, lalu lakukan kalibrasi porsi (lihat [`labelstudio/README.md`](labelstudio/README.md)) |

Masih bingung? Catat **tulisan error-nya** (atau foto layar), lalu tanyakan ke pendamping.

---

## 📖 Kamus istilah

| Istilah | Artinya |
|---|---|
| **AI / model** | Program yang "belajar" dari banyak contoh, di sini untuk mengenali makanan di foto |
| **YOLO** | Jenis model AI yang cepat untuk menemukan benda di foto |
| **Label / melabel** | Memberi tanda pada foto, misalnya menggambar kotak di sekitar nasi dan memberi nama "nasi" |
| **Deteksi (kotak)** | Cara AI menandai benda dengan kotak; luas kotak dipakai untuk memperkirakan berat |
| **Label Studio** | Aplikasi gratis untuk melabel foto |
| **Dataset** | Kumpulan foto beserta labelnya, dipakai untuk melatih AI |
| **Kelas** | Jenis benda yang dikenali AI, misalnya `nasi` atau `tempe` |
| **Melatih (training)** | Proses AI belajar dari dataset |
| **`best.pt`** | File hasil pelatihan, berisi "otak" AI yang sudah belajar |
| **Google Colab** | Layanan Google untuk menjalankan kode Python di internet, termasuk GPU gratis |
| **GPU** | Kartu grafis yang membuat pelatihan AI jauh lebih cepat |
| **Python** | Bahasa pemrograman yang dipakai project ini |
| **Library / bahan** | Kode siap pakai buatan orang lain, dipasang dengan `pip` |
| **pip** | Program untuk menginstal library Python |
| **Virtual environment (`.venv`)** | "Kotak" khusus berisi library untuk satu project |
| **Server** | Program yang menunggu permintaan, di sini menerima foto dan mengirim hasil gizi |
| **localhost** | Alamat untuk membuka server yang berjalan di komputer sendiri |
| **Alamat IP** | "Nomor rumah" komputer di jaringan WiFi, dipakai HP untuk menemukan laptop |
| **Terminal** | Jendela untuk mengetik perintah ke komputer |
| **Git / GitHub** | Program untuk menyimpan versi project / situs tempat menyimpan project secara online |
| **Clone** | Menyalin repository dari GitHub ke komputer |
| **TKPI** | Tabel Komposisi Pangan Indonesia, sumber data gizi makanan Indonesia |
| **kcal** | Kilokalori, satuan energi dari makanan |

---

## 🛠️ Untuk pengguna lanjut

- [Dokumentasi teknis](docs/technical.md): arsitektur, struktur repository, pengaturan (environment variable),
  format respons API `/analyze`, dan cara perkiraan gram dihitung.
- [Panduan pelabelan dan pelatihan](labelstudio/README.md): Label Studio, ekspor dataset, kalibrasi porsi,
  menambah kelas baru.
- [Notebook pelatihan](colab/train_food_detect.ipynb): training YOLOv8 (deteksi kotak) di Google Colab.
