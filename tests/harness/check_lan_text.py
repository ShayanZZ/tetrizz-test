"""The words of the LAN screens (Phase 10e-3e-3), with real pages. No server is needed: the LAN screens
never leave the page until a peer connection exists.

Usage: python3 tests/harness/check_lan_text.py <dist-dir> [en|pseudo]   (real time; multi-file build)

Each language runs the same scenario. English: every text is what the code wrote before the table. Test
language (`pseudo`, every table text changed): every one of them is changed and none of the English is left.

  1. the LAN screen's start page: title, labels, buttons, the name field's placeholder
  2. HOW TO CONNECT: the heading, the six steps (each names the buttons by their own texts) and BACK
  3. a host panel: title, status line before and after the offer exists, the labels of the code, the buttons,
     the list of connected players (the host's own row with (YOU) and the host chip)
  4. a wrong answer pasted: the status line carries the browser's own error text
  5. leaving the host panel: the confirm window
  6. a guest panel: title, label, JOIN, the status line, a wrong host code, the camera alert
  7. the LAN lobby: the code and password boxes of the Online lobby are hidden whatever the language is
     (they were found by their English words before), the ADD LAN PLAYER button and the tooltip of the code
  8. (English run) a language change while the host panel is open: everything that code wrote changes and
     English comes back exactly
"""
import pathlib, shutil, sys, tempfile
from playwright.sync_api import sync_playwright
from check_relay_handshake import FAKE_MQTT, HOOK, open_page, serve
from check_server_room import confirm, wait_for

TEXT = "(sel) => { const e = document.querySelector(sel); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null; }"
ATTR = "(a) => { const e = document.querySelector(a[0]); return e ? e.getAttribute(a[1]) : null; }"
VISIBLE = "(sel) => { const e = document.querySelector(sel); if (!e) return null; const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden'; }"
CLICK = "(sel) => document.querySelector(sel).click()"
# The title of the screen that holds the Online lobby (the same lookup `net/lan.ts` uses)
TITLE = "() => { const l = document.getElementById('onlineLobby'); const r = l && (l.closest('.screen') || l.closest('.menu-screen') || l.parentElement); const t = r && r.querySelector('.bar-title'); return t ? t.textContent.trim() : null; }"


