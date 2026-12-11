"""Records the text of the replay screens (Phase 10e-3c): the empty list and a list of eight saved
replays (title, rounds, buttons and their tooltips), the rename and delete windows, the window asked
when the list is full (SAVE / WATCH ONLY), the four messages about a replay file, the toast when the
browser has no room, the ROUND n choices and banner of a replay with three rounds, and the result
screen's SAVE REPLAY button before and after it is used.

Usage:
  dump_replay_text.py <build.html> <out.json> [--pseudo]
      Writes {step: text}. With --pseudo the page shows the test language ("pseudo") first.
  dump_replay_text.py --compare <before.json> <after.json>
      Prints every step whose text differs. Exit 0 = identical.
Works on any single-file build from 10e-3b on (it uses `__h.text.vs.elements`, `__h.i18n.pseudo`).
"""
import base64, gzip, json, pathlib, sys
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game
from dump_ui_html import PROFILE

REAL = json.loads(PROFILE["tetris_replays"])


def unpack(entry):
    return json.loads(gzip.decompress(base64.b64decode(entry["data"])).decode())


def pack(data):
    return base64.b64encode(gzip.compress(json.dumps(data).encode())).decode()


def station(label, bot):
    return {"label": label, "color": "#4257b8", "bot": bot}


def entry(rid, data, meta, name="", rounds=None):
    d = dict(data, meta=meta)
    if rounds is not None:
        d["rounds"] = rounds
    dur = sum(r["frames"][-1]["t"] for r in d["rounds"] if r["frames"])
    b64 = pack(d)
    return {"id": rid, "name": name, "meta": meta, "gz": 1, "dur": dur, "size": len(b64) * 3 // 4,
            "nR": len(d["rounds"]), "data": b64}


def library():
    """Eight saved replays: both real ones and six made from them with other meta."""
    multi, single = REAL[0], REAL[1]
    multi_data, single_data = unpack(multi), unpack(single)
    three = multi_data["rounds"] * 3
    base = {"date": "2026-11-20T10:30:00.000Z", "cols": 10, "vis": 20}
    rows = [
        multi, single,
        entry("syn-wide", multi_data, dict(base, multi=1, online=1, submode="wide", modeName="4 WIDE", players=4,
              stations=[station("P1", 0), station("B2", 1), station("B3", 1), station("B4", 1)]), rounds=three),
        entry("syn-ultra", multi_data, dict(base, multi=1, online=0, submode="ultra", modeName="ULTRA", players=3,
              stations=[station("P1", 0), station("P2", 0), station("B3", 1)])),
        entry("syn-practice", single_data, dict(base, multi=0, mode="practice", modeName="PRACTICE")),
        entry("syn-unknown", single_data, dict(base, multi=0, mode="marathon", modeName="MARATHON X")),
        entry("syn-named", single_data, dict(base, multi=0, mode="wide", modeName="4 WIDE"), name="My <b>best</b> run"),
        entry("syn-nosub", multi_data, dict(base, multi=1, modeName="BATTLE")),
    ]
    return rows


def file_for(data, compressed=False):
    raw = json.dumps(data).encode()
    return gzip.compress(raw) if compressed else raw


def norm(js_text):
    return " ".join(js_text.split()) if isinstance(js_text, str) else js_text


READ_CONFIRM = """() => {
  const q = (id) => document.getElementById(id);
  const input = document.getElementById('replayNameInput');
  return { open: !q('cfModal').hidden, html: q('cfText').innerHTML, ok: q('cfOk').textContent,
    cancel: q('cfCancel').textContent, okHidden: q('cfOk').hidden, cancelHidden: q('cfCancel').hidden,
    inputLabel: input ? input.getAttribute('aria-label') : null, inputValue: input ? input.value : null };
}"""

READ_LIST = """() => {
  const list = document.querySelector('.replay-list');
  return list ? list.innerHTML.replace(/\\s+/g, ' ').trim() : null;
}"""

