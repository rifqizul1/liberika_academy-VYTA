# Food Nutrition Detection - Prototype

## Alur kerja lengkap
1. **Label data** dengan Label Studio -> lihat `labelstudio/README.md`
2. **Ekspor** ke format YOLO-seg: `python labelstudio/export_to_yolo.py export.json --images-dir <folder foto>`
3. **Latih** di Google Colab dengan `colab/train_food_seg.ipynb` (unggah `dataset.zip` ke Drive)
4. **Pasang** `best.pt` ke `models/`, cek kelas: `python check_classes.py models/best.pt`
5. **Kalibrasi porsi** (opsional): `python labelstudio/calibrate_portions.py --apply`
6. **Jalankan** server (di bawah), buka dari HP

## Setup server (sekali saja)
```
python -m venv .venv
# Windows:  .venv\Scripts\activate     macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

## Jalankan
```
uvicorn app.main:app --host 0.0.0.0 --port 8000
```
Laptop: http://localhost:8000 | HP (WiFi sama): http://IP-LAPTOP:8000

## Pakai model sendiri
```
# Windows PowerShell:  $env:MODEL_PATH="models/best.pt"
# macOS/Linux:         export MODEL_PATH=models/best.pt
```
Nama kelas model harus sama dengan kunci di `app/nutrition_data.json` (huruf kecil, spasi jadi _).
Nilai gizi di JSON adalah contoh; ganti dengan data TKPI/USDA yang diverifikasi ahli gizi.
