/**
 * Sets the word gap of Arabic-script languages (Persian first). The stylesheet
 * `styles/33-arabic-word-spacing.css` applies `--arabic-space-fix` to every element; this module
 * gives that property its value, measured on the page, because the right value depends on the
 * font that really draws the space: IBM Plex Mono when its files are there (0.6 em, so the gap
 * is tightened), a system font when they are not (a narrower space, so nothing is changed and the
 * words never touch). Nothing is set for any other language, so an English page is untouched.
 *
 * The measure is repeated when the language changes and whenever a font finishes loading, because
 * the page's fonts arrive after it starts.
 */
import { arabicSpaceFix, usesArabicScript } from "../core/i18n";
import { currentLocale, onLocaleChange } from "../i18n";

const PROPERTY = "--arabic-space-fix";

/**
 * The width of a space in the page's text font, in em: a space between two letters in a hidden
 * span that names the font as the page's own rules do (the family alone, without a generic family
 * after it, which is the worst case), asked of the browser with a range over that one character.
 * The span sets its own `word-spacing: 0`: the stylesheet gives every element the correction, and
 * a span that inherited it would measure the corrected space, not the font's.
 */
function measureSpaceEm(): number {
  const body = document.body;
  if (!body) return 0;
  const probe = document.createElement("span");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:pre;word-spacing:0;font:400 100px "IBM Plex Mono"';
  probe.textContent = "a a";
  body.appendChild(probe);
  try {
    const text = probe.firstChild;
    if (!text) return 0;
    const range = document.createRange();
    range.setStart(text, 1);
    range.setEnd(text, 2);
    return range.getBoundingClientRect().width / 100;
  } finally {
    probe.remove();
  }
}

function apply(): void {
  const root = document.documentElement;
  if (!usesArabicScript(currentLocale())) {
    root.style.removeProperty(PROPERTY);
    return;
  }
  root.style.setProperty(PROPERTY, `${arabicSpaceFix(measureSpaceEm())}em`);
}

/** Starts keeping the word gap right; called once at boot. */
export function startArabicSpace(): void {
  onLocaleChange(apply);
  const fonts = document.fonts;
  if (fonts) {
    fonts.addEventListener("loadingdone", apply);
    void fonts.ready.then(apply);
  }
  apply();
}
