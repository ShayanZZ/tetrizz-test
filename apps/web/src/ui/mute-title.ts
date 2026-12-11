import { game } from "../game/state";
import { onLocaleChange, tPlain } from "../i18n";

/** Sets the sound button's tooltip from the mute state: "Mute" while sound is on, "Unmute" while it is off. */
export function syncMuteTitle(): void {
  const button = document.getElementById("sndBtn");
  if (button) button.title = tPlain(game.muted ? "a11y.unmute" : "a11y.mute");
}

onLocaleChange(syncMuteTitle);
