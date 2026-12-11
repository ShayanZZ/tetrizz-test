/**
 * The language row of Options: a list of the page's languages that applies the choice at once and
 * remembers it on this device. It is built when the page starts and only when there is more than
 * one language to pick from, so a page with English alone shows no language row at all.
 *
 * The row is not a `.step` and not part of the SAVE draft: a language is no more a setting to save
 * than the page's size is. The choice is stored by `setLocale` (`tetris_lang`) and left out of the
 * settings file. The list is the page's drop-down menu (`ui/dropdown.ts`), not a native `<select>`,
 * so it has rounded corners and fades in and out like the other lists of Options.
 */
import { languageChoices, type LanguageChoice } from "../core/i18n";
import {
  applyStatic,
  availableLocales,
  currentLocale,
  onLocaleChange,
  setLocale,
  tPlain,
} from "../i18n";
import { setDropdownSpec, type DropdownSpec } from "./dropdown";
import { toast } from "./toast";

const OPTIONS_SETTINGS = '[data-screen="options"] .settings';

const triggers: HTMLButtonElement[] = [];
let languages: readonly LanguageChoice[] = [];
let loading = false;

/** Shows the language that is showing now on every button, in its own language and direction. */
function syncTriggers(): void {
  const current = languages.find((choice) => choice.id === currentLocale());
  if (!current) return;
  for (const trigger of triggers) {
    trigger.textContent = current.name;
    trigger.lang = current.id;
    trigger.dir = current.dir;
  }
}

/** What the list does with a language the player picks (also what the regression harness calls). */
export async function chooseLanguage(wanted: string): Promise<void> {
  if (loading || wanted === currentLocale()) return;
  loading = true;
  const loaded = await setLocale(wanted, true);
  loading = false;
  syncTriggers();
  if (!loaded) toast(tPlain("options.languageFailed"));
}

const SPEC: DropdownSpec = {
  choices: () =>
    languages.map((choice) => ({
      id: choice.id,
      label: choice.name,
      lang: choice.id,
      dir: choice.dir,
    })),
  value: currentLocale,
  pick: (id) => {
    void chooseLanguage(id);
  },
  name: () => tPlain("options.language"),
};

function buildBlock(index: number): HTMLElement {
  const block = document.createElement("div");
  block.dataset["langBlock"] = "";
  const labelId = `langLabel${index}`;
  const buttonId = `langButton${index}`;
  block.innerHTML =
    `<div class="grp-title" data-i18n="options.languageTitle"></div>` +
    `<div class="lang-row"><span class="lb" id="${labelId}" data-i18n="options.language" ` +
    `data-i18n-attr="title:options.languageTip"></span><span class="ctl">` +
    `<button type="button" class="lang-select dd-trigger" id="${buttonId}" ` +
    `aria-haspopup="listbox" aria-labelledby="${labelId} ${buttonId}"></button></span></div>`;
  applyStatic(block);
  const trigger = block.querySelector<HTMLButtonElement>("button.lang-select");
  if (trigger) {
    setDropdownSpec(trigger, SPEC);
    triggers.push(trigger);
  }
  return block;
}

/**
 * Puts the language row at the top of every Options screen when the page has more than one
 * language. Call it once, after the Options screens have their markup.
 */
export function mountLanguagePicker(): void {
  languages = languageChoices(availableLocales());
  if (languages.length === 0) return;
  document.querySelectorAll<HTMLElement>(OPTIONS_SETTINGS).forEach((settings, index) => {
    settings.prepend(buildBlock(index));
  });
  syncTriggers();
  onLocaleChange(syncTriggers);
}
