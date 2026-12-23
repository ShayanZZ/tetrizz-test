## Phase 11c - CSS tokens (done)

22 Dec 2026, from `TetriZZ_phase11b4c.zip` ("continue").

- New `apps/web/src/styles/00-tokens.css`: eight accent colours, the two font stacks and a five-step corner radius scale. 175 declarations read them.
- Removed six custom properties nothing read (`--cyan`, `--accLo`, `--purple`, `--glowA`, `--glowB`, `--vig`) and their `@property` rules. The `--cf-text` initial value now equals the dark theme's.
- One rule wrote the display font in lowercase, so the Persian word-spacing test had missed it; it is listed in `33-arabic-word-spacing.css` now.
- Left as literals on purpose: letter spacing (a token would only restate the number), gaps, `rgba()` shades of the accents, font names written without a fallback (adding one would change the page when the font is missing), and inline styles in the script.
- New test `tests/unit/css-tokens.test.ts`: no token value written out again, no token or custom property unread.
- **Next: 11d** (the `!important` cleanup).

### Checked here

- Node 26.15.1. Prettier, ESLint (0 errors, 77 warnings as before), type check.
- `vitest run`: 1211 pass, 37 skipped; the two Redis suites fail to load (not installed here).
- Putting the token values back into the stylesheets gives the old text (before the one spacing-list entry).
- Screenshots of the single-file build before and after: 76 shots, 0 failing. They do not cover every screen.
