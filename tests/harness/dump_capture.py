"""Records the text of the capture window (Phase 10e-2b-2d): the notes for a missing or unreadable image,
for a screen capture that is not supported, cancelled, waiting for a choice or running (and the note
after its frame froze), for a camera that is not there, for a selection that is missing or too small,
for an area with no blocks, the preview's info line for five generated screenshots (a full board, a
narrow stack, a grey-only board, a stack taller than a short board, an empty picture), the notes after
a board is saved and when there is nothing to save, and what is stored for the saved board.

Usage:
  dump_capture.py <build.html> <out.json> [--pseudo]
      Writes {step: text}. With --pseudo the page shows the test language ("pseudo") first.
  dump_capture.py --compare <before.json> <after.json>
      Prints every step whose text differs. Exit 0 = identical.
Needs the single-file build (the `__h` hook) and Pillow.
"""
import io, json, pathlib, re, sys
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import Game
from dump_ui_html import PROFILE, SCREENS, open_screen

BG = (14, 18, 32)
CELL, OX, OY = 24, 60, 60
COLORS = {"I": (0, 230, 235), "O": (240, 235, 0), "T": (170, 0, 235), "S": (0, 225, 0),
          "Z": (240, 0, 0), "J": (20, 20, 240), "L": (245, 160, 0)}
GREYS = {"I": (205, 205, 205), "O": (160, 160, 160), "T": (120, 120, 120), "S": (230, 230, 230),
         "Z": (95, 95, 95), "J": (140, 140, 140), "L": (185, 185, 185)}
FULL_ROWS = ["...L......", "TT.LLJ.O..", "TTTSSJJOOI", "ZZ.SSJ.OOI", "ZZZSS.JJOI"]
NARROW_ROWS = ["..LL.J..", "..TTJJ..", "..SSZZ.."]  # drawn at columns 2 to 7 only


def make_png(kind):
    im = Image.new("RGB", (360, 620), BG)
    d = ImageDraw.Draw(im)

    def put(col, row, colour):
        d.rectangle([OX + col * CELL + 1, OY + row * CELL + 1, OX + (col + 1) * CELL - 2, OY + (row + 1) * CELL - 2], fill=colour)

    if kind in ("full", "grey"):
        d.rectangle([OX - 2, OY - 2, OX + 10 * CELL + 1, OY + 20 * CELL + 1], outline=(70, 80, 110), width=2)
        palette = GREYS if kind == "grey" else COLORS
        for i, row in enumerate(FULL_ROWS):
            for c, ch in enumerate(row):
                if ch != ".":
                    put(c, 20 - len(FULL_ROWS) + i, palette[ch])
    elif kind == "narrow":
        for i, row in enumerate(NARROW_ROWS):
            for c, ch in enumerate(row):
                if ch != ".":
                    put(c + 0, 17 + i, COLORS[ch])
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return buf.getvalue()


TEXT_JS = "(s)=>{const e=document.querySelector(s); return e ? e.textContent.trim() : null;}"
NOTE_JS = "()=>{const e=document.getElementById('capNote'); return e ? [e.textContent.trim(), e.style.color ? 'error' : ''] : null;}"
INFO_JS = "()=>({info: (document.getElementById('capPrevInfo')||{}).textContent, cols: (document.getElementById('capPcV')||{}).textContent, rows: (document.getElementById('capPrV')||{}).textContent})"
STORED_JS = "()=>{const p=JSON.parse(localStorage.getItem('tetris_practice')||'{}'); return (p.boards||[]).map(b=>[b.name,b.note||'',b.cols,b.vis,b.preset?1:0])}"

STUB_NONE = "()=>{Object.defineProperty(navigator,'mediaDevices',{value:{getDisplayMedia:undefined},configurable:true});}"
STUB_CANCEL = "()=>{Object.defineProperty(navigator,'mediaDevices',{value:{getDisplayMedia:()=>Promise.reject(new Error('cancelled'))},configurable:true});}"
STUB_WAIT = "()=>{Object.defineProperty(navigator,'mediaDevices',{value:{getDisplayMedia:()=>new Promise(()=>{})},configurable:true});}"
STUB_STREAM = """()=>{
  const c=document.createElement('canvas'); c.width=320; c.height=240;
  const x=c.getContext('2d'); x.fillStyle='#223'; x.fillRect(0,0,320,240); x.fillStyle='#e22'; x.fillRect(100,80,60,60);
  setInterval(()=>{x.fillRect(100,80,60,60);},100);
  const s=c.captureStream(15);
  Object.defineProperty(navigator,'mediaDevices',{value:{getDisplayMedia:()=>Promise.resolve(s)},configurable:true});
}"""


