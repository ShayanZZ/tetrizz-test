/**
 * Pick-one groups (USER/BOT, control device, game mode, tabs, presets): the highlight slides from
 * the old choice to the new one, and the keyboard stays on the pressed button when the press
 * rebuilds it.
 */
import { isReducedMotion } from "../core/config";
import { gameState, setKbFocus } from "../game/game";

const GROUPS =
  ".mp-types, .mp-devs, .vsm-grid, .bvq-chips, .ctrl-tabs, .replay-speeds, .hp-list, .bv-toolbar";
const CHOSEN = ":scope > .on, :scope > .active";
const STATE_CLASSES = ["on", "active", "kb-focus", "tz-arriving"];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const shown = (el: Element) => el.getClientRects().length > 0;

/** The same element can be found again after its parent is rebuilt. */
function selectorOf(el: Element): string {
  const classes = [...el.classList]
    .filter((c) => !STATE_CLASSES.includes(c))
    .map((c) => "." + CSS.escape(c))
    .join("");
  const data = [...el.attributes]
    .filter((a) => a.name.startsWith("data-"))
    .map((a) => `[${a.name}="${CSS.escape(a.value)}"]`)
    .join("");
  return el.tagName.toLowerCase() + classes + data;
}

function locate(el: Element): () => Element | undefined {
  const selector = selectorOf(el);
  const index = [...document.querySelectorAll(selector)].filter(shown).indexOf(el);
  return () => [...document.querySelectorAll(selector)].filter(shown)[index];
}

/** A group is known by what it holds, because the group itself may be replaced. */
function locateGroup(group: Element): () => Element | undefined {
  const name = "." + CSS.escape(group.classList[0] ?? "");
  const slot = group.querySelector("[data-slot]")?.getAttribute("data-slot");
  const all = () =>
    [...document.querySelectorAll(name)].filter(
      (g) =>
        shown(g) &&
        (g.querySelector("[data-slot]")?.getAttribute("data-slot") ?? null) === (slot ?? null),
    );
  const index = all().indexOf(group);
  return () => all()[index];
}

function boxIn(group: Element, el: Element): Box {
  const g = group.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return { x: r.left - g.left, y: r.top - g.top, w: r.width, h: r.height };
}

function slide(group: HTMLElement, from: Box, target: HTMLElement): void {
  group.querySelector(":scope > .tz-slide")?.remove();
  const to = boxIn(group, target);
  if (Math.abs(to.x - from.x) < 2 && Math.abs(to.y - from.y) < 2) return;
  if (getComputedStyle(group).position === "static") group.style.position = "relative";
  const pill = document.createElement("div");
  pill.className = "tz-slide";
  pill.setAttribute("aria-hidden", "true");
  const frame = (b: Box) => ({
    transform: `translate(${b.x}px, ${b.y}px)`,
    width: `${b.w}px`,
    height: `${b.h}px`,
  });
  Object.assign(pill.style, frame(from));
  group.append(pill);
  // The new choice keeps its plain look until the highlight arrives.
  target.classList.add("tz-arriving");
  const run = pill.animate([frame(from), frame(to)], {
    duration: 230,
    easing: "cubic-bezier(0.3, 0.7, 0.2, 1)",
    fill: "forwards",
  });
  const done = () => {
    target.classList.remove("tz-arriving");
    pill.remove();
  };
  run.onfinish = done;
  run.oncancel = done;
}

/** Starts watching presses on the page. Call once. */
export function initSlideSelect(): void {
  document.addEventListener(
    "click",
    (e) => {
      const hit = (e.target as Element | null)?.closest?.("button, .tp-chip");
      if (!hit) return;

      const keyboard =
        hit === gameState.kbFocusEl ||
        (hit === document.activeElement && hit.matches(":focus-visible"));
      const again = keyboard ? locate(hit) : null;

      const group = hit.closest(GROUPS);
      const old = group?.querySelector(CHOSEN);
      const from = group && old ? boxIn(group, old) : null;
      const findGroup = group && from && !isReducedMotion() ? locateGroup(group) : null;

      // After the button's own handler has run and possibly rebuilt the group, and before the
      // next paint. (A microtask would run between this listener and the button's.)
      requestAnimationFrame(() => {
        if (again && !hit.isConnected) {
          const twin = again();
          if (twin) setKbFocus(twin);
        }
        const next = findGroup?.();
        const chosen = next?.querySelector(CHOSEN);
        if (from && next && chosen) slide(next as HTMLElement, from, chosen as HTMLElement);
      });
    },
    true,
  );
}
