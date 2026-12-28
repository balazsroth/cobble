# Az SVG-kből elkészíti az összes ikonméretet. Kell hozzá: playwright, pillow.
import asyncio, io, struct, sys
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright
R = Path(__file__).parent.parent
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
        async def kep(f, n, hatter='', arany=1):
            pg = await b.new_page(viewport={'width': n, 'height': n})
            m = round(n * arany)
            await pg.set_content(f'<style>*{{margin:0}}body{{width:{n}px;height:{n}px;display:grid;place-items:center;background:{hatter or "transparent"}}}svg{{width:{m}px;height:{m}px;display:block}}</style>' + (R / 'ikon' / f).read_text())
            d = await pg.screenshot(omit_background=not hatter); await pg.close(); return d
        meret = {n: await kep('lap-kicsi.svg' if n <= 32 else 'lap.svg', n) for n in (16, 20, 24, 32, 40, 48, 64, 128, 192, 256, 512)}
        for n in (192, 512): (R / f'public/icon-{n}.png').write_bytes(meret[n])
        # A telefonok körbe vágják, ezért annak kell háttér és margó.
        (R / 'public/icon-maskable.png').write_bytes(await kep('lap.svg', 512, '#dceafa', .66))
        t = R / 'src-tauri/icons'
        for f, n in {'32x32.png': 32, '64x64.png': 64, '128x128.png': 128, '128x128@2x.png': 256, 'icon.png': 512}.items(): (t / f).write_bytes(meret[n])
        ico = [16, 20, 24, 32, 40, 48, 64, 128, 256]; fej = struct.pack('<3H', 0, 1, len(ico)); hely = 6 + 16 * len(ico); test = b''
        for n in ico:
            if n < 256:  # a kis képek hagyományos BMP-ként, hogy minden program mutassa
                k = Image.open(io.BytesIO(meret[n])).convert('RGBA').transpose(Image.FLIP_TOP_BOTTOM); r, g, bb, a = k.split()
                d = struct.pack('<3I2H6I', 40, n, n * 2, 1, 32, 0, n * n * 4, 0, 0, 0, 0) + Image.merge('RGBA', (bb, g, r, a)).tobytes() + bytes(((n + 31) // 32) * 4 * n)
            else: d = meret[n]
            fej += struct.pack('<4B2H2I', n % 256, n % 256, 0, 0, 1, 32, len(d), hely + len(test)); test += d
        (t / 'icon.ico').write_bytes(fej + test)
        await b.close()
asyncio.run(main())
