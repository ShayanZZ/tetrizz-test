"""Checks the multi-file build as an offline-complete site.
Usage: check_offline_site.py <dist-dir>   (a multi-file build made with no TETRIZZ_ variables)
Serves a copy of the build over HTTP and checks that: nothing leaves the origin (no CDN, no Google
Fonts), the three browser libraries are bundled as lazy chunks that load only when used and are the
real libraries, the self-hosted fonts load from /assets/, the service worker caches every file of the
build, and after the server is gone a reload still starts a game, opens the online lobby (mqtt),
imports and exports a fumen and shows the fonts."""
import json, pathlib, re, shutil, sys, tempfile
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from check_relay_handshake import HOOK, serve, to_lobby  # noqa: E402

KEY = "sb_publishable_" + "x" * 41
FUMEN_CODE = "v115@9gB8DeF8DeF8DeF8DeF8JeAgH"
LOCAL = ("http://127.0.0.1:", "data:", "blob:")
FONTS = ['500 16px "Chakra Petch"', '600 16px "Chakra Petch"', '700 16px "Chakra Petch"',
         '400 16px "IBM Plex Mono"', '500 16px "IBM Plex Mono"', '600 16px "IBM Plex Mono"',
         '16px "Rubik Mono One"']
INIT = (HOOK + "try{localStorage.setItem('tetris_ipop','9999999999999');localStorage.setItem('tetris_telemetry','off');"
        "localStorage.setItem('tetris_username','HOSTY')}catch(e){}")


class Session:
    """One browser context that records what leaves the origin and what the page requests."""

    def __init__(self, browser):
        self.ctx = browser.new_context(viewport={"width": 1280, "height": 720}, permissions=["clipboard-read", "clipboard-write"])
        self.ctx.add_init_script(INIT)
        self.external, self.sockets, self.requests, self.errors = [], [], [], []
        self.ctx.route("**/*", self._route)
        self.page = self.ctx.new_page()
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("websocket", lambda w: self.sockets.append(w.url))
        self.page.on("request", lambda r: self.requests.append(r.url))

    def _route(self, route):
        url = route.request.url
        if url.startswith(LOCAL):
            route.continue_()
        else:
            self.external.append(url)
            route.abort()

    def asked(self, fragment):
        return any(fragment in u for u in self.requests)

    def poll(self, js, timeout_ms=8000):
        try:
            self.page.wait_for_function(js, timeout=timeout_ms)
            return True
        except Exception:
            return False

    def create_room(self):
        to_lobby(self.page)
        self.page.evaluate("() => document.getElementById('btnCreateRoom').click()")

    def fumen_round_trip(self):
        p = self.page
        p.evaluate("(c) => { document.getElementById('fumenInput').value = c; document.getElementById('fumenImportBtn').click(); }", FUMEN_CODE)
        p.wait_for_timeout(1200)
        boards = lambda: p.evaluate("() => (JSON.parse(localStorage.getItem('tetris_practice') || '{}').boards || [])")
        first = boards()
        p.evaluate("() => { document.getElementById('fumenInput').value = ''; document.getElementById('fumenExportBtn').click(); }")
        p.wait_for_timeout(800)
        exported = p.evaluate("() => document.getElementById('fumenInput').value")
        p.evaluate("() => document.getElementById('fumenImportBtn').click()")
        p.wait_for_timeout(1200)
        both = boards()
        same = len(both) == 2 and both[0].get("grid") == both[1].get("grid")
        return len(first) == 1, str(exported).startswith("v115@"), same

    def fonts_loaded(self):
        return self.page.evaluate("async (fs) => { await Promise.all(fs.map((f) => document.fonts.load(f))); "
                                  "return [...document.fonts].filter((f) => f.status === 'loaded').length; }", FONTS)

    def start_game(self):
        self.page.evaluate("() => __h.startSolo('endless')")
        self.page.wait_for_timeout(4500)
        return self.page.evaluate("() => __h.snap().state")

    def close(self):
        self.ctx.close()


def cached_paths(page):
    return set(page.evaluate("""async () => {
        const out = [];
        for (const k of await caches.keys()) {
            const c = await caches.open(k);
            for (const r of await c.keys()) out.push(new URL(r.url).pathname);
        }
        return out;
    }"""))


