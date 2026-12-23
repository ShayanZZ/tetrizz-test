// @ts-nocheck
import { clock } from "../core/clock";
import { onlineLobbyState } from "../net/online-lobby";

/** Startup: records the first moment of user activity for the online lobby. */

onlineLobbyState._userActT = clock.now();
