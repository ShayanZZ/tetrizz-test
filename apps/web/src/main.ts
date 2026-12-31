// @ts-nocheck
/**
 * The page's entry module. It only imports, and the order of the imports is the order in which the
 * page starts up.
 */
import "./i18n/boot";
import "./core/config";
import "./core/events";
import "./render/theme";
import "./input/bindings";
import "./game/state";
import "./engine/engine";
import "./ui/layout";
import "./render/render";
import "./game/game";
import "./ui/menus";
import "./ui/settings";
import "./practice/practice";
import "./practice/capture";
import "./practice/board-library";
import "./practice/fumen";
import "./practice/snapshot";
import "./ui/controls";
import "./ui/screens";
import "./ui/brand";
import "./versus/lobby";
import "./versus/garbage";
import "./versus/stations";
import "./bot/bot-control";
import "./versus/rounds";
import "./input/keyboard";
import "./input/gamepad";
import "./input/touch";
import "./net/online-session";
import "./net/lan";
import "./net/relay";
import "./net/online-lobby";
import "./net/online-sync";
import "./replay/replay";
import "./ui/install";
import "./boot/00-config";
import "./boot/03-theme";
import "./boot/04-bindings";
import "./boot/05-game-state";
import "./boot/07-layout";
import "./boot/08-render";
import "./boot/09-game";
import "./boot/13-capture";
import "./boot/14-board-library";
import "./boot/16-snapshot";
import "./boot/18-screens";
import "./boot/20-versus-lobby";
import "./boot/24-bot-control";
import "./boot/26-rounds";
import "./boot/27-keyboard";
import "./boot/29-touch";
import "./boot/30-online-session";
import "./boot/33-online-lobby";
import "./boot/34-online-sync";
import "./boot/35-replay";
import "./boot/36-install";
import "./boot/36-public-rooms";
import "./boot/37-telemetry";
import "./boot/38-update";
import "./boot/39-persistent-storage";
import "./boot/40-a11y";
import "./boot/41-arabic-space";
import { showAppVersion } from "./core/version";
import { initSlideSelect } from "./ui/slide-select";
import { installHarnessHook } from "./testing/harness-hook";
import { initPerfOverlay } from "./ui/perf-overlay";

import "./audio/music";

showAppVersion();
initPerfOverlay();
installHarnessHook();
initSlideSelect();
// Everything is wired up: the game behind the menu may now be painted.
document.body.classList.remove("booting");