def record(target, pseudo):
    out = {}
    with sync_playwright() as pw:
        storage = dict(PROFILE, tetris_ipop="9999999999999", tetris_practice=json.dumps({"boards": [], "boardSel": -1}))
        g = Game(pw, target, virtual_clock=False, storage=storage, seed=5)
        g.run(800)
        assert open_screen(g, SCREENS["practice"]), "practice screen does not open"
        if pseudo:
            g.ev("()=>__h.i18n.pseudo()")
            g.run(150)
        click = lambda sel: g.ev("(s)=>{const e=document.querySelector(s); if(!e) return false; e.click(); return true;}", sel)
        g.ev("()=>document.getElementById('capOpenBtn').click()")
        g.run(500)

        def note(step):
            out[step] = g.ev(NOTE_JS)

        def load(name, body, mime="image/png"):
            g.page.set_input_files("#capFileInput", files=[{"name": name, "mimeType": mime, "buffer": body}])
            g.run(600)

        def drag(x0, y0, x1, y1):
            g.ev("()=>document.getElementById('capCanvas').scrollIntoView({block:'center'})")
            g.run(100)
            l, t, w, h = g.ev("()=>{const r=document.getElementById('capCanvas').getBoundingClientRect(); return [r.left,r.top,r.width,r.height]}")
            g.page.mouse.move(l + w * x0, t + h * y0)
            g.page.mouse.down()
            g.page.mouse.move(l + w * (x0 + x1) / 2, t + h * (y0 + y1) / 2, steps=4)
            g.page.mouse.move(l + w * x1, t + h * y1, steps=4)
            g.page.mouse.up()
            g.run(200)

        def read(step, kind, rect=(0.02, 0.02, 0.98, 0.98)):
            load(kind + ".png", make_png(kind))
            note(step + ": after loading")
            drag(*rect)
            click("#capApplyBtn")
            g.run(500)
            note(step + ": after reading")
            out[step + ": preview"] = g.ev(INFO_JS)

        # an image is needed before anything else
        click("#capApplyBtn")
        g.run(200)
        note("apply with no image")
        load("x.png", b"this is not an image")
        note("unreadable image")

        # screen capture: unsupported, cancelled, waiting, running, frozen
        g.ev(STUB_NONE)
        click("#capScreenBtn")
        g.run(300)
        note("screen: unsupported")
        g.ev(STUB_CANCEL)
        click("#capScreenBtn")
        g.run(300)
        note("screen: cancelled")
        g.ev(STUB_WAIT)
        click("#capScreenBtn")
        g.run(300)
        note("screen: waiting for a choice")
        g.ev(STUB_STREAM)
        click("#capScreenBtn")
        g.run(800)
        note("screen: running")
        g.run(3600)
        note("screen: frozen after 3 s")
        click("#capRetakeBtn")  # starts the screen capture again: stub is still in place
        g.run(800)
        note("screen: retake")
        click("#capCancelLiveBtn")
        g.run(300)

        # image: selection problems
        load("full.png", make_png("full"))
        note("image loaded")
        click("#capApplyBtn")
        g.run(300)
        note("apply with no selection")
        drag(0.5, 0.5, 0.505, 0.504)
        note("selection too small")
        drag(0.02, 0.02, 0.98, 0.98)
        click("#capApplyBtn")
        g.run(500)
        note("after the first read")
        out["first read: preview"] = g.ev(INFO_JS)

        # rows set below the stack: the top rows are cut
        g.ev("()=>{const b=document.getElementById('capPrM'); for(let i=0;i<17;i++) b.click();}")
        g.run(400)
        out["short board: preview"] = g.ev(INFO_JS)

        # a note that the board has no data to save: erase every block, then save
        click("#capPAuto")
        g.run(300)
        click("#capTErase")
        g.ev("()=>document.getElementById('capPrev').scrollIntoView({block:'center'})")
        g.run(100)
        l, t, w, h = g.ev("()=>{const r=document.getElementById('capPrev').getBoundingClientRect(); return [r.left,r.top,r.width,r.height]}")
        # the stack sits in the bottom rows: sweep them left to right and back, with a point per few pixels
        g.page.mouse.move(l + 1, t + h * 0.66)
        g.page.mouse.down()
        passes = 14
        for i in range(passes):
            y = t + h * (0.66 + 0.33 * i / (passes - 1))
            g.page.mouse.move(l + (w - 2 if i % 2 == 0 else 1), y, steps=max(30, int(w / 4)))
        g.page.mouse.up()
        g.run(300)
        out["all erased: preview"] = g.ev(INFO_JS)
        click("#capPrevSave")
        g.run(300)
        note("nothing to save")
        out["nothing to save: stored"] = g.ev(STORED_JS)
        click("#capTPaint")

        # the three readings that give different notes, then a save
        read("narrow stack", "narrow", (0.28, 0.70, 0.72, 0.92))
        # the stack is narrower than a board of 10 columns: it is placed in the middle
        g.ev("()=>{const b=document.getElementById('capPcP'); for(let i=0;i<3;i++) b.click();}")
        g.run(400)
        out["narrow stack, 10 columns: preview"] = g.ev(INFO_JS)
        read("grey board", "grey")
        read("empty picture", "blank")
        read("full board", "full")
        click("#capPrevSave")
        g.run(500)
        note("saved")
        out["saved: stored"] = g.ev(STORED_JS)

        # the camera: no input in the page
        g.ev("()=>{const e=document.getElementById('capCameraInput'); if(e) e.remove();}")
        click("#capCamBtn")
        g.run(300)
        note("camera: not available")
        out["script errors"] = g.errors
        g.close()
    return out


def clean(v):
    return json.loads(re.sub(r"\s+", " ", json.dumps(v)))


def main():
    if len(sys.argv) >= 2 and sys.argv[1] == "--compare":
        a, b = (json.load(open(p)) for p in sys.argv[2:4])
        bad = 0
        for k in sorted(set(a) | set(b)):
            if clean(a.get(k)) != clean(b.get(k)):
                bad += 1
                print("[DIFF] %s\n   before: %s\n   after:  %s" % (k, json.dumps(a.get(k))[:400], json.dumps(b.get(k))[:400]))
        print("capture window: " + ("identical (%d steps)" % len(a) if not bad else "%d steps differ" % bad))
        sys.exit(1 if bad else 0)
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    data = record(sys.argv[1], "--pseudo" in sys.argv)
    json.dump(data, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
    print("wrote %d steps to %s" % (len(data), sys.argv[2]))


if __name__ == "__main__":
    main()
