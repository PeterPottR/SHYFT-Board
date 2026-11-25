"""Canvas pan/zoom frame-time benchmark against a running dev server (headless Chromium/Brave).

  ~/.claude/skills/feliratozas/.venv/bin/python scripts/perf-bench.py http://localhost:3100
"""
import json, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
BRAVE = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
BENCH = """
async () => {
  const vp = document.querySelector('[data-canvas-viewport]'); const r = vp.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  async function run(kind, frames) {
    const times = []; let last = performance.now();
    for (let i = 0; i < frames; i++) {
      await new Promise((res) => requestAnimationFrame(res));
      const now = performance.now(); times.push(now - last); last = now;
      const opts = kind === 'pan' ? { deltaX: -14, deltaY: -4 } : { deltaY: kind === 'zoomin' ? -6 : 6, ctrlKey: true };
      vp.dispatchEvent(new WheelEvent('wheel', { ...opts, clientX: cx, clientY: cy, bubbles: true, cancelable: true }));
    }
    times.shift(); times.sort((a, b) => a - b);
    const pct = (p) => +times[Math.floor(times.length * p)].toFixed(1);
    return { kind, median: pct(0.5), p95: pct(0.95), max: +times[times.length - 1].toFixed(1), rendered: document.querySelectorAll('[data-el-id]').length };
  }
  return [await run('zoomin', 120), await run('pan', 120), await run('zoomout', 120), await run('pan', 120)];
}
"""

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=BRAVE, headless=True)
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.goto(URL)
    pg.get_by_label("New project title").fill("Perf bench")
    pg.get_by_role("button", name="Create project").click()
    pg.wait_for_selector("[data-canvas-viewport]")
    pg.get_by_role("button", name="Add perf test board (dev)").click()
    pg.wait_for_function("document.querySelectorAll('[data-el-id]').length > 0 && document.querySelector('header').innerText.includes('Add perf test board')", timeout=180000)
    pg.keyboard.press("Shift+Digit1")
    pg.wait_for_timeout(800)
    total = pg.evaluate("Object.keys(document.querySelectorAll('[data-el-id]')).length")
    print("rendered at fit:", total)
    print(json.dumps(pg.evaluate(BENCH), indent=1))
    pg.screenshot(path="/tmp/shyft-perf.png")
    b.close()
    print("done", flush=True)
