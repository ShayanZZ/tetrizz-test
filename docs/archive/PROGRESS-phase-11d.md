# Phase 11d (archived)

## Phase 11d - `!important` cleanup (done)

- 341 -> 256. Removed only where no other rule, keyframe or inline style that can reach the same element would start winning. Only the word was removed; no selector or value changed.
- Verified: computed styles old vs new equal over 32 game states (desktop and phone at 6 sizes, Persian at 4); 76 screenshots equal (2 differed once, both run-to-run noise). The room list, line-clear text and perf overlay used stand-in markup. Not run: `verify.py` goldens, the server-room and lobby harness checks.
- Kept by hand: `.cbl-item.dragging { transition }` (the drag handler writes an inline transition).
- The 256 left are mostly the versus, online and replay layouts. Some are needed (they beat inline styles), others only could not be proven safe. Removing them means reworking selectors; not planned.
- `tests/unit/css-important.test.ts` holds the per-file count. The analysis scripts were throwaway and are not in the repo.
- Seen on the unchanged 11c build here, not investigated: `check_server_room.py` step G8 failed once; `check_online_lobby_text.py` and `check_dropdown.py` failed (run with an element recorder attached).
