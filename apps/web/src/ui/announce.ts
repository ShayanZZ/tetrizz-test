/**
 * Messages for screen readers. Two hidden live regions are in `index.html` from the start (a
 * region that appears together with its text is often not read): `#srPolite` waits for the
 * reader to finish speaking, `#srAlert` interrupts. Anything the player sees as a toast, and the
 * windows that open without taking the focus, are announced here.
 */

/** Gap between emptying a region and filling it again, so the same sentence is read again. */
const REFILL_MS = 60;

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Sets `message` in the polite region (or the alert region when `urgent`). The region is emptied
 * first and filled after a moment, which makes a screen reader read an identical message again.
 * Does nothing when the region is missing (a build without the page's markup).
 */
export function announce(message: string, urgent = false): void {
  const id = urgent ? "srAlert" : "srPolite";
  const region = document.getElementById(id);
  const text = message.replace(/\s+/g, " ").trim();
  if (!region || !text) return;
  region.textContent = "";
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => {
      region.textContent = text;
    }, REFILL_MS),
  );
}
