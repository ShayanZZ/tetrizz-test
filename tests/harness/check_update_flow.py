"""Checks how the multi-file site moves to a newly deployed version.
Usage: check_update_flow.py [--previous <older multi-file dist>]   (run from anywhere; builds the site itself, so Node and `npm ci` must be ready)
Builds the site twice (the second time as version 9.9.9) into temporary folders and serves them with
10-minute cache headers, as GitHub Pages does. A browser then plays three situations:
  1. one tab: a new version is found while a match is running, downloads in the background, waits,
     and is applied (notice, then reload) only after the player is back at the menu; the old cache is
     deleted, the new version works offline, and persistent storage was requested once;
  2. two tabs: the tab at the menu applies the update at launch while the other tab keeps its match;
     that tab reloads only when it reaches the menu;
  3. a new version whose download fails (a file answers 404) never replaces the running one and leaves
     no half-filled cache; the next attempt with a complete deploy works.
With --previous, a fourth situation runs: a player whose installed copy is an older build (its worker
takes over at install and fetches the page from the network) opens the new deploy and ends up on the
new worker, offline-ready."""
import http.server, json, pathlib, re, shutil, subprocess, sys, tempfile, threading, functools
from playwright.sync_api import sync_playwright

REPO = pathlib.Path(__file__).resolve().parents[2]
NEW_VERSION = "9.9.9"
INIT = """
window.__h = window.__h || {};
try {
  localStorage.setItem('tetris_ipop', '9999999999999');
  localStorage.setItem('tetris_telemetry', 'off');
  localStorage.setItem('tetris_username', 'UPDY');
} catch (e) {}
try {
  const real = navigator.storage.persist.bind(navigator.storage);
  navigator.storage.persist = async () => {
    localStorage.setItem('__persist_calls', String(+localStorage.getItem('__persist_calls') + 1));
    return real();
  };
} catch (e) {}
try {
  new MutationObserver(() => {
    const t = document.getElementById('tzToast');
    if (!t || !t.textContent) return;
    const a = JSON.parse(sessionStorage.getItem('__toasts') || '[]');
    if (a[a.length - 1] !== t.textContent) { a.push(t.textContent); sessionStorage.setItem('__toasts', JSON.stringify(a)); }
  }).observe(document, { subtree: true, childList: true, characterData: true });
} catch (e) {}
"""


class Site:
    """Serves whichever folder `root` points at; paths in `missing` answer 404."""

    def __init__(self):
        self.root = None
        self.missing = set()
        site = self

        class Handler(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *args, **kwargs):
                pass

            def translate_path(self, path):
                return str(site.root / path.split("?")[0].lstrip("/"))

            def do_GET(self):
                # The browser's update check asks "changed since <the old worker's date>?" and this class
                # answers 304 unless the file's time, to the second, is later. Two builds that end in the
                # same second (a fast machine) would look alike, and no update would ever be found. A real
                # deploy changes the file's validator, so a full answer is what the browser gets there.
                del self.headers["If-Modified-Since"]
                del self.headers["If-None-Match"]
                if self.path.split("?")[0] in site.missing:
                    self.send_error(404)
                    return
                super().do_GET()

            def end_headers(self):
                self.send_header("Cache-Control", "public, max-age=600")
                super().end_headers()

        self.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = "http://127.0.0.1:%d/index.html" % self.srv.server_address[1]


