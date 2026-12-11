import { describe, expect, it } from "vitest";
import {
  createMemoryBackplane,
  createMemoryCluster,
  createReferenceServer,
  type MemoryCluster,
} from "@tetrizz/protocol";
import {
  connect,
  create,
  expectPlayDidThings,
  expectSamePlay,
  join,
  last,
  manualTime,
  playRandom,
} from "../helpers/cluster-play";

/** Lets every message of the bus and every promise that can settle without outside help settle. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

function setup(pods = 3) {
  const cluster: MemoryCluster = createMemoryCluster();
  const time = manualTime();
  const servers = Array.from({ length: pods }, (_, i) =>
    createReferenceServer({
      backplane: cluster.pod(`pod-${i + 1}`),
      now: time.now,
      later: time.later,
      graceMs: 1000,
      listCooldownMs: 0,
    }),
  );
  return { cluster, time, servers };
}

describe("owner routing across processes", () => {
  it("lets a page on another process join, hear the room and be heard in it", async () => {
    const { servers } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "ROOM1");
    const guest = connect(servers[1]!, "GUEST");
    await settle();
    join(guest, "room1");
    await settle();

    const joined = last(guest.all("joined"));
    expect(joined).toMatchObject({ rid: 2, room: "ROOM1", host: "HOST", isHost: false, seed: 7 });
    expect(last(guest.all("roster"))?.players.map((p) => p.id)).toEqual(["HOST", "GUEST"]);
    expect(last(host.all("roster"))?.players.map((p) => p.id)).toEqual(["HOST", "GUEST"]);

    guest.say({ t: "ev", event: "garbage", payload: 3 });
    host.say({ t: "ev", event: "garbage", payload: 5 });
    await settle();
    expect(last(host.all("ev"))).toMatchObject({ from: "GUEST", event: "garbage", payload: 3 });
    expect(last(guest.all("ev"))).toMatchObject({ from: "HOST", event: "garbage", payload: 5 });

    expect(servers[1]!.links()).toEqual({ remote: 1, attached: 0 });
    expect(servers[0]!.links()).toEqual({ remote: 0, attached: 1 });
    expect(servers[2]!.links()).toEqual({ remote: 0, attached: 0 });
  });

  it("answers a refused join like one process does and leaves no link behind", async () => {
    const { servers, cluster } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "LOCKED", { password: "secret" });
    const guest = connect(servers[1]!, "GUEST");
    await settle();

    // Three joins in a row while the owner is slow to answer: each must meet the outcome of the
    // one before it, as with one process (not be told `busy` because the first is still out).
    cluster.pause();
    join(guest, "LOCKED");
    join(guest, "NOWHERE", {}, 3);
    join(guest, "LOCKED", { password: "wrong" }, 4);
    await settle();
    expect(guest.all("refused")).toEqual([]);
    cluster.resume();
    await settle();
    expect(guest.all("refused").map((m) => [m.rid, m.reason])).toEqual([
      [2, "password"],
      [3, "not-found"],
      [4, "wrong-password"],
    ]);
    expect(servers[1]!.links().remote).toBe(0);
    expect(servers[0]!.links().attached).toBe(0);

    // The page is still free: it can make a room of its own, or join the right way.
    join(guest, "LOCKED", { password: "secret" }, 5);
    await settle();
    expect(last(guest.all("joined"))?.rid).toBe(5);
  });

  it("frees a page the moment it leaves, with no wait for the owner", async () => {
    const { servers } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "ROOM1");
    const guest = connect(servers[1]!, "GUEST");
    await settle();
    join(guest, "ROOM1");
    await settle();

    // Leave and ask for a room of its own in the same breath.
    guest.say({ t: "leave" });
    create(guest, "OWN", {}, 9);
    await settle();
    expect(last(guest.all("created"))).toMatchObject({ rid: 9, room: "OWN" });
    expect(last(host.all("roster"))?.players.map((p) => p.id)).toEqual(["HOST"]);
    expect(servers[1]!.links().remote).toBe(0);
    expect(servers[0]!.links().attached).toBe(0);
    expect(servers[1]!.roomCount()).toBe(1);
  });

  it("carries a kick to a page on another process and frees it", async () => {
    const { servers } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "ROOM1");
    const guest = connect(servers[1]!, "GUEST");
    const other = connect(servers[2]!, "OTHER");
    await settle();
    join(guest, "ROOM1");
    join(other, "ROOM1");
    await settle();

    host.say({ t: "kick", target: "GUEST" });
    await settle();
    expect(guest.all("kicked")).toHaveLength(1);
    expect(guest.closed).toBe(false);
    expect(servers[1]!.links().remote).toBe(0);
    expect(last(other.all("roster"))?.players.map((p) => p.id)).toEqual(["HOST", "OTHER"]);

    create(guest, "OWN", {}, 9);
    await settle();
    expect(last(guest.all("created"))?.room).toBe("OWN");
  });

  it("closes the room for pages on every process and frees their links", async () => {
    const { servers } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "ROOM1");
    const guest = connect(servers[1]!, "GUEST");
    await settle();
    join(guest, "ROOM1");
    await settle();

    host.say({ t: "leave" });
    await settle();
    // The host was the only one with the room; the guest takes it over, so it stays open.
    expect(last(guest.all("host"))?.host).toBe("GUEST");
    expect(servers[0]!.roomCount()).toBe(1);
    guest.say({ t: "leave" });
    await settle();
    expect(servers[0]!.roomCount()).toBe(0);
    expect(servers[1]!.links().remote).toBe(0);
    expect(servers[0]!.links().attached).toBe(0);
  });

  it("holds the seat of a page whose connection dropped and gives it back on another process", async () => {
    const { servers, time } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "ROOM1");
    const guest = connect(servers[1]!, "GUEST");
    await settle();
    join(guest, "ROOM1");
    await settle();

    guest.link.close();
    await settle();
    const away = last(host.all("roster"))?.players.find((p) => p.id === "GUEST");
    expect(away?.state.away).toBe(true);
    expect(servers[1]!.links().remote).toBe(0);

    const again = connect(servers[2]!, "GUEST");
    await settle();
    join(again, "ROOM1");
    await settle();
    expect(last(again.all("joined"))).toMatchObject({ room: "ROOM1", isHost: false });
    expect(
      last(host.all("roster"))?.players.find((p) => p.id === "GUEST")?.state.away,
    ).toBeUndefined();

    // The hold timer of the old seat is gone: waiting changes nothing.
    time.advance(5000);
    await settle();
    expect(last(host.all("roster"))?.players.map((p) => p.id)).toEqual(["HOST", "GUEST"]);
  });

  it("lets a second tab on another process replace the first, wherever the first was", async () => {
    const { servers } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "ROOM1");
    const first = connect(servers[1]!, "GUEST");
    await settle();
    join(first, "ROOM1");
    await settle();

    const second = connect(servers[2]!, "GUEST");
    await settle();
    expect(first.closed).toBe(true);
    expect(second.closed).toBe(false);
    expect(servers[1]!.links().remote).toBe(0);
    expect(servers[0]!.links().attached).toBe(0);

    join(second, "ROOM1");
    await settle();
    expect(last(second.all("joined"))?.room).toBe("ROOM1");
    expect(servers[2]!.links().remote).toBe(1);
  });

  it("releases a seat held on one process when the player asks for another room elsewhere", async () => {
    const { servers } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "ROOM1");
    const guest = connect(servers[1]!, "GUEST");
    await settle();
    join(guest, "ROOM1");
    await settle();
    guest.link.close();
    await settle();
    expect(last(host.all("roster"))?.players).toHaveLength(2);

    // The player comes back on a third process and makes a room: the old seat must go.
    const again = connect(servers[2]!, "GUEST");
    await settle();
    create(again, "ROOM2", {}, 4);
    await settle();
    expect(last(again.all("created"))?.room).toBe("ROOM2");
    expect(last(host.all("roster"))?.players.map((p) => p.id)).toEqual(["HOST"]);
  });

  it("gives one room code to one process and lists every process's public rooms anywhere", async () => {
    const { servers } = setup();
    const a = connect(servers[0]!, "A");
    const b = connect(servers[1]!, "B");
    const c = connect(servers[2]!, "C");
    await settle();
    create(a, "ONE");
    await settle();
    create(b, "ONE", {}, 5);
    create(b, "TWO", {}, 6);
    await settle();
    expect(b.all("refused").map((m) => [m.rid, m.reason])).toEqual([[5, "exists"]]);
    expect(last(b.all("created"))?.room).toBe("TWO");

    c.say({ t: "list", rid: 8 });
    await settle();
    expect(last(c.all("rooms"))).toMatchObject({ rid: 8, total: 2 });
    expect(
      last(c.all("rooms"))
        ?.rooms.map((r) => r.code)
        .sort(),
    ).toEqual(["ONE", "TWO"]);
  });

  it("ends the pages that depended on the bus when messages may have been lost", async () => {
    const { servers, cluster } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "ROOM1");
    const guest = connect(servers[1]!, "GUEST");
    await settle();
    join(guest, "ROOM1");
    await settle();

    cluster.reset("pod-2");
    await settle();
    expect(guest.closed).toBe(true);
    expect(servers[1]!.links().remote).toBe(0);
    expect(servers[0]!.links().attached).toBe(0);
    expect(last(host.all("roster"))?.players.find((p) => p.id === "GUEST")?.state.away).toBe(true);

    // The owner forgetting its links is noticed by the front at the page's next frame.
    const again = connect(servers[1]!, "GUEST");
    await settle();
    join(again, "ROOM1");
    await settle();
    cluster.reset("pod-1");
    again.say({ t: "ev", event: "garbage", payload: 1 });
    await settle();
    expect(again.closed).toBe(true);
    expect(servers[1]!.links().remote).toBe(0);
  });

  it("keeps working without a bus: a room of another process is simply not found", async () => {
    const lonely = createReferenceServer({ backplane: createMemoryBackplane("solo") });
    const page = connect(lonely, "A");
    join(page, "ELSEWHERE");
    expect(last(page.all("refused"))?.reason).toBe("not-found");
    expect(lonely.links()).toEqual({ remote: 0, attached: 0 });
  });
});

/**
 * The strongest test of routing: the same random play, once on one process and once spread over
 * three, must show every player exactly the same frames in the same order.
 */
describe("a cluster behaves like one process", () => {
  const play = (seed: number, pods: number, steps: number) => {
    const { servers, time } = setup(pods);
    return playRandom(seed, steps, { servers, time, settle });
  };

  it.each([1, 2, 3, 4, 5, 6])("shows every player the same frames (seed %i)", async (seed) => {
    const alone = await play(seed, 1, 350);
    const spread = await play(seed, 3, 350);
    expectPlayDidThings(alone);
    expectSamePlay(alone, spread);
  });

  it("leaves no link behind once every page is gone", async () => {
    const { servers } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "ROOM1");
    const pages = [1, 2].map((i) => connect(servers[i]!, `G${i}`));
    await settle();
    for (const page of pages) join(page, "ROOM1");
    await settle();
    for (const page of [...pages, host]) page.link.close();
    await settle();
    for (const server of servers) expect(server.links()).toEqual({ remote: 0, attached: 0 });
  });
});
