/**
 * The lite mode's backup and restore scripts (deploy/helm/tetrizz/files), run for real: the CronJob
 * and the one-off restore pod run exactly these files with `sh`. The databases are made by the
 * server's own code (migrations included), so a backup that comes back holds what the server wrote.
 * The scripts use GNU `find -printf`, as the server image (Debian) has it, so this runs on Linux.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  truncateSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openRepository } from "../../apps/server/src/db";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const BACKUP = join(ROOT, "deploy/helm/tetrizz/files/sqlite-backup.sh");
const RESTORE = join(ROOT, "deploy/helm/tetrizz/files/sqlite-restore.sh");
const TOOL = join(ROOT, "apps/server/tools/sqlite-backup.mjs");
const AT = Date.parse("2026-12-01T00:00:00Z");
const DAY = 86_400;

describe.skipIf(process.platform !== "linux")(
  "SQLite lite mode: backup and restore scripts",
  () => {
    let root = "";
    let data = "";
    let backups = "";
    let db = "";

    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), "tetrizz-lite-"));
      data = join(root, "data");
      backups = join(root, "backups");
      db = join(data, "tetrizz.db");
      mkdirSync(data);
      mkdirSync(backups);
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    const open = (path = db) => openRepository({ driver: "sqlite", path, now: () => AT });

    /** A real database, made by the server, with these players in it; closed again. */
    async function makeDb(players: string[], path = db): Promise<void> {
      const repo = await open(path);
      for (const id of players) await repo.touchPlayer(id, AT);
      await repo.close();
    }

    function sh(script: string, args: string[] = [], env: Record<string, string> = {}) {
      const r = spawnSync("sh", [script, ...args], {
        encoding: "utf8",
        env: {
          PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
          SQLITE_PATH: db,
          BACKUP_DIR: backups,
          BACKUP_TOOL: TOOL,
          ...env,
        },
      });
      return { code: r.status, out: `${r.stdout}${r.stderr}` };
    }

    const copies = (dir: string) =>
      existsSync(join(backups, dir))
        ? readdirSync(join(backups, dir))
            .filter((f) => f.startsWith("tetrizz-"))
            .sort()
        : [];
    const strays = (dir: string) =>
      readdirSync(dir).filter((f) => f.startsWith(".partial-") || f.startsWith(".restore-"));

    /** The players of the database in `path`, read the way the server would. */
    async function playersIn(path: string, ids: string[]): Promise<string[]> {
      const repo = await open(path);
      try {
        const found: string[] = [];
        for (const id of ids) if (await repo.getPlayer(id)) found.push(id);
        return found;
      } finally {
        await repo.close();
      }
    }

    async function oneBackup(): Promise<string> {
      await makeDb(["p-1"]);
      const r = sh(BACKUP);
      expect(r.code, r.out).toBe(0);
      return join(backups, "daily", copies("daily")[0] as string);
    }

    describe("backup", () => {
      it("makes a compressed copy that holds what the server wrote, and leaves nothing half done", async () => {
        const file = await oneBackup();
        expect(copies("daily")).toHaveLength(1);
        expect(copies("daily")[0]).toMatch(/^tetrizz-sqlite-\d{8}-\d{6}\.db\.gz$/);
        expect(strays(backups)).toEqual([]);
        const restored = join(root, "copy.db");
        writeFileSync(restored, gunzipSync(readFileSync(file)));
        expect(await playersIn(restored, ["p-1", "p-2"])).toEqual(["p-1"]);
      });

      it("works while the server has the database open and is writing", async () => {
        const live = await open();
        await live.touchPlayer("p-1", AT);
        const r = sh(BACKUP);
        await live.touchPlayer("p-2", AT);
        await live.close();
        expect(r.code, r.out).toBe(0);
        const restored = join(root, "copy.db");
        writeFileSync(
          restored,
          gunzipSync(readFileSync(join(backups, "daily", copies("daily")[0] as string))),
        );
        expect(await playersIn(restored, ["p-1", "p-2"])).toEqual(["p-1"]);
      });

      it("puts one copy a week in weekly/, and not a second one within seven days", async () => {
        await makeDb(["p-1"]);
        expect(sh(BACKUP).code).toBe(0);
        expect(copies("weekly")).toHaveLength(1);
        // A weekly copy from yesterday is there: no new one. One from eight days ago: a new one.
        const weekly = join(backups, "weekly");
        const fresh = join(weekly, "tetrizz-fake-fresh.db.gz");
        for (const f of copies("weekly")) rmSync(join(weekly, f));
        writeFileSync(fresh, "x");
        expect(sh(BACKUP).code).toBe(0);
        expect(copies("weekly")).toEqual(["tetrizz-fake-fresh.db.gz"]);
        const old = new Date(Date.now() - 8 * DAY * 1000);
        utimesSync(fresh, old, old);
        expect(sh(BACKUP).code).toBe(0);
        expect(copies("weekly")).toHaveLength(2);
      });

      it("keeps the newest copies and removes the older ones", async () => {
        await makeDb(["p-1"]);
        mkdirSync(join(backups, "daily"), { recursive: true });
        for (const [n, days] of [
          ["1", 3],
          ["2", 2],
          ["3", 1],
        ] as const) {
          const f = join(backups, "daily", `tetrizz-fake-${n}.db.gz`);
          writeFileSync(f, "x");
          const t = new Date(Date.now() - days * DAY * 1000);
          utimesSync(f, t, t);
        }
        const r = sh(BACKUP, [], { BACKUP_KEEP_DAILY: "2" });
        expect(r.code, r.out).toBe(0);
        const left = copies("daily");
        expect(left).toHaveLength(2);
        expect(left).toContain("tetrizz-fake-3.db.gz");
        expect(left.some((f) => f.startsWith("tetrizz-sqlite-"))).toBe(true);
      });

      it("fails, and keeps no copy, when the database is damaged", async () => {
        await makeDb(["p-1"]);
        writeFileSync(db, Buffer.alloc(8192, 7));
        const r = sh(BACKUP);
        expect(r.code).not.toBe(0);
        expect(copies("daily")).toEqual([]);
        expect(strays(backups)).toEqual([]);
      });

      it("reads the compressed copy back: a valid gzip stream of something else is not kept", async () => {
        await makeDb(["p-1"]);
        // A gzip that writes a well-formed stream of the wrong content: `gzip -t` passes, only reading the copy back can tell.
        const real = spawnSync("sh", ["-c", "command -v gzip"], { encoding: "utf8" }).stdout.trim();
        const bin = join(root, "bin");
        mkdirSync(bin);
        writeFileSync(
          join(bin, "gzip"),
          `#!/bin/sh\nif [ "$1" = "-c" ]; then echo "not a database" | ${real} -c; else exec ${real} "$@"; fi\n`,
          { mode: 0o755 },
        );
        const r = sh(BACKUP, [], {
          PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH ?? ""}`,
        });
        expect(r.code, r.out).not.toBe(0);
        expect(copies("daily")).toEqual([]);
        expect(strays(backups)).toEqual([]);
      });

      it("fails when there is no database, and on settings that make no sense", async () => {
        expect(sh(BACKUP).code).not.toBe(0);
        await makeDb(["p-1"]);
        expect(sh(BACKUP, [], { BACKUP_KEEP_DAILY: "0" }).code).not.toBe(0);
        expect(sh(BACKUP, [], { BACKUP_KEEP_WEEKLY: "-1" }).code).not.toBe(0);
        expect(sh(BACKUP, [], { BACKUP_TOOL: join(root, "missing.mjs") }).code).not.toBe(0);
        expect(copies("daily")).toEqual([]);
      });

      it("clears the leftovers of a run that was killed", async () => {
        await makeDb(["p-1"]);
        writeFileSync(join(backups, ".partial-20261201-000000.db"), "half");
        expect(sh(BACKUP).code).toBe(0);
        expect(strays(backups)).toEqual([]);
      });
    });

    describe("restore", () => {
      it("puts the backup in place and moves the old database aside with its side files", async () => {
        const file = await oneBackup();
        rmSync(db);
        rmSync(`${db}-wal`, { force: true });
        rmSync(`${db}-shm`, { force: true });
        await makeDb(["p-2"]);
        const r = sh(RESTORE, [file]);
        expect(r.code, r.out).toBe(0);
        expect(await playersIn(db, ["p-1", "p-2"])).toEqual(["p-1"]);
        const aside = readdirSync(data).filter((f) => f.startsWith("before-restore-"));
        expect(aside).toHaveLength(1);
        expect(
          await playersIn(join(data, aside[0] as string, "tetrizz.db"), ["p-1", "p-2"]),
        ).toEqual(["p-2"]);
        expect(strays(data)).toEqual([]);
        expect(existsSync(`${db}-wal`)).toBe(false);
      });

      it("restores onto an empty volume (the cluster was lost)", async () => {
        const file = await oneBackup();
        rmSync(data, { recursive: true });
        mkdirSync(data);
        const r = sh(RESTORE, [file]);
        expect(r.code, r.out).toBe(0);
        expect(await playersIn(db, ["p-1"])).toEqual(["p-1"]);
        expect(readdirSync(data).filter((f) => f.startsWith("before-restore-"))).toEqual([]);
      });

      it("refuses while the server has the database open, and changes nothing", async () => {
        const file = await oneBackup();
        const live = await open();
        await live.touchPlayer("p-2", AT);
        const r = sh(RESTORE, [file]);
        await live.close();
        expect(r.code).not.toBe(0);
        expect(r.out).toContain("in use");
        expect(readdirSync(data).filter((f) => f.startsWith("before-restore-"))).toEqual([]);
        expect(await playersIn(db, ["p-1", "p-2"])).toEqual(["p-1", "p-2"]);
      });

      it("refuses a damaged backup and a file that is not a TetriZZ database, and changes nothing", async () => {
        const good = await oneBackup();
        await makeDb(["p-2"], join(root, "other.db"));
        rmSync(db);
        rmSync(`${db}-wal`, { force: true });
        rmSync(`${db}-shm`, { force: true });
        await makeDb(["p-2"]);

        const truncated = join(root, "truncated.db.gz");
        writeFileSync(truncated, readFileSync(good));
        truncateSync(truncated, Math.floor(statSync(good).size / 2));
        const notDb = join(root, "not-a-db.db.gz");
        writeFileSync(notDb, gzipSync("hello, this is not a database"));
        const noTables = join(root, "no-tables.db.gz");
        const { DatabaseSync } = await import("node:sqlite");
        const empty = new DatabaseSync(join(root, "empty.db"));
        empty.exec("CREATE TABLE unrelated (x INTEGER)");
        empty.close();
        writeFileSync(noTables, gzipSync(readFileSync(join(root, "empty.db"))));

        for (const bad of [truncated, notDb, noTables, join(root, "missing.db.gz")]) {
          const r = sh(RESTORE, [bad]);
          expect(r.code, `${bad}: ${r.out}`).not.toBe(0);
        }
        expect(sh(RESTORE).code).not.toBe(0);
        expect(readdirSync(data).filter((f) => f.startsWith("before-restore-"))).toEqual([]);
        expect(strays(data)).toEqual([]);
        expect(await playersIn(db, ["p-1", "p-2"])).toEqual(["p-2"]);
      });

      it("refuses when the data folder is not there to write", async () => {
        const file = await oneBackup();
        const r = sh(RESTORE, [file], { SQLITE_PATH: join(root, "no-such-folder", "tetrizz.db") });
        expect(r.code).not.toBe(0);
      });
    });

    describe("tools/sqlite-backup.mjs --idle", () => {
      it("fails while another connection has the file open, and passes after it is closed", async () => {
        await makeDb(["p-1"]);
        const live = await open();
        const during = spawnSync(process.execPath, [TOOL, "--idle", db], { encoding: "utf8" });
        await live.close();
        const after = spawnSync(process.execPath, [TOOL, "--idle", db], { encoding: "utf8" });
        expect(during.status).not.toBe(0);
        expect(after.status).toBe(0);
        expect(readdirSync(data).sort()).toEqual(["tetrizz.db"]);
      });
    });
  },
);
