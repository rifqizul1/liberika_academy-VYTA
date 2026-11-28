"""Buat label_config.xml untuk Label Studio dari classes.txt.

Pemakaian (dari folder proyek):
    python labelstudio/make_label_config.py
Lalu salin isi labelstudio/label_config.xml ke
Label Studio > Settings > Labeling Interface > Code.
"""
import json
from pathlib import Path
from xml.sax.saxutils import quoteattr

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PALETTE = ["#2E7D4F", "#D67828", "#3C6EBE", "#B43C5A", "#785AAA", "#1E96A0",
           "#968220", "#5A5A5A", "#C2185B", "#00796B", "#6D4C41", "#455A64"]


def read_classes(path: Path):
    lines = path.read_text(encoding="utf-8").splitlines()
    return [l.strip() for l in lines if l.strip() and not l.strip().startswith("#")]


def main():
    classes = read_classes(HERE / "classes.txt")
    labels = []
    for i, name in enumerate(classes):
        hotkey = f' hotkey="{i + 1}"' if i < 9 else ""
        labels.append(f'    <Label value={quoteattr(name)} background="{PALETTE[i % len(PALETTE)]}"{hotkey}/>')

    xml = f"""<View>
  <Header value="Beri polygon pada SETIAP makanan di nampan (jangan sertakan piring/nampan)"/>
  <Image name="image" value="$image" zoom="true" zoomControl="true" rotateControl="false"/>

  <PolygonLabels name="label" toName="image" strokeWidth="2" pointSize="small" opacity="0.35">
{chr(10).join(labels)}
  </PolygonLabels>

  <Header value="Opsional: berat sebenarnya (gram) hasil timbangan, isi setelah memilih polygon"/>
  <Number name="berat_g" toName="image" perRegion="true" min="0" max="3000" step="1"/>
</View>
"""
    out = HERE / "label_config.xml"
    out.write_text(xml, encoding="utf-8")
    print(f"Ditulis: {out}  ({len(classes)} kelas)")

    nd = ROOT / "app" / "nutrition_data.json"
    if nd.exists():
        foods = set(json.loads(nd.read_text(encoding="utf-8"))["foods"])
        missing = [c for c in classes if c not in foods]
        if missing:
            print("PERINGATAN: kelas berikut belum ada di app/nutrition_data.json:", ", ".join(missing))


if __name__ == "__main__":
    main()
