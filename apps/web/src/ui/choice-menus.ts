// @ts-nocheck
/**
 * Which settings open a drop-down menu, and what each menu offers. A settings button is a menu
 * button when it has the class `dd-trigger`; {@link choiceMenuFor} reads its `data-` attribute
 * (the same one `syncToggles` and the old click handler used) and returns the list for it.
 *
 * The list is built when the menu opens, so every label follows the language and every
 * availability (the gestures another gesture already uses, the flat block shape without Path2D, a
 * backend that is not configured) is the one of that moment.
 */
import {
  BLOCK_FINISHES,
  BLOCK_SHAPES,
  HAS_PATH2D,
  MOTION_MODES,
  configState,
} from "../core/config";
import { COLOR_THEMES } from "../render/theme";
import { GESTURE_ACTS, game } from "../game/state";
import { gestureTaken, setGesture } from "../engine/engine";
import { backendChoices, effectiveBackendChoice } from "../net/backend-choice";
import { netConfig } from "../net/net-config";
import { bindingsState } from "../input/bindings";
import { tPlain } from "../i18n";
import {
  TARGET_OPTS,
  clampVs,
  mpComputeU,
  refreshVs,
  saveVs,
  versusLobbyState,
} from "../versus/lobby";
import { targetLabelText } from "../versus/lobby-labels";
import type { DropdownChoice, DropdownSpec } from "./dropdown";
import {
  backendLabel,
  finishLabel,
  ghostLabel,
  gestureLabel,
  motionLabel,
  colorThemeLabel,
  shapeLabel,
} from "./option-labels";
import {
  setBlockShape,
  setBlockStyle,
  setColorTheme,
  setGhostMode,
  setMotionMode,
  setOnlineBackend,
} from "./settings";

const GHOST_MODES = ["off", "gray", "color"];

/** The name of the setting a menu button belongs to: the text of its row's label. */
function rowName(trigger: HTMLElement): string {
  return trigger.closest(".step")?.querySelector(".lb")?.textContent?.trim() ?? "";
}

function plain(
  trigger: HTMLElement,
  ids: () => readonly string[],
  label: (id: string) => string,
  value: () => string,
  pick: (id: string) => void,
): DropdownSpec {
  return {
    choices: () => ids().map((id) => ({ id, label: label(id) })),
    value,
    pick,
    name: () => rowName(trigger),
  };
}

function gestureSpec(trigger: HTMLElement, key: string): DropdownSpec {
  return {
    choices: (): DropdownChoice[] =>
      (GESTURE_ACTS[key as keyof typeof GESTURE_ACTS] ?? []).map((id: string) => {
        const taken = gestureTaken(key, id);
        return {
          id,
          label: gestureLabel(id),
          disabled: taken,
          ...(taken ? { title: tPlain("gesture.taken") } : {}),
        };
      }),
    value: () => game.gestures[key] ?? "none",
    pick: (id) => setGesture(key, id),
    name: () => rowName(trigger),
  };
}

function targetSpec(trigger: HTMLElement): DropdownSpec {
  return plain(
    trigger,
    () => TARGET_OPTS,
    targetLabelText,
    () => versusLobbyState.vs.target,
    (id) => {
      versusLobbyState.vs.target = id;
      clampVs();
      saveVs();
      refreshVs();
      if (versusLobbyState.vsActive !== undefined && versusLobbyState.vsActive) mpComputeU();
    },
  );
}

/** The menu of a settings button, or null when the button is not a menu button. */
export function choiceMenuFor(trigger: HTMLElement): DropdownSpec | null {
  const d = trigger.dataset;
  if (d["blockshape"] !== undefined)
    return plain(
      trigger,
      () => BLOCK_SHAPES.filter((id: string) => HAS_PATH2D || id !== "flat"),
      shapeLabel,
      () => configState.blockShape,
      setBlockShape,
    );
  if (d["blockstyle"] !== undefined)
    return plain(
      trigger,
      () => BLOCK_FINISHES,
      finishLabel,
      () => configState.blockStyle,
      setBlockStyle,
    );
  if (d["colortheme"] !== undefined)
    return plain(
      trigger,
      () => COLOR_THEMES,
      colorThemeLabel,
      () => configState.colorTheme,
      setColorTheme,
    );
  if (d["ghost"] !== undefined)
    return plain(
      trigger,
      () => GHOST_MODES,
      ghostLabel,
      () => bindingsState.ghostMode,
      setGhostMode,
    );
  if (d["motion"] !== undefined)
    return plain(
      trigger,
      () => MOTION_MODES,
      motionLabel,
      () => configState.motion,
      setMotionMode,
    );
  if (d["netbackend"] !== undefined)
    return plain(
      trigger,
      () => backendChoices(netConfig.current),
      backendLabel,
      () => effectiveBackendChoice(netConfig.current, configState.onlineBackend),
      setOnlineBackend,
    );
  if (d["gesture"] !== undefined) return gestureSpec(trigger, d["gesture"]);
  if (d["vtgl"] === "target") return targetSpec(trigger);
  return null;
}
