/**
 * The text-presentation mark. Written after an arrow (`▲` + `VS`) it keeps a phone from drawing the
 * arrow as a coloured emoji. It has no imports so a pure module can use it without pulling in the
 * page (`core/config.ts` re-exports it for the files that always had it from there).
 */
export const VS = "\uFE0E";
