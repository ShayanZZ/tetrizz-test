"""The words of `net/online-lobby.ts` (Phase 10e-3e-2), with two real pages and the fake server of
`check_server_room.py` (the own server's wire protocol, hosted by Playwright).

Usage: python3 tests/harness/check_online_lobby_text.py <dist-dir> [en|pseudo]   (real time; multi-file build)

Each language runs the same scenario. English: every text is what the code wrote before the table. Test
language (`pseudo`, every table text changed): every one of them is changed and none of the English is left.

  1. a room with a password: the guest's prompt (text, accessible name, placeholder, JOIN), the red
     "Wrong password!" header after a wrong try
  2. the host's lists: the two headings with their counts, (YOU), the host chip, NOT READY, the tips of the
     transfer and kick buttons, the empty spectators note; READY / READY chip on the guest's side and list
  3. START MATCH with a guest who is not ready: the window names the guest, and a name with markup stays text
  4. CHANGE PASSWORD: the window (a quote in the password stays in the field) and the note after removing it
  5. the host kicks the guest: the window the guest sees
  6. the connection drops: the reconnect panel (title, room line, text) and, after the grace period, the failure
     panel (title, text, note)
"""
import json, pathlib, re, shutil, sys, tempfile
from playwright.sync_api import sync_playwright
from check_relay_handshake import FAKE_MQTT, HOOK, join_room, open_page, serve, to_lobby
from check_server_room import CODE, IN_ROOM, SUBMIT_PROMPT, FakeServer, confirm, wait_for
from lib import GUESTY_ID

TEXT = "(sel) => { const e = document.querySelector(sel); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null; }"
ATTR = "(a) => { const e = document.querySelector(a[0]); return e ? e.getAttribute(a[1]) : null; }"
ALL = "(sel) => [...document.querySelectorAll(sel)].map(e => e.textContent).join(' | ')"


