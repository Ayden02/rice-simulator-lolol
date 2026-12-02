# Smoke test: loads the game in headless Chrome, checks for console errors, saves a screenshot.
# Usage: npm run serve (in another terminal), then: python3 tests/smoke.py
# Needs: pip install playwright && playwright install chromium   (or set CHROME=/path/to/chrome to use an installed browser)
import asyncio, os, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'] * bool(os.environ.get('CHROME')) + ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800}); logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
        await pg.goto('http://localhost:8000/index.html'); await pg.wait_for_function('window.__rice', timeout=120000)
        await pg.evaluate("__rice.startPlay()"); await pg.evaluate("__rice.sim(['KeyW','ShiftLeft'], 13)")   # sprint from spawn through the Sallyport
        st = await pg.evaluate("({x: __rice.P.x, z: __rice.P.z, toast: document.getElementById('toast').textContent})")
        os.makedirs('tests/shots', exist_ok=True); await pg.wait_for_timeout(4000); await pg.screenshot(path='tests/shots/smoke.png')
        print(st); print('errors:', logs or 'none'); assert 'Sallyport' in st['toast'], 'did not pass through the Sallyport'; await b.close()
asyncio.run(main())
