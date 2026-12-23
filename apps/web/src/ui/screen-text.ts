import { t, tPlain } from "../i18n";

/**
 * The words of the dialogs and notes that the menu screens' click handler (`ui/screens.ts`) opens:
 * the reset and delete questions, the quit, restart and leave questions, and the two notes about
 * the input methods. That handler names the clicked element `t`, which hides the imported `t`, so
 * the words come from here. A question is HTML (what the player typed is escaped by `t`); a button
 * label is plain text. Written when the window opens; a language can only be changed in Options.
 */

/** The OK button of the reset questions. */
export const confirmResetLabel = (): string => tPlain("confirm.reset");
/** The OK button of the question about clearing the scoreboard. */
export const confirmDeleteAllLabel = (): string => tPlain("confirm.deleteAll");
/** The OK button of the question about leaving a room for the main menu. */
export const confirmLeaveLabel = (): string => tPlain("confirm.leave");
/** The OK button of the question about quitting a paused game. */
export const confirmQuitLabel = (): string => tPlain("confirm.quit");
/** The OK button of the question about restarting a paused game. */
export const confirmRestartLabel = (): string => tPlain("confirm.restart");
/** The OK button of the question about deleting a layout preset. */
export const confirmDeleteLabel = (): string => tPlain("common.delete");

/** The message after the options are saved. */
export const settingsSavedNote = (): string => tPlain("options.saved");
/** The message when the last way of controlling the game would be switched off. */
export const keepOneInputNote = (): string => tPlain("controls.keepOneInput");
/** The message when both touch buttons and swipes would be switched off. */
export const keepTouchOrSwipeNote = (): string => tPlain("versus.keepTouchOrSwipe");

/** `name` is the preset's own name, as the player typed it. */
export const touchPresetDeleteQuestion = (name: string): string =>
  t("touch.deleteConfirm", { name });
/** The question asked before the scores are cleared. */
export const clearScoresQuestion = (): string => t("scores.clearConfirm");
/** The question asked before the practice setup is reset. */
export const practiceResetQuestion = (): string => t("practice.resetConfirm");
/** The question asked before the versus setup is reset. */
export const versusResetQuestion = (): string => t("versus.resetConfirm");
/** The question asked before the touch button layout is reset. */
export const touchResetQuestion = (): string => t("controls.resetTouchConfirm");
/** The question asked before leaving for the menu. */
export const leaveToMenuQuestion = (): string => t("confirm.leaveToMenu");
/** The question asked before quitting a game to the menu. */
export const quitToMenuQuestion = (): string => t("confirm.quitToMenu");
/** The question asked before a game is restarted. */
export const restartGameQuestion = (): string => t("confirm.restartGame");

/** The name of an input device as the reset question words it; an id the page does not know is shown as it is. */
export function bindingsResetQuestion(device: string): string {
  const names: Readonly<
    Record<string, "controls.deviceKey" | "controls.deviceMouse" | "controls.devicePad">
  > = {
    key: "controls.deviceKey",
    mouse: "controls.deviceMouse",
    pad: "controls.devicePad",
  };
  const key = Object.hasOwn(names, device) ? names[device] : undefined;
  return t("controls.resetBindingsConfirm", { device: key ? tPlain(key) : device });
}
