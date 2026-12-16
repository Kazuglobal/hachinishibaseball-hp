"""Build the installed sprite sheet from render-catch-fielder.py output (requires Pillow)."""
from pathlib import Path
from PIL import Image

sheet = Image.new("RGBA", (1856, 1440))
for i in range(68):
    with Image.open(f"/tmp/catch-bake/{i:03}.png") as frame:
        assert frame.size == (160, 160)
        sheet.paste(frame.convert("RGBA"), (i % 8 * 160, i // 8 * 160))
with Image.open("/tmp/catch-poster/000.png") as poster:
    assert poster.size == (576, 576)
    sheet.paste(poster.convert("RGBA"), (1280, 0))
path = Path("src/assets/images/game/catch-fielder.webp")
path.parent.mkdir(exist_ok=True, parents=True)
sheet.save(path, format="WEBP", quality=89, method=6)
