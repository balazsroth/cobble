# Minden mérethez külön rajzolja meg a lap ikont, egész képpontra igazított élekkel, így semmi sem mosódik el.
# Futtatás: python3 ikon/keszit.py [a Chrome útvonala]. Kell hozzá: playwright, pillow.
import asyncio, io, struct, sys
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright
R = Path(__file__).parent.parent
# A Windows 100, 125, 150, 175, 200 és 250%-os nagyításnál ezeket kéri (16, 24, 32 és 48 képpont szorzatai).
ICO = [16, 20, 24, 28, 30, 32, 36, 40, 42, 48, 56, 60, 64, 72, 80, 84, 96, 120, 128, 256]

def rajz(n):
    k = lambda x, m=0: max(m, round(x * n))
    b = k(.0085, 1)                                    # körvonal
    e = k(.03, 1)                                      # a lap vastagsága
    L = 2 if n == 20 else k(.13); P = n - L; T = k(.03); A = n - k(.045) - e   # bal, jobb, felső, alsó él
    r = k(.065, 1.5) if n > 20 else 1.5
    F = k(.245)                                        # behajtott sarok
    def lap(l, t, p, a, f, r): return f'M{l+r} {t}H{p-f}L{p} {t+f}V{a-r}a{r} {r} 0 0 1 {-r} {r}H{l+r}a{r} {r} 0 0 1 {-r} {-r}V{t+r}a{r} {r} 0 0 1 {r} {-r}z'
    s = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}"><defs>'
    def g(i, c1, c2, x=0): return f'<linearGradient id="{i}" x1="0" y1="0" x2="{x}" y2="1"><stop stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>'
    s += g('p', '#ffffff', '#e4edf8', .5) + g('k', '#a9bdd6', '#7f99ba') + g('b', '#3a92f5', '#0b63c5') + g('v', '#a8d2ff', '#6cacf2') + g('h', '#dbe8f7', '#9dbbe0', .0)
    s += f'<filter id="s" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="{.016*n:.2f}"/></filter></defs>'
    kulso = lap(L, T, P, A, F, r)
    if n >= 96: s += f'<path d="{kulso}" transform="translate(0 {e})" fill="#17304f" opacity=".28" filter="url(#s)"/>'
    s += f'<path d="{kulso}" transform="translate(0 {e})" fill="#5f7ca1"/><path d="{kulso}" fill="url(#k)"/>'
    s += f'<path d="{lap(L+b, T+b, P-b, A-b, F-b*.41, max(r-b, .5))}" fill="url(#p)"/>'
    q = k(.05, 1)                                      # a hajtás belső sarka
    s += f'<path d="M{P-F} {T}V{T+F-q}a{q} {q} 0 0 0 {q} {q}H{P}z" fill="#7f99ba"/>'
    s += f'<path d="M{P-F+b} {T+b*2.41:.2f}V{T+F-q-b*.0}a{max(q-b,.1)} {max(q-b,.1)} 0 0 0 {max(q-b,.1)} {max(q-b,.1)}H{P-b*2.41:.2f}z" fill="url(#h)"/>'
    # tartalom: két kocka, fölötte sor, nagyban pipa is
    m = b + k(.075, 1); x0 = L + m; w = P - L - 2 * m; h = k(.032, 1)
    if (w - h) % 2: h += 1
    t = (w - h) // 2; te = k(.024, 1) if n >= 28 else 0
    ya = A - m - (1 if n >= 28 else 0); yk = ya - t; rr = max(1, round(.04 * n, 1)) if n > 24 else .4
    for x, c, d in ((x0, 'b', '#084a96'), (x0 + t + h, 'v', '#3f7fc4')):
        s += f'<rect x="{x}" y="{yk}" width="{t}" height="{t}" rx="{rr}" fill="{d if te else f"url(#{c})"}"/>'
        if te: s += f'<rect x="{x}" y="{yk}" width="{t}" height="{t-te}" rx="{rr}" fill="url(#{c})"/>'
    if n >= 40:
        c = k(.15); yc = yk - h - k(.02) - c; ce = k(.016, 1)
        s += f'<rect x="{x0}" y="{yc}" width="{c}" height="{c}" rx="{rr*.75:.2f}" fill="#084a96"/><rect x="{x0}" y="{yc}" width="{c}" height="{c-ce}" rx="{rr*.75:.2f}" fill="url(#b)"/>'
        s += f'<path d="M{x0+c*.26:.2f} {yc+(c-ce)*.53:.2f}l{c*.17:.2f} {c*.17:.2f}l{c*.31:.2f} {-c*.34:.2f}" fill="none" stroke="#fff" stroke-width="{max(1.2,c*.15):.2f}" stroke-linecap="round" stroke-linejoin="round"/>'
        v = k(.047, 2); yv = yc + (c - ce - v) // 2; xv = x0 + c + h + k(.012)
        s += f'<rect x="{xv}" y="{yv}" width="{x0+w-xv}" height="{v}" rx="{v/2 if n>=64 else .5}" fill="#5f7a99"/>'
    else:
        v = 2 if n < 32 else 3; yv = yk - h - v - (1 if n >= 24 else 0)
        s += f'<rect x="{x0}" y="{yv}" width="{P-F-x0 if n<24 else t+h+t//2}" height="{v}" rx=".5" fill="#5f7a99"/>'
    return s + '</svg>'

async def main():
    async with async_playwright() as p:
        bo = await p.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None)
        async def kep(n, hatter='', arany=1):
            pg = await bo.new_page(viewport={'width': n, 'height': n}); m = round(n * arany); o = (n - m) // 2
            await pg.set_content(f'<style>*{{margin:0}}body{{background:{hatter or "transparent"}}}svg{{position:absolute;left:{o}px;top:{o}px;width:{m}px;height:{m}px}}</style>' + rajz(m))
            d = await pg.screenshot(omit_background=not hatter); await pg.close(); return d
        meret = {n: await kep(n) for n in {*ICO, 192, 512}}
        (R / 'public/icon.svg').write_text(rajz(64))
        for n in (24, 30, 36, 48): (R / f'public/ikon-{n}.svg').write_text(rajz(n))  # az app fejlécébe, nagyítás szerint
        for n in (192, 512): (R / f'public/icon-{n}.png').write_bytes(meret[n])
        # A telefonok körbe vágják, ezért annak kell háttér és margó.
        (R / 'public/icon-maskable.png').write_bytes(await kep(512, '#dceafa', .66))
        t = R / 'src-tauri/icons'
        for f, n in {'32x32.png': 32, '64x64.png': 64, '128x128.png': 128, '128x128@2x.png': 256, 'icon.png': 512}.items(): (t / f).write_bytes(meret[n])
        fej = struct.pack('<3H', 0, 1, len(ICO)); hely = 6 + 16 * len(ICO); test = b''
        for n in ICO:
            if n < 256:  # a kis képek hagyományos BMP-ként, hogy minden program mutassa
                i = Image.open(io.BytesIO(meret[n])).convert('RGBA').transpose(Image.FLIP_TOP_BOTTOM); r, g, bb, a = i.split()
                d = struct.pack('<3I2H6I', 40, n, n * 2, 1, 32, 0, n * n * 4, 0, 0, 0, 0) + Image.merge('RGBA', (bb, g, r, a)).tobytes() + bytes(((n + 31) // 32) * 4 * n)
            else: d = meret[n]
            fej += struct.pack('<4B2H2I', n % 256, n % 256, 0, 0, 1, 32, len(d), hely + len(test)); test += d
        (t / 'icon.ico').write_bytes(fej + test)
        await bo.close()
asyncio.run(main())
