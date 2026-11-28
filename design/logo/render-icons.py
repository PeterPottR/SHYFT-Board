"""Rasterises design/logo/a-slate.svg into the PWA / iOS icon set in public/icons (run from the repo root)."""
from pathlib import Path
from playwright.sync_api import sync_playwright

svg = Path("design/logo/a-slate.svg").read_text()
sizes = {"icon-192.png": 192, "icon-512.png": 512, "icon-maskable-512.png": 512, "apple-touch-icon.png": 180}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", headless=True)
    for name, px in sizes.items():
        pg = b.new_page(viewport={"width": px, "height": px})
        pg.set_content(f'<html><body style="margin:0;background:#0d0b0b">{svg.replace("<svg ", f"<svg width={px} height={px} ", 1)}</body></html>')
        pg.screenshot(path=f"public/icons/{name}", omit_background=False)
        pg.close()
    b.close()