OBSERVE = """() => {
  window.__bl = [];
  const seen = new Set();
  for (const b of window.__h.text.vs.elements()) {
    if (!b || seen.has(b)) continue;
    seen.add(b);
    new MutationObserver(() => {
      const t = b.textContent.replace(/\\s+/g, ' ').trim();
      if (t && window.__bl[window.__bl.length - 1] !== t) window.__bl.push(t);
    }).observe(b, { childList: true, characterData: true, subtree: true });
  }
}"""

READ_PLAYBACK = """() => {
  const sel = document.getElementById('replayRoundSel');
  return { state: window.__h.snap().state,
    selectShown: !!sel && sel.style.display !== 'none',
    options: sel ? [...sel.options].map((o) => o.textContent) : [],
    banners: window.__h.text.vs.banners().map((b) => (b || '').replace(/\\s+/g, ' ').trim()),
    log: window.__bl || [] };
}"""


def close_confirm(g):
    g.ev("()=>{const c=document.getElementById('cfCancel'); const o=document.getElementById('cfOk'); (c && !c.hidden ? c : o).click();}")
    g.run(200)


def open_replays(g):
    g.ev("()=>__h.showScreen('replays')")
    g.run(400)


def upload(g, name, payload):
    g.page.set_input_files("#replayFileInput", files=[{"name": name, "mimeType": "application/octet-stream", "buffer": payload}])
    g.run(900)


def new_game(pw, target, storage, pseudo, seed):
    g = Game(pw, target, virtual_clock=False, storage=storage, seed=seed)
    g.run(800)
    if pseudo:
        g.ev("()=>window.__h.i18n.pseudo()")
    return g


