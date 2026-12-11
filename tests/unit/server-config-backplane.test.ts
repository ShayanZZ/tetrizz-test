import { describe, expect, it } from "vitest";
import { loadConfig } from "../../apps/server/src/config";

describe("the backplane settings", () => {
  it("run the server alone unless asked otherwise", () => {
    expect(loadConfig({}).config.backplane).toEqual({ kind: "memory" });
    expect(loadConfig({ BACKPLANE: "memory" })).toMatchObject({
      config: { backplane: { kind: "memory" } },
      problems: [],
    });
    expect(loadConfig({ BACKPLANE: "MEMORY" }).problems).toEqual([]);
  });

  it("read the store's address, key prefix and process id", () => {
    const { config, problems } = loadConfig({
      BACKPLANE: "redis",
      REDIS_URL: "rediss://:pw@store.internal:6380/0",
      REDIS_KEY_PREFIX: "tz-prod",
      POD_ID: "tetrizz-0",
    });
    expect(problems).toEqual([]);
    expect(config.backplane).toEqual({
      kind: "redis",
      url: "rediss://:pw@store.internal:6380/0",
      keyPrefix: "tz-prod",
      podId: "tetrizz-0",
    });
  });

  it("name a process by host and something new when no id is given, so a restart never reuses one", () => {
    const first = loadConfig({ BACKPLANE: "redis", REDIS_URL: "redis://127.0.0.1:6379" }).config;
    const second = loadConfig({ BACKPLANE: "redis", REDIS_URL: "redis://127.0.0.1:6379" }).config;
    if (first.backplane.kind !== "redis" || second.backplane.kind !== "redis")
      throw new Error("redis");
    expect(first.backplane.keyPrefix).toBe("tetrizz");
    expect(first.backplane.podId).toMatch(/^[A-Za-z0-9._-]{1,64}$/);
    expect(first.backplane.podId).not.toBe(second.backplane.podId);
  });

  it("list every problem instead of starting wrongly", () => {
    const missing = loadConfig({ BACKPLANE: "redis" }).problems;
    expect(missing).toEqual([expect.stringContaining("REDIS_URL must look like redis://")]);
    for (const url of ["http://store:6379", "store:6379", "redis://", "not a url"])
      expect(loadConfig({ BACKPLANE: "redis", REDIS_URL: url }).problems).toHaveLength(1);

    const bad = loadConfig({
      BACKPLANE: "redis",
      REDIS_URL: "redis://store:6379",
      REDIS_KEY_PREFIX: "has space",
      POD_ID: "bad|id",
    }).problems;
    expect(bad).toHaveLength(2);
    expect(bad.join("\n")).toContain("REDIS_KEY_PREFIX");
    expect(bad.join("\n")).toContain("POD_ID");
    // The prefix is a hash tag: braces would change which keys belong together.
    expect(
      loadConfig({ BACKPLANE: "redis", REDIS_URL: "redis://s:1", REDIS_KEY_PREFIX: "a{b}" })
        .problems,
    ).toHaveLength(1);
    expect(loadConfig({ BACKPLANE: "kafka" }).problems).toEqual([
      expect.stringContaining('BACKPLANE must be memory or redis (got "kafka")'),
    ]);
  });

  it("refuse an address that would be ignored, because rooms would then not be shared", () => {
    const { problems } = loadConfig({ REDIS_URL: "redis://store:6379" });
    expect(problems).toEqual([
      expect.stringContaining("REDIS_URL is set but BACKPLANE is not redis"),
    ]);
  });

  it("do not put the address in a problem", () => {
    const { problems } = loadConfig({
      BACKPLANE: "redis",
      REDIS_URL: "http://:s3cret@store:6379",
    });
    expect(problems.join("\n")).not.toContain("s3cret");
  });
});
