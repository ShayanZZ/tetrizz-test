// @ts-nocheck
import { MOBILE } from "../core/config";
import { ACTIONS, ACTION_MAP, bindingsState } from "../input/bindings";

/** Startup: indexes the actions and resets the state of the controls screen. */

ACTIONS.forEach((a) => {
  ACTION_MAP[a.id] = a;
});

bindingsState.menuView = "main";
bindingsState.ctrlDev = MOBILE.matches ? "touch" : "key";
bindingsState.openOverlayEl = null;