def record(target, pseudo=False):
    res = {}
    rows = library()
    with sync_playwright() as pw:
        # an empty list, then the list of eight, the windows of one card
        g = new_game(pw, target, dict(PROFILE, tetris_replays="[]"), pseudo, 11)
        open_replays(g)
        res["list empty"] = g.ev(READ_LIST)
        g.close()

        g = new_game(pw, target, dict(PROFILE, tetris_replays=json.dumps(rows)), pseudo, 12)
        open_replays(g)
        res["list of eight"] = g.ev(READ_LIST)
        g.ev("()=>document.querySelector('[data-replay-edit]').click()")
        g.run(250)
        res["rename window"] = g.ev(READ_CONFIRM)
        close_confirm(g)
        g.ev("()=>document.querySelector('[data-replay-del]').click()")
        g.run(250)
        res["delete window"] = g.ev(READ_CONFIRM)
        close_confirm(g)
        # a file that cannot be written: the download of a card fails
        g.ev("()=>{URL.createObjectURL=()=>{throw new Error('no');};}")
        g.ev("()=>document.querySelector('[data-replay-dl]').click()")
        g.run(900)
        res["export failed"] = g.ev(READ_CONFIRM)
        close_confirm(g)
        if g.errors:
            res["page errors list"] = g.errors
        g.close()

        # the four ways a file can fail, with room in the list
        g = new_game(pw, target, dict(PROFILE, tetris_replays="[]"), pseudo, 13)
        open_replays(g)
        upload(g, "a.tzzreplay", json.dumps({"hello": 1}).encode())
        res["file invalid"] = g.ev(READ_CONFIRM)
        close_confirm(g)
        upload(g, "b.tzzreplay", b"this is not json")
        res["file not json"] = g.ev(READ_CONFIRM)
        close_confirm(g)
        g.ev("()=>{delete window.DecompressionStream;}")
        upload(g, "c.tzzreplay", file_for(unpack(REAL[0]), compressed=True))
        res["file compressed, no support"] = g.ev(READ_CONFIRM)
        close_confirm(g)
        if g.errors:
            res["page errors file"] = g.errors
        g.close()

        # the browser has no room: the first write fails once, the oldest is dropped, a toast says so
        g = new_game(pw, target, dict(PROFILE, tetris_replays=json.dumps(rows[:3])), pseudo, 14)
        open_replays(g)
        g.ev("""()=>{const set=Storage.prototype.setItem; let thrown=false;
          Storage.prototype.setItem=function(k,v){ if(k==='tetris_replays' && !thrown){ thrown=true; throw new Error('quota'); } return set.call(this,k,v); };}""")
        upload(g, "d.tzzreplay", file_for(dict(unpack(REAL[0]), meta=REAL[0]["meta"])))
        res["toast storage full"] = g.ev("()=>{const t=document.getElementById('tzToast'); return t ? t.textContent : null;}")
        g.close()

        # the list is full: a file asks, WATCH ONLY plays it without saving
        twelve = [dict(rows[1], id="seed-%02d" % i, name="") for i in range(12)]
        twelve[-1]["name"] = "OLDEST <i>ONE</i>"
        g = new_game(pw, target, dict(PROFILE, tetris_replays=json.dumps(twelve)), pseudo, 15)
        open_replays(g)
        full = unpack(rows[2])
        full["meta"] = rows[2]["meta"]
        g.ev(OBSERVE)
        upload(g, "e.tzzreplay", file_for(full))
        res["list full window"] = g.ev(READ_CONFIRM)
        g.ev("()=>document.getElementById('cfCancel').click()")
        g.run(1500)
        g.ev(OBSERVE)
        res["watch only: playing, round 1"] = g.ev(READ_PLAYBACK)
        # the second round of the replay: the choice list and the banner of the round
        g.ev("()=>{const s=document.getElementById('replayRoundSel'); s.value='1'; s.dispatchEvent(new Event('change'));}")
        g.run(1500)
        res["watch only: round 2 chosen"] = g.ev(READ_PLAYBACK)
        res["list after watch only"] = len(json.loads(g.ev("()=>localStorage.getItem('tetris_replays')")))
        if g.errors:
            res["page errors full"] = g.errors
        g.close()

        # a finished game: SAVE REPLAY, then SAVED
        g = new_game(pw, target, dict(PROFILE, tetris_replays="[]", tetris_ipop="9999999999999"), pseudo, 16)
        g.ev("()=>__h.startSolo('endless')")
        for _ in range(40):
            if g.ev("()=>__h.snap().state") == "playing":
                break
            g.run(200)
        g.ev("()=>__h.gameOver()")
        g.run(4200)
        label = "()=>{const b=document.getElementById('saveReplayBtn'); const l=b.querySelector('.mm-label'); return {shown: b.offsetParent!==null, label: l && l.textContent, opacity: b.style.opacity};}"
        res["result screen before saving"] = g.ev(label)
        g.ev("()=>document.getElementById('saveReplayBtn').click()")
        g.run(900)
        res["result screen after saving"] = g.ev(label)
        res["saved count"] = len(json.loads(g.ev("()=>localStorage.getItem('tetris_replays')")))
        if g.errors:
            res["page errors result"] = g.errors
        g.close()
    return res


def dump(target, out, pseudo=False):
    res = record(target, pseudo)
    pathlib.Path(out).write_text(json.dumps(res, indent=1, ensure_ascii=False, sort_keys=True))
    print("recorded %d steps" % len(res))


def compare(a, b):
    ra, rb = json.loads(pathlib.Path(a).read_text()), json.loads(pathlib.Path(b).read_text())
    bad = 0
    for key in sorted(set(ra) | set(rb)):
        if ra.get(key) != rb.get(key):
            bad += 1
            print("[DIFF] %s\n   before: %s\n   after:  %s" % (key, json.dumps(ra.get(key), ensure_ascii=False)[:700], json.dumps(rb.get(key), ensure_ascii=False)[:700]))
    print("%d steps, %d differ" % (len(set(ra) | set(rb)), bad))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--pseudo"]
    if len(args) == 3 and args[0] == "--compare":
        compare(args[1], args[2])
    elif len(args) == 2:
        dump(args[0], args[1], "--pseudo" in sys.argv)
    else:
        print(__doc__)
        sys.exit(2)