def main(dist, lang):
    work = pathlib.Path(tempfile.mkdtemp())
    root = work / "site"
    shutil.copytree(pathlib.Path(dist).resolve(), root)
    srv = serve(root)
    url = "http://127.0.0.1:%d/index.html" % srv.server_address[1]
    pseudo = lang == "pseudo"
    results = []

    def record(name, ok, detail=""):
        results.append(ok)
        print(("[PASS] " if ok else "[FAIL] ") + "%s: %s" % (lang, name) + (" - " + str(detail)[:240] if detail else ""))

    def says(text, english):
        """English: the text holds the English words. Test language: it is changed and holds none of them."""
        if text is None:
            return False
        if not pseudo:
            return english in text
        return english not in text and "[" in text and "]" in text

    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--disable-gpu"])

        def new_page(name):
            ctx = browser.new_context(viewport={"width": 1280, "height": 720})
            ctx.add_init_script(HOOK + FAKE_MQTT + "try{localStorage.setItem('tetris_ipop','9999999999999');localStorage.setItem('tetris_telemetry','off')}catch(e){}")
            page = open_page(ctx, url, name)
            if pseudo:
                page.evaluate("() => __h.i18n.pseudo()")
                page.wait_for_timeout(200)
            return ctx, page

        def open_lan(page):
            page.evaluate("() => __h.showScreen('multiplayer')")
            page.wait_for_selector(".mc-lan", state="attached", timeout=5000)
            page.evaluate(CLICK, ".mc-lan")
            page.wait_for_selector("#lanSetupScreen", state="attached", timeout=5000)

        def t(page, sel):
            return page.evaluate(TEXT, sel)

        # ---------------------------------------------------------------- 1. start page
        ctx, host = new_page("HOSTY")
        open_lan(host)
        title = host.evaluate(TITLE)
        record("the screen is titled LAN", title == "LAN" if not pseudo else (title is not None and title != "LAN" and "[" in title) or title == "LAN", title)
        pairs = [
            ("#lanSetupScreen .step .lb", "PLAYER NAME"),
            ("#lanMain .grp-title", "LAN PLAY"),
            ("#btnLanCreate", "CREATE ROOM"),
            ("#btnLanJoin", "JOIN ROOM"),
            ("#btnLanHelp", "HOW TO CONNECT ?"),
        ]
        bad = [(sel, t(host, sel)) for sel, eng in pairs if not says(t(host, sel), eng)]
        record("the start page's labels and buttons", not bad, bad)
        record("the name field's placeholder", says(host.evaluate(ATTR, ["#lanUsername", "placeholder"]), "PLAYER"), host.evaluate(ATTR, ["#lanUsername", "placeholder"]))

        # ---------------------------------------------------------------- 2. help
        host.evaluate(CLICK, "#btnLanHelp")
        steps = t(host, "#lanHelpSteps")
        record("the help heading", says(t(host, "#lanHelp .grp-title"), "HOW TO CONNECT"), t(host, "#lanHelp .grp-title"))
        eng_steps = ["STEP 1 — SAME NETWORK", "same WiFi", "STEP 2 — HOST CREATES", "STEP 3 — GUEST GETS CODE", "answer code", "STEP 5 — HOST CONNECTS", "STEP 6 — PLAY"]
        record("the six steps", all(says(steps, s) for s in eng_steps) if not pseudo else (not any(s in steps for s in eng_steps)), steps[:120])
        names = [t(host, "#btnLanCreate"), t(host, "#btnLanJoin")]
        record("the steps name the buttons by their own texts", all(n in steps for n in names), names)
        record("the help's BACK", says(t(host, "#btnLanHelpBack"), "BACK"), t(host, "#btnLanHelpBack"))
        host.evaluate(CLICK, "#btnLanHelpBack")

        # ---------------------------------------------------------------- 3. host panel
        host.evaluate("() => { const n = document.getElementById('lanUsername'); n.value = 'hosty'; }")
        host.evaluate(CLICK, "#btnLanCreate")
        record("the host panel's title", says(t(host, "#lanTitle"), "HOST LAN ROOM"), t(host, "#lanTitle"))
        waited = wait_for(host, "() => /WAITING FOR PLAYER ANSWER|\\[/.test((document.getElementById('lanStatus') || {}).textContent || '') && document.getElementById('lanCode').value.length > 20", 9000)
        status = t(host, "#lanStatus")
        record("the status line once the offer exists", waited and says(status, "WAITING FOR PLAYER ANSWER"), status)
        pairs = [
            ("#lanActive .step .lb", "STATUS"),
            ("#lanInputLabel", "GET PLAYER ANSWER"),
            ("#btnLanConnect", "CONNECT ANSWER"),
            ("#lanDisplay div[data-i18n='lan.textCode']", "TEXT CODE"),
            ("#btnLanCopy", "COPY CODE"),
            ("#btnLanRegen", "REGENERATE"),
            ("#btnLanDownload", "DOWNLOAD QR"),
            ("#btnLanShare", "SHARE QR"),
            ("#btnLanScan", "SCAN CAMERA"),
            ("#btnLanLoadFile", "READ FROM FILE"),
            ("#lanActive .grp-title[data-i18n='lan.connectedPlayers']", "CONNECTED PLAYERS"),
            ("#btnLanBackSetup", "BACK"),
        ]
        bad = [(sel, t(host, sel)) for sel, eng in pairs if not says(t(host, sel), eng)]
        record("the host panel's labels and buttons", not bad, bad)
        arias = [host.evaluate(ATTR, ["#lanCode", "aria-label"]), host.evaluate(ATTR, ["#lanPaste", "aria-label"]), host.evaluate(ATTR, ["#lanPaste", "placeholder"])]
        record("the code fields' accessible names and placeholder", says(arias[0], "Text code to share") and says(arias[1], "Pasted text code") and says(arias[2], "PASTE CODE HERE"), arias)
        row = t(host, "#lanPlayersList")
        record("the list shows the host with (YOU) and the host chip", "HOSTY" in row and says(row, "(YOU)") and says(row, "★ HOST"), row)

        # ---------------------------------------------------------------- 5. leaving (the panel was opened from the start page)
        host.evaluate(CLICK, "#btnLanBackSetup")
        asked = wait_for(host, "() => { const m = document.getElementById('cfModal'); return m && !m.hidden; }", 2000)
        record("the leave window asks and its button is LEAVE", bool(asked) and says(t(host, "#cfText"), "Leave this LAN room?") and says(t(host, "#cfOk"), "LEAVE"), t(host, "#cfText"))
        host.evaluate("() => { const c = document.getElementById('cfCancel'); if (c) c.click(); }")
        host.wait_for_timeout(200)
        record("CANCEL keeps the host panel", bool(host.evaluate(VISIBLE, "#lanActive")), "")

        # ---------------------------------------------------------------- 4. a wrong answer
        host.evaluate("() => { document.getElementById('lanPaste').value = '***not a code***'; }")
        host.evaluate(CLICK, "#btnLanConnect")
        host.wait_for_timeout(300)
        status = t(host, "#lanStatus")
        record("a wrong answer names the browser's own error", says(status, "INVALID ANSWER CODE:") and len(status) > 24, status)

        # ---------------------------------------------------------------- 7. the LAN lobby (host only has itself)
        host.evaluate(CLICK, "#btnLanGoLobby")
        host.wait_for_timeout(400)
        code_box = host.evaluate("() => { const e = document.getElementById('displayRoomCode'); const b = e && e.closest('.online-lobby-box'); return b ? getComputedStyle(b).display : null; }")
        pwd_box = host.evaluate("() => { const b = document.getElementById('olPwdBox'); return b ? getComputedStyle(b).display : null; }")
        record("the room code and password boxes are hidden in LAN mode", code_box == "none" and pwd_box == "none", [code_box, pwd_box])
        record("ADD LAN PLAYER shows", says(t(host, "#lanAddPlayerBtn"), "ADD LAN PLAYER"), t(host, "#lanAddPlayerBtn"))
        lobby_title = host.evaluate(TITLE)
        record("the lobby's title is LAN", lobby_title == "LAN" or (pseudo and lobby_title is not None and "[" in lobby_title), lobby_title)
        record("the code's tooltip", says(host.evaluate(ATTR, ["#displayRoomCode", "title"]), "Add LAN players"), host.evaluate(ATTR, ["#displayRoomCode", "title"]))

        # ---------------------------------------------------------------- 8. language change while open (English run)
        if not pseudo:
            host.evaluate("() => __h.i18n.pseudo()")
            host.wait_for_timeout(300)
            now = {sel: t(host, sel) for sel in ["#lanTitle", "#lanStatus", "#lanHelpSteps", "#lanPlayersList", "#btnLanConnect", "#lanAddPlayerBtn"]}
            changed = all(v and "[" in v for v in now.values())
            record("a language change rewrites what code wrote", changed, {k: (v or "")[:30] for k, v in now.items()})
            host.evaluate("() => __h.i18n.reset()")
            host.wait_for_timeout(300)
            back = [t(host, "#lanStatus"), t(host, "#btnLanConnect"), t(host, "#lanAddPlayerBtn")]
            record("English comes back exactly", back == ["INVALID ANSWER CODE: " + back[0].split(": ", 1)[-1], "CONNECT ANSWER", "ADD LAN PLAYER"] or (back[1] == "CONNECT ANSWER" and back[2] == "ADD LAN PLAYER" and back[0].startswith("INVALID ANSWER CODE:")), back)
        record("no page error on the host's page", not host.errors, host.errors[:2])
        ctx.close()

        # ---------------------------------------------------------------- 6. guest panel
        ctx, guest = new_page("GUESTY")
        open_lan(guest)
        guest.evaluate(CLICK, "#btnLanJoin")
        pairs = [("#lanTitle", "JOIN LAN ROOM"), ("#lanInputLabel", "GET HOST CODE"), ("#btnLanConnect", "JOIN"), ("#lanStatus", "SCAN/LOAD HOST CODE")]
        bad = [(sel, t(guest, sel)) for sel, eng in pairs if not says(t(guest, sel), eng)]
        record("the guest panel's title, label, button and status", not bad, bad)
        record("the guest's list says nobody is connected", says(t(guest, "#lanPlayersList"), "No players connected yet"), t(guest, "#lanPlayersList"))
        guest.evaluate("() => { document.getElementById('lanPaste').value = '***'; }")
        guest.evaluate(CLICK, "#btnLanConnect")
        guest.wait_for_timeout(300)
        record("a wrong host code", says(t(guest, "#lanStatus"), "INVALID HOST CODE"), t(guest, "#lanStatus"))
        guest.evaluate(CLICK, "#btnLanScan")
        shown = wait_for(guest, "() => { const m = document.getElementById('cfModal'); return m && !m.hidden; }", 4000)
        text = t(guest, "#cfText") if shown else None
        read_file = t(guest, "#btnLanLoadFile")
        record("the camera alert names the READ FROM FILE button by its own text", bool(shown) and read_file in (text or "") and says(text, "Camera not available."), text)
        record("no page error on the guest's page", not guest.errors, guest.errors[:2])
        ctx.close()
        browser.close()

    ok = all(results)
    print("[%s] %s: %d of %d checks" % ("PASS" if ok else "FAIL", lang, sum(results), len(results)))
    srv.shutdown()
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "en"))
