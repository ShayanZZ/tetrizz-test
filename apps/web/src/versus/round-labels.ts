import { escapeHtml } from "../core/escape";
import { t, tPlain, type MessageKey } from "../i18n";

/**
 * The words of a versus match: the round banners (ROUND 2, ROUND WON), the end of the match
 * (VICTORY, the winner's title, the name of each row of the result screen) and the labels of the
 * stat boxes. Written when they appear; a language can only be changed in Options.
 */

/** Which stat a box shows. The value is worked out in `rounds.ts`; the label comes from here. */
export type VsStatId =
  | "wins"
  | "level"
  | "lines"
  | "maxCombo"
  | "pieces"
  | "pps"
  | "time"
  | "score"
  | "atkSent"
  | "atkRecv"
  | "attackSent"
  | "attackReceived"
  | "apm"
  | "totalAttackSent"
  | "clearTime"
  | "finalScore"
  | "survivalTime";

const STAT_KEYS: Record<VsStatId, MessageKey> = {
  wins: "stat.wins",
  level: "stat.level",
  lines: "stat.lines",
  maxCombo: "stat.maxCombo",
  pieces: "stat.pieces",
  pps: "stat.pps",
  time: "stat.time",
  score: "stat.score",
  atkSent: "stat.atkSent",
  atkRecv: "stat.atkRecv",
  attackSent: "stat.attackSent",
  attackReceived: "stat.attackReceived",
  apm: "stat.apm",
  totalAttackSent: "stat.totalAttackSent",
  clearTime: "stat.clearTime",
  finalScore: "stat.finalScore",
  survivalTime: "stat.survivalTime",
};

/** The label of a stat box. */
export function vsStatLabel(id: VsStatId): string {
  return tPlain(STAT_KEYS[id]);
}

/** `ROUND 3`: the banner at the start of a round and the label of the versus HUD. */
export function roundLabelText(round: number): string {
  return tPlain("round.label", { n: String(round) });
}

/** The banner each board shows when a round ends. */
export function roundResultText(won: boolean): string {
  return tPlain(won ? "round.won" : "round.lost");
}

/** The banner each board keeps when the match is over. */
export function matchResultText(won: boolean): string {
  return tPlain(won ? "match.victory" : "match.defeat");
}

/** The title of the result screen: `P1 WINS`. The name is a name and is never translated. */
export function winnerTitleText(name: string): string {
  return tPlain("match.winnerTitle", { name });
}

/** How a row of the result screen names its player: `plain` is the name alone. */
export type VsRowNameKind = "plain" | "you" | "human" | "bot";

/**
 * The name of a row of the result screen, as HTML (the name is escaped). A bot also names its level.
 */
export function playerRowNameHtml(name: string, kind: VsRowNameKind, level = 0): string {
  switch (kind) {
    case "you":
      return t("match.nameYou", { name });
    case "human":
      return t("match.nameHuman", { name });
    case "bot":
      return t("match.nameBot", { name, level: String(level) });
    default:
      return escapeHtml(name);
  }
}

/** The tooltip of a row of the result screen, escaped for a quoted attribute. */
export function playerRowTip(): string {
  return escapeHtml(tPlain("match.rowTip"));
}