def main(dist):
    base = pathlib.Path(tempfile.mkdtemp())
    site, site_cfg = base / "site", base / "site-cfg"
    shutil.copytree(dist, site)
    shutil.copytree(dist, site_cfg)
    (site / "config.json").unlink(missing_ok=True)
    (site_cfg / "config.json").write_text(json.dumps({"supabase": {"url": "https://example-project.supabase.co", "anonKey": KEY}}))
    assets = sorted(p.name for p in (site / "assets").iterdir())
    chunk = lambda prefix: next(n for n in assets if n.startswith(prefix) and n.endswith(".js"))
    mqtt_chunk, sb_chunk, fumen_chunk = chunk("mqtt"), chunk("supabase-js"), chunk("tetris-fumen")
    expected = {"/", "/index.html", "/manifest.json", "/icon-192.png", "/icon-512.png"} | {"/assets/" + n for n in assets}
    index_text = (site / "index.html").read_text()
    results = []

    def record(name, ok, detail=""):
        results.append(ok)
        print(("[PASS] " if ok else "[FAIL] ") + name + ((" - " + str(detail)) if detail and not ok else ""))

    srv = serve(site)
    url = "http://127.0.0.1:%d/index.html" % srv.server_address[1]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--disable-gpu"])

        record("the page's policy and head name no CDN and no Google host",
               not re.search(r"jsdelivr\.net|googleapis|gstatic", re.sub(r"https://www\.jsdelivr\.com/[^\s]*", "", index_text)),
               re.findall(r"[a-z.]*(?:jsdelivr|googleapis|gstatic)[a-z.]*", index_text)[:4])

        # 1: first visit, online
        s = Session(browser)
        s.page.goto(url, wait_until="load")
        s.page.wait_for_timeout(1500)
        record("first load: nothing leaves the origin and no script error", not s.external and not s.errors, s.external or s.errors)
        record("first load: no library chunk is requested before it is used",
               not any(s.asked(c) for c in (mqtt_chunk, sb_chunk, fumen_chunk)), [c for c in (mqtt_chunk, sb_chunk, fumen_chunk) if s.asked(c)])
        record("the self-hosted fonts load from /assets/ (all seven faces)", s.fonts_loaded() == 7)
        record("and the font files were requested from this origin", sum(1 for u in s.requests if u.endswith(".woff2") and "/assets/" in u) >= 5)

        s.page.evaluate("navigator.serviceWorker.ready.then(() => true)")
        done = False
        for _ in range(40):
            if expected <= cached_paths(s.page):
                done = True
                break
            s.page.wait_for_timeout(500)
        missing = sorted(expected - cached_paths(s.page))
        record("the service worker caches every file of the build, lazy chunks and fonts included", done, missing[:5])

        s.create_room()
        record("the online lobby loads the real mqtt library from its chunk", s.poll("() => window.mqtt && typeof window.mqtt.connect === 'function'") and s.asked(mqtt_chunk))
        has_boards, exported, same = s.fumen_round_trip()
        record("fumen import decodes the code with the bundled library", has_boards and s.asked(fumen_chunk))
        record("fumen export encodes a v115 code and importing it again gives the same board", exported and same)
        record("a solo game runs", s.start_game() in ("playing", "countdown"))
        record("nothing left the origin during all of this (web sockets to the relay are not requests)", not s.external and not s.errors, s.external or s.errors)

        # 2: the server is gone
        srv.shutdown()
        srv.server_close()
        s.requests.clear()
        s.sockets.clear()
        s.page.evaluate("() => localStorage.removeItem('tetris_practice')")
        s.page.reload(wait_until="load")
        s.page.wait_for_timeout(1500)
        title = s.page.evaluate("() => document.title")
        record("offline reload: the page comes from the cache", title == "TetriZZ" and not s.errors, s.errors or title)
        record("offline reload: the fonts load from the cache", s.fonts_loaded() == 7)
        record("offline reload: a solo game starts", s.start_game() in ("playing", "countdown"))
        has_boards, exported, same = s.fumen_round_trip()
        record("offline: fumen import and export work from the cached chunk", has_boards and exported and same)
        s.create_room()
        record("offline: the online lobby loads mqtt from the cached chunk and tries the relay",
               s.poll("() => window.mqtt && typeof window.mqtt.connect === 'function'") and bool(s.sockets), s.sockets)
        record("offline: still nothing requested from another origin", not s.external and not s.errors, s.external or s.errors)
        s.close()

        # 3: supabase-js, with a project in config.json
        srv2 = serve(site_cfg)
        s = Session(browser)
        s.page.goto("http://127.0.0.1:%d/index.html" % srv2.server_address[1], wait_until="load")
        s.page.wait_for_timeout(1200)
        ok = s.poll("() => window.supabase && typeof window.supabase.createClient === 'function'")
        record("with a Supabase entry the page loads the real supabase-js from its chunk", ok and s.asked(sb_chunk), s.requests[-5:])
        record("and no CDN or other origin was asked", not s.external and not s.errors, s.external or s.errors)
        s.close()
        srv2.shutdown()
        browser.close()
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main(sys.argv[1])
