// @ts-nocheck
import { VS_DEFAULTS } from "../ui/brand";
import { versusLobbyState } from "../versus/lobby";

/** Startup: sets the versus options to their defaults. */

versusLobbyState.vs = JSON.parse(JSON.stringify(VS_DEFAULTS));
