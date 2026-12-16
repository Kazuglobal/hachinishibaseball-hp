"""Compact the original Blender bakes; see render-catch-fielder.py. Requires Pillow."""
import os
from pathlib import Path
from PIL import Image

uniform = os.environ.get('CATCH_UNIFORM', 'classic')
assert uniform in ('classic', 'pinstripe', 'gray-red', 'classic-pinstripe')
suffix = '' if uniform == 'classic' else '-' + uniform

# 14 columns x 12 rows of standing frames. Right-hand column contains the
# high-res poster above 3 x 11 wider dive tiles. All feet share one origin.
sheet = Image.new("RGBA", (2256, 2112))
for i in range(200):
    with Image.open(f"/tmp/catch-bake{suffix}/{i:03}.png") as frame:
        assert frame.size == (224, 224)
        if i < 168:
            x, y, w, h = 52, 16, 120, 176
            origin = (i % 14 * w, i // 14 * h)
        else:
            x, y, w, h = 16, 50, 192, 138
            origin = (1680 + (i-168) % 3 * w, 576 + (i-168) // 3 * h)
        # Assert a transparent gutter, including the tip of each extended mitt.
        left, top, right, bottom = frame.getchannel('A').getbbox()
        assert left >= x+2 and top >= y+2 and right <= x+w-2 and bottom <= y+h-2, i
        sheet.paste(frame.convert("RGBA").crop((x, y, x+w, y+h)), origin)
with Image.open(f"/tmp/catch-poster{suffix}/000.png") as poster:
    assert poster.size == (576, 576)
    sheet.paste(poster.convert("RGBA"), (1680, 0))
path = Path(f"src/assets/images/game/catch-fielder{suffix}.webp")
path.parent.mkdir(exist_ok=True, parents=True)
sheet.save(path, format="WEBP", quality=85, method=6)