def build(out, version=None):
    package = REPO / "package.json"
    original = package.read_text()
    try:
        if version:
            data = json.loads(original)
            data["version"] = version
            package.write_text(json.dumps(data, indent=2) + "\n")
        subprocess.run(["npm", "run", "build", "-w", "@tetrizz/web", "--", "--outDir", str(out), "--emptyOutDir"],
                       cwd=REPO, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    finally:
        package.write_text(original)


class Tab:
    def __init__(self, ctx, errors):
        self.page = ctx.new_page()
        self.page.on("pageerror", lambda e: errors.append(str(e) + " @ " + (e.stack or "")[:300].replace("\n", " | ")))

    def goto(self, url):
        self.page.goto(url, wait_until="load")
        self.page.wait_for_function("() => navigator.serviceWorker.controller !== null", timeout=20000, polling=200)

    def js(self, code, *args):
        return self.page.evaluate(code, *args)

    def label(self):
        return self.js("() => document.getElementById('appVersion').textContent")

    def state(self):
        return self.js("() => __h.snap().state")

    def caches(self):
        return self.js("async () => (await caches.keys()).filter((k) => k.startsWith('tetrizz-')).sort()")

    def has_waiting(self):
        return self.js("async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.waiting); }")

    def wait(self, js, timeout=15000):
        try:
            self.page.wait_for_function(js, timeout=timeout, polling=200)
            return True
        except Exception:
            return False

    def wait_async(self, js, timeout=15000):
        """Polls an async in-page function until it answers true (wait_for_function would treat the promise itself as true)."""
        for _ in range(timeout // 250):
            try:
                if self.js(js):
                    return True
            except Exception:
                pass  # the page reloaded under the poll; ask again in the new page
            self.page.wait_for_timeout(250)
        return False

    def start_match(self):
        self.js("() => { window.__marker = 1; __h.startSolo('endless'); }")
        return self.wait("() => __h.snap().state === 'playing'", 8000)

    def still_same_page(self):
        return self.js("() => window.__marker === 1")


def main():
    base = pathlib.Path(tempfile.mkdtemp())
    old_dir, new_dir, broken_dir = base / "old", base / "new", base / "broken"
    old_version = json.loads((REPO / "package.json").read_text())["version"]
    build(old_dir)
    build(new_dir, NEW_VERSION)
    shutil.copytree(new_dir, broken_dir)
    broken_chunk = next(p.name for p in (broken_dir / "assets").iterdir() if p.name.startswith("mqtt"))
    results, errors = [], []

    def record(name, ok, detail=""):
        results.append(ok)
        print(("[PASS] " if ok else "[FAIL] ") + name + ((" - " + str(detail)) if detail and not ok else ""))

    site = Site()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--disable-gpu"])

        def fresh_context():
            ctx = browser.new_context(viewport={"width": 1280, "height": 720}, service_workers="allow")
            ctx.add_init_script(INIT)
            return ctx

        # 1: one tab, a match is running when the new version is found
        site.root = old_dir
        ctx = fresh_context()
        tab = Tab(ctx, errors)
        tab.goto(site.url)
        first_caches = tab.caches()
        record("first visit: the running version is the old one and one cache exists",
               tab.label() == "v" + old_version and len(first_caches) == 1, (tab.label(), first_caches))
        site.root = new_dir
        record("a match starts", tab.start_match())
        tab.js("() => __h.wantUpdateCheck()")
        found = tab.wait_async("async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.waiting); }", 10000)
        record("the new version downloads in the background (a waiting worker, a second cache)",
               found and len(tab.caches()) == 2 and first_caches[0] in tab.caches(), tab.caches())
        tab.page.wait_for_timeout(13000)
        record("the match is not interrupted: same page, still playing, no notice, old cache kept",
               tab.still_same_page() and tab.state() == "playing" and tab.has_waiting() and first_caches[0] in tab.caches()
               and not tab.js("() => sessionStorage.getItem('__toasts')"),
               (tab.state(), tab.still_same_page()))
        record("persistent storage was requested once, and the time is remembered",
               tab.js("() => localStorage.getItem('__persist_calls')") == "1" and bool(tab.js("() => localStorage.getItem('tetris_persist_try')")),
               tab.js("() => localStorage.getItem('__persist_calls')"))
        tab.js("() => __h.quitToMenu()")
        reloaded = tab.wait("() => document.getElementById('appVersion').textContent === 'v%s' && !window.__marker" % NEW_VERSION, 20000)
        record("back at the menu the page switches and reloads into the new version", reloaded, tab.label())
        tab.wait("() => navigator.serviceWorker.controller !== null", 8000)
        tab.page.wait_for_timeout(1500)
        record("the old cache is deleted, one cache is left, nothing waits",
               len(tab.caches()) == 1 and first_caches[0] not in tab.caches() and not tab.has_waiting(), tab.caches())
        record("the one-line notice was shown before the reload",
               "Updating TetriZZ…" in json.loads(tab.js("() => sessionStorage.getItem('__toasts') || '[]'")))
        ctx.set_offline(True)
        tab.page.reload(wait_until="load")
        offline_ok = tab.label() == "v" + NEW_VERSION and tab.start_match()
        record("the new version starts and plays offline", offline_ok, tab.label())
        ctx.set_offline(False)
        ctx.close()

        # 2: two tabs; the tab at the menu applies the update, the busy tab keeps its match
        site.root = old_dir
        ctx = fresh_context()
        busy = Tab(ctx, errors)
        busy.goto(site.url)
        busy.start_match()
        site.root = new_dir
        idle = Tab(ctx, errors)
        idle.page.goto(site.url, wait_until="load")
        idle_updated = idle.wait("() => document.getElementById('appVersion').textContent === 'v%s'" % NEW_VERSION, 25000)
        record("the tab at the menu applies the update by itself at launch", idle_updated, idle.label() if idle.page else "")
        busy.page.wait_for_timeout(6000)
        record("the other tab keeps its running match",
               busy.still_same_page() and busy.state() == "playing", (busy.state(), busy.still_same_page()))
        busy.js("() => __h.quitToMenu()")
        busy_updated = busy.wait("() => document.getElementById('appVersion').textContent === 'v%s' && !window.__marker" % NEW_VERSION, 15000)
        record("that tab reloads into the new version once it reaches the menu", busy_updated, busy.label())
        ctx.close()

        # 3: a download that fails changes nothing; the next complete deploy works
        site.root = old_dir
        ctx = fresh_context()
        tab = Tab(ctx, errors)
        tab.goto(site.url)
        tab.js("() => { window.__marker = 1; }")
        before = tab.caches()
        site.root = broken_dir
        site.missing = {"/assets/" + broken_chunk}
        tab.js("() => __h.wantUpdateCheck()")
        tab.page.wait_for_timeout(5000)
        record("a failed download leaves no waiting worker, no extra cache and the old page running",
               not tab.has_waiting() and tab.caches() == before and tab.js("() => window.__marker === 1") and tab.label() == "v" + old_version,
               (tab.caches(), before))
        site.root = new_dir
        site.missing = set()
        tab.js("() => __h.wantUpdateCheck()")
        recovered = tab.wait("() => document.getElementById('appVersion').textContent === 'v%s'" % NEW_VERSION, 25000)
        record("the next attempt with a complete deploy is applied", recovered, tab.label())
        ctx.close()

        # 4: an installed copy of an older build moves to the new one (only with --previous)
        if "--previous" in sys.argv:
            site.root = pathlib.Path(sys.argv[sys.argv.index("--previous") + 1]).resolve()
            ctx = fresh_context()
            tab = Tab(ctx, errors)
            tab.goto(site.url)
            before = tab.caches()
            site.root = new_dir
            tab.page.reload(wait_until="load")
            record("the older copy fetches the new page from the network", tab.label() == "v" + NEW_VERSION, tab.label())
            switched = tab.wait_async("async () => { const k = (await caches.keys()).filter((n) => n.startsWith('tetrizz-')); return k.length === 1 && k[0] !== %s; }" % json.dumps(before[0]), 25000)
            tab.page.wait_for_timeout(2500)
            record("the new worker takes over from the old one and the old cache is deleted",
                   switched and len(tab.caches()) == 1 and before[0] not in tab.caches() and not tab.has_waiting(), (before, tab.caches()))
            ctx.set_offline(True)
            tab.page.reload(wait_until="load")
            record("and the new version plays offline", tab.label() == "v" + NEW_VERSION and tab.start_match(), tab.label())
            ctx.set_offline(False)
            ctx.close()
        browser.close()

    record("no script error on any page", not errors, errors[:3])
    print("temp build folder:", base)
    ok = all(results)
    print("%d/%d checks passed" % (sum(results), len(results)))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
