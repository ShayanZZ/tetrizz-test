import { initLocale } from "./index";

/**
 * Imported first by `main.ts`, so the marked text is in the page before any other module reads
 * or measures it. English is filled in at once, synchronously; another saved or browser language
 * follows when its file has loaded.
 */
void initLocale();
