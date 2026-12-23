// @ts-nocheck
/** Keyboard and mouse wheel input. */
import { fireDown, fireUp } from "../ui/controls";

const wheelTimers = {};

/** Turns a wheel tick into a short press of an action. */
export function wheelPulse(act) {
  fireDown(act);
  clearTimeout(wheelTimers[act]);
  wheelTimers[act] = setTimeout(() => fireUp(act), 140);
}
