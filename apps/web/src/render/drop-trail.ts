// @ts-nocheck
/** The fading streak a hard drop leaves above the landed piece. */
import { isReducedMotion } from "../core/config";
import { themeState } from "./theme";

const MS = 280;
let buf;

/** Records the trail of a hard drop on a board; drops under one row and Reduce Motion leave none. */
export function markDropTrail(bd, cells, x, y, dist, type) {
  bd.dropTrail = null;
  if (dist < 1 || isReducedMotion()) return;
  bd.dropTrail = { cells, x, y, len: Math.min(dist, 6), type, t: performance.now() };
}

/** Draws the board's trail while it is still fading and forgets it afterwards. */
export function drawDropTrail(c, bd, cell) {
  const d = bd.dropTrail;
  if (!d) return;
  const alpha = 1 - (performance.now() - d.t) / MS;
  if (alpha <= 0) {
    bd.dropTrail = null;
    return;
  }
  const tops = new Map();
  for (const [cx, cy] of d.cells) tops.set(cx, Math.min(tops.get(cx) ?? 9, cy));
  const col = (themeState.COL[d.type] || themeState.COL[0]).base;
  const xs = [...tops.keys()],
    left = Math.min(...xs),
    width = (Math.max(...xs) - left + 1) * cell;
  const top = (d.y + Math.min(...tops.values()) - d.len) * cell;
  const scale = c.getTransform().a;
  buf ||= document.createElement("canvas");
  buf.width = Math.ceil(width * scale);
  buf.height = Math.ceil((bd.length * cell - top) * scale);
  const b = buf.getContext("2d");
  b.scale(scale, scale);
  b.beginPath();
  let end = 1;
  // Each column runs down to whatever is below it now, so a line clear leaves no gap.
  for (const cx of xs) {
    let row = Math.max(0, Math.floor(top / cell));
    while (row < bd.length && !bd[row][d.x + cx]) row++;
    b.rect((cx - left) * cell, 0, cell, row * cell - top);
    end = Math.max(end, row * cell - top);
  }
  const g = b.createLinearGradient(0, 0, 0, end);
  g.addColorStop(0, "transparent");
  g.addColorStop(1, col);
  b.fillStyle = g;
  b.fill();
  // One continuous fade across the width: no inner edges.
  const side = b.createLinearGradient(0, 0, width, 0);
  side.addColorStop(0, "transparent");
  side.addColorStop(0.3, "#000");
  side.addColorStop(0.7, "#000");
  side.addColorStop(1, "transparent");
  b.globalCompositeOperation = "destination-in";
  b.fillStyle = side;
  b.fillRect(0, 0, width, end);
  c.save();
  c.globalAlpha = alpha * 0.8;
  c.drawImage(buf, (d.x + left) * cell, top, buf.width / scale, buf.height / scale);
  c.restore();
}