def main(dist, lang):
    work = pathlib.Path(tempfile.mkdtemp())
    root = work / "site"
    shutil.copytree(pathlib.Path(dist).resolve(), root)
    (root / "config.json").write_text(json.dumps({"supabase": None, "server": {"url": "/"}}))
    srv = serve(root)
    url = "http://127.0.0.1:%d/index.html" % srv.server_address[1]
    pseudo = lang == "pseudo"
    results = []

    def record(name, ok, detail=""):
        results.append(ok)
        print(("[PASS] " if ok else "[FAIL] ") + "%s: %s" % (lang, name) + (" - " + str(detail)[:260] if detail else ""))

    def says(text, english):
        """English: the text holds the English words. Test language: it is changed and holds none of them."""
        if text is None:
            return False
        if not pseudo:
            return english in text
        return english not in text and "[" in text and "]" in text

    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--disable-gpu"])
        ctxs = []

        def fresh(fake):
            ctx = browser.new_context(viewport={"width": 1280, "height": 720})
            ctxs.append(ctx)
            ctx.add_init_script(HOOK + FAKE_MQTT + "try{localStorage.setItem('tetris_ipop','9999999999999');localStorage.setItem('tetris_telemetry','off')}catch(e){}")
            ctx.route_web_socket("**/ws", fake.handle)
            return ctx

        def close_all():
            for c in ctxs:
                c.close()
            ctxs.clear()

        def page_for(fake, name):
            page = open_page(fresh(fake), url, name)
            if pseudo:
                page.evaluate("() => __h.i18n.pseudo()")
                page.wait_for_timeout(200)
            to_lobby(page)
            return page

        def room_of_two(fake, password, guest_name="GUESTY"):
            host = page_for(fake, "HOSTY")
            host.evaluate("(p) => { document.getElementById('tglOnlinePwd').click(); document.getElementById('onlineRoomPassword').value = p; document.getElementById('btnCreateRoom').click(); }", password)
            wait_for(host, "() => /^[A-Z]{6}$/.test(((document.getElementById('displayRoomCode') || {}).textContent || '').trim())", 6000)
            code = host.evaluate(CODE).strip()
            guest = page_for(fake, guest_name)
            join_room(guest, code)
            guest.wait_for_selector("#cfPwd", timeout=5000)
            return host, guest, code

        # 1. the password prompt
        fake = FakeServer()
        host, guest, code = room_of_two(fake, 'A"B')
        prompt = guest.evaluate(TEXT, "#cfText")
        record("the prompt names the room and says it is protected", code in prompt and says(prompt, "is protected."), prompt)
        record("the prompt's field has an accessible name and a placeholder", says(guest.evaluate(ATTR, ["#cfPwd", "aria-label"]), "Room password") and says(guest.evaluate(ATTR, ["#cfPwd", "placeholder"]), "PASSWORD"),
               str(guest.evaluate(ATTR, ["#cfPwd", "aria-label"])))
        record("the prompt's button is JOIN", says(guest.evaluate(TEXT, "#cfOk"), "JOIN"), guest.evaluate(TEXT, "#cfOk"))
        guest.evaluate(SUBMIT_PROMPT, "WRONG")
        wait_for(guest, "() => /Wrong|rong/i.test((document.getElementById('cfText') || {}).textContent || '') && !!document.getElementById('cfPwd')", 5000)
        wrong = guest.evaluate(TEXT, "#cfText")
        record("after a wrong try the window opens again with the red header", says(wrong, "Wrong password!") and guest.evaluate("() => !!document.querySelector('#cfText b[style*=\"f5546b\"]')"), wrong)
        guest.evaluate(SUBMIT_PROMPT, 'A"B')
        wait_for(guest, "() => /HOSTY/i.test(document.getElementById('onlinePlayerList').innerText)", 6000)
        wait_for(host, "() => /GUESTY/i.test(document.getElementById('onlinePlayerList').innerText)", 6000)

        # 2. the lists
        players = host.evaluate(TEXT, "#onlinePlayerList")
        record("the host's list: heading with its count, (YOU), the host chip, NOT READY", says(players, "PLAYERS (2/4)") and says(players, "(YOU)") and says(players, "★ HOST") and says(players, "NOT READY"), players)
        record("the spectators heading and its empty note", says(host.evaluate(TEXT, "#onlineSpecList"), "SPECTATORS (0)") and says(host.evaluate(TEXT, "#onlineSpecList"), "No spectators"), host.evaluate(TEXT, "#onlineSpecList"))
        record("the tips of the transfer and kick buttons", says(host.evaluate(ATTR, ["[data-hostxfer]", "title"]), "Transfer host") and says(host.evaluate(ATTR, ["[data-kick]", "title"]), "Kick player"),
               str([host.evaluate(ATTR, ["[data-hostxfer]", "title"]), host.evaluate(ATTR, ["[data-kick]", "title"])]))
        record("START MATCH on the host's button", says(host.evaluate(TEXT, "#btnStartOnlineGame"), "START MATCH"), host.evaluate(TEXT, "#btnStartOnlineGame"))
        record("the guest's own button says READY", says(guest.evaluate(TEXT, "#btnReady"), "READY") and "✓" not in guest.evaluate(TEXT, "#btnReady"), guest.evaluate(TEXT, "#btnReady"))
        # 3. START MATCH with a guest who is not ready
        host.evaluate("() => document.getElementById('btnStartOnlineGame').click()")
        host.wait_for_selector("#cfOk", state="visible", timeout=3000)
        alert = host.evaluate(TEXT, "#cfText")
        record("START MATCH with a guest who is not ready names the guest", "GUESTY" in alert and says(alert, "Waiting for:") and host.evaluate(TEXT, "#cfText b:last-child") == "GUESTY", alert)
        confirm(host)
        guest.evaluate("() => document.getElementById('btnReady').click()")
        wait_for(host, "() => /READY/.test(document.getElementById('onlinePlayerList').textContent) && !/NOT READY|NOT/.test(document.getElementById('onlinePlayerList').textContent.split('GUESTY')[1] || '')", 4000) if not pseudo else host.wait_for_timeout(800)
        record("the guest's button and the host's chip say READY after the click", says(guest.evaluate(TEXT, "#btnReady"), "✓ READY") and says(host.evaluate(TEXT, "#onlinePlayerList"), "✓ READY"),
               str([guest.evaluate(TEXT, "#btnReady"), host.evaluate(TEXT, "#onlinePlayerList")]))
        # a language change redraws the list although nothing in the room changed
        if pseudo:
            host.evaluate("() => __h.i18n.reset()")
            host.wait_for_timeout(200)
            host.evaluate("() => __h.showScreen('online-lobby')")
            host.wait_for_timeout(300)
            record("after English is back the list is written in English again (no stale list)", "PLAYERS (2/4)" in host.evaluate(TEXT, "#onlinePlayerList"), host.evaluate(TEXT, "#onlinePlayerList"))
            host.evaluate("() => __h.i18n.pseudo()")
            host.wait_for_timeout(200)

        # 4. CHANGE PASSWORD
        host.evaluate("() => document.getElementById('btnChangePwd').click()")
        host.wait_for_selector("#cfNewPwd", timeout=3000)
        record("the change-password window: text, name, placeholder, SAVE", says(host.evaluate(TEXT, "#cfText"), "Set a new room password.") and says(host.evaluate(ATTR, ["#cfNewPwd", "aria-label"]), "New room password")
               and says(host.evaluate(ATTR, ["#cfNewPwd", "placeholder"]), "PASSWORD") and says(host.evaluate(TEXT, "#cfOk"), "SAVE"), host.evaluate(TEXT, "#cfText"))
        record("a quote in the room password stays whole in the field", host.evaluate("() => document.getElementById('cfNewPwd').value") == 'A"B', host.evaluate("() => document.getElementById('cfNewPwd').value"))
        host.evaluate("() => { document.getElementById('cfNewPwd').value = ''; document.getElementById('cfOk').click(); }")
        host.wait_for_timeout(200)
        note = host.evaluate(ALL, "[data-editnote]")
        record("removing the password gives the note", says(note, "Password removed"), note)

        # 5. the kick
        host.evaluate("() => document.querySelector('[data-kick]').click()")
        confirm(host)
        wait_for(guest, "() => !(document.getElementById('onlineLobby') || {}).offsetParent", 5000)
        guest.wait_for_timeout(300)
        kicked = guest.evaluate(TEXT, "#cfText")
        record("the kicked guest sees the window", says(kicked, "You were kicked from the room."), kicked)
        record("no page error (host, guest)", not (host.errors + guest.errors), "; ".join(host.errors + guest.errors)[:300])
        close_all()

        # 3b. a name with markup stays text in the window of the start refusal
        if not pseudo:
            fake = FakeServer()
            host, guest, code = room_of_two(fake, "SECRET", guest_name="A<u>B")
            guest.evaluate(SUBMIT_PROMPT, "SECRET")
            wait_for(host, "() => /A.u.B/.test(document.getElementById('onlinePlayerList').textContent)", 6000)
            host.evaluate("() => document.getElementById('btnStartOnlineGame').click()")
            host.wait_for_selector("#cfOk", state="visible", timeout=3000)
            record("a guest name with markup stays text in the window", host.evaluate("() => !document.querySelector('#cfText u')") and "a<u>b" in host.evaluate(TEXT, "#cfText").lower(), host.evaluate(TEXT, "#cfText"))
            close_all()

        # 6. the connection drops
        fake = FakeServer()
        fake.grace_s = 2
        host, guest, code = room_of_two(fake, "SECRET")
        guest.evaluate(SUBMIT_PROMPT, "SECRET")
        wait_for(guest, "() => /HOSTY/i.test(document.getElementById('onlinePlayerList').innerText)", 6000)
        guest.wait_for_timeout(3500)
        fake.down = True
        fake.conns[GUESTY_ID]["ws"].close()
        wait_for(guest, "() => { const r = document.getElementById('onlineReconnecting'); return !!r && r.offsetParent !== null; }", 4000)
        title, sub = guest.evaluate(TEXT, "#rcTitle"), guest.evaluate(TEXT, "#rcSub")
        record("the reconnect panel: title, the room line and the text", says(title, "RECONNECTING…") and code in sub and says(sub, "ROOM") and (says(sub, "Connection lost — trying to get back in…") or says(sub, "Restoring your match")), "%s / %s" % (title, sub))
        failed = wait_for(guest, "() => ((document.getElementById('rcNote') || {}).textContent || '').trim().length > 0", 25000)
        title, sub, note = guest.evaluate(TEXT, "#rcTitle"), guest.evaluate(TEXT, "#rcSub"), guest.evaluate(TEXT, "#rcNote")
        record("the failure panel: title, text and note", failed and says(title, "RECONNECT FAILED") and says(sub, "Could not reach room") and code in sub
               and says(note, "The others may still be connecting — retry in a few seconds."), "%s / %s / %s" % (title, sub, note))
        record("no page error (guest)", not guest.errors, "; ".join(guest.errors)[:300])
        close_all()
        browser.close()

    srv.shutdown()
    print("%s: %d of %d checks passed" % (lang, sum(results), len(results)))
    return all(results)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("usage: check_online_lobby_text.py <dist-dir> [en|pseudo]")
    sys.exit(0 if main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "en") else 1)
