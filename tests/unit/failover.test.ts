import { describe, expect, it } from "vitest";
import {
  createMemoryBackplane,
  createMemoryCluster,
  createReferenceServer,
  type MemoryCluster,
} from "@tetrizz/protocol";
import { connect, create, join, last, manualTime } from "../helpers/cluster-play";
import { failoverContract } from "../helpers/failover-contract";
import { player } from "../helpers/identity";

const idOf = (name: string): string => player(name).id;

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

/** HOST on pod-1 makes a locked, public room; GUEST on pod-2 joins it; the host changes the rules. */
async function roomOfTwo() {
  const fabric = setup();
  const [one, two] = fabric.servers as [
    (typeof fabric.servers)[number],
    (typeof fabric.servers)[number],
  ];
  const host = connect(one, "HOST");
  create(host, "ROOM1", { password: "secret" });
  const guest = connect(two, "GUEST");
  await settle();
  join(guest, "room1", { password: "secret" });
  await settle();
  host.say({
    t: "settings",
    settings: { submode: "endless", seed: 7, rows: 9 },
    password: "newpw",
  });
  guest.say({ t: "state", state: { ready: true } });
  await settle();
  expect(last(guest.all("roster"))?.players.map((p) => p.id)).toEqual(["HOST", "GUEST"]);
  return { ...fabric, one, two, three: fabric.servers[2]!, host, guest };
}

describe("a process that stops", () => {
  it("has its rooms adopted from their snapshots, and its players take their seats back", async () => {
    const { cluster, one, two, three, host, guest } = await roomOfTwo();

    cluster.kill("pod-1");
    // The third process looks first: it takes the room; the second one only lets go of the guest.
    const adopting = await three.sweep();
    expect(adopting).toEqual({ adopted: 1, linksEnded: 0, attachedEnded: 0 });
    const letting = await two.sweep();
    expect(letting).toEqual({ adopted: 0, linksEnded: 1, attachedEnded: 0 });
    await settle();

    expect(three.roomCount()).toBe(1);
    expect(three.failoverStats().adopted).toBe(1);
    expect(two.failoverStats().linksEnded).toBe(1);
    expect(guest.closed).toBe(true);
    // Both seats are held, the host's among them, and the room is not listed with nobody in it.
    expect(three.seatsOf("ROOM1")?.map((s) => [s.id, s.state.away])).toEqual([
      [idOf("HOST"), true],
      [idOf("GUEST"), true],
    ]);
    expect(three.seatsOf("ROOM1")?.find((s) => s.id === idOf("GUEST"))?.state.ready).toBe(true);
    expect(three.publicRooms().rooms).toEqual([]);
    expect(await cluster.pod("pod-2").findRoom("ROOM1")).toMatchObject({ owner: "pod-3" });
    void one;
    void host;

    // The pages reconnect (to whichever process they reach) and join again.
    const guest2 = connect(two, "GUEST");
    const host2 = connect(two, "HOST");
    await settle();
    // The password is the one the host set last, and a seat that was held needs no password.
    join(host2, "ROOM1", { password: "" });
    await settle();
    expect(last(host2.all("joined"))).toMatchObject({
      room: "ROOM1",
      host: "HOST",
      isHost: true,
      seed: 7,
      settings: { submode: "endless", seed: 7, rows: 9 },
    });
    join(guest2, "ROOM1", { password: "newpw" });
    await settle();
    expect(last(guest2.all("joined"))).toMatchObject({
      room: "ROOM1",
      host: "HOST",
      isHost: false,
    });
    expect(last(guest2.all("roster"))?.players.map((p) => [p.id, p.state.away])).toEqual([
      ["HOST", undefined],
      ["GUEST", undefined],
    ]);

    // The room works as before, across processes.
    host2.say({ t: "ev", event: "garbage", payload: 4 });
    await settle();
    expect(last(guest2.all("ev"))).toMatchObject({ from: "HOST", event: "garbage", payload: 4 });
    expect(two.links()).toEqual({ remote: 2, attached: 0 });
    expect(three.links()).toEqual({ remote: 0, attached: 2 });
  });

  it("keeps the password: a stranger is asked for it, with the old one refused", async () => {
    const { cluster, two, three } = await roomOfTwo();
    cluster.kill("pod-1");
    await three.sweep();
    const stranger = connect(two, "STRANGER");
    await settle();
    join(stranger, "ROOM1", { password: "secret" });
    await settle();
    expect(last(stranger.all("refused"))).toMatchObject({ reason: "wrong-password" });
    join(stranger, "ROOM1", { password: "newpw" }, 3);
    await settle();
    expect(last(stranger.all("joined"))).toMatchObject({ room: "ROOM1" });
  });

  it("is noticed by the first page that asks for its room, before any sweep", async () => {
    const { cluster, two, three, guest } = await roomOfTwo();
    cluster.kill("pod-1");
    // The guest's page was linked to the dead process; its front ends the page at the next sweep,
    // but a page that joins now meets the stopped owner on the way and adopts the room itself.
    const other = connect(three, "OTHER");
    await settle();
    join(other, "ROOM1", { password: "newpw" });
    await settle();
    expect(last(other.all("joined"))).toMatchObject({ room: "ROOM1", host: "HOST" });
    expect(three.roomCount()).toBe(1);
    expect(three.failoverStats().adopted).toBe(1);
    // Nobody else adopts it again.
    expect(await two.sweep()).toMatchObject({ adopted: 0 });
    expect(await three.sweep()).toMatchObject({ adopted: 0 });
    void guest;
  });

  it("lets the grace period decide: seats nobody takes back go, and the code is free again", async () => {
    const { cluster, time, two, three } = await roomOfTwo();
    cluster.kill("pod-1");
    await three.sweep();
    expect(await cluster.pod("pod-2").findRoom("ROOM1")).not.toBeNull();
    time.advance(1000);
    await settle();
    expect(three.roomCount()).toBe(0);
    expect(await cluster.pod("pod-2").findRoom("ROOM1")).toBeNull();
    // The code can be made again, on any process.
    const again = connect(two, "NEWHOST");
    create(again, "ROOM1");
    await settle();
    expect(last(again.all("created"))).toMatchObject({ room: "ROOM1" });
  });

  it("hands the seat of a page that was linked through a stopped front to nobody, and holds it", async () => {
    const { cluster, one, two } = await roomOfTwo();
    cluster.kill("pod-2");
    expect(await one.sweep()).toEqual({ adopted: 0, linksEnded: 0, attachedEnded: 1 });
    expect(one.links()).toEqual({ remote: 0, attached: 0 });
    expect(one.seatsOf("ROOM1")?.map((s) => [s.id, s.state.away])).toEqual([
      [idOf("HOST"), undefined],
      [idOf("GUEST"), true],
    ]);
    void two;
  });

  it("ends a join that waits for a stopped owner instead of leaving the page waiting", async () => {
    const { cluster, servers } = setup();
    const owner = connect(servers[0]!, "HOST");
    create(owner, "ROOM2");
    const guest = connect(servers[1]!, "GUEST");
    await settle();
    cluster.pause();
    join(guest, "ROOM2");
    await settle();
    expect(servers[1]!.links().remote).toBe(1);
    cluster.kill("pod-1");
    cluster.resume();
    await settle();
    expect(guest.closed).toBe(false);
    expect((await servers[1]!.sweep()).linksEnded).toBe(1);
    expect(guest.closed).toBe(true);
    expect(servers[1]!.links().remote).toBe(0);
  });
});

describe("a process that was only paused", () => {
  it("finds that its room was adopted, and ends it without touching the new owner's", async () => {
    const { cluster, one, three, host } = await roomOfTwo();
    cluster.kill("pod-1");
    await three.sweep();
    expect(three.roomCount()).toBe(1);

    cluster.revive("pod-1");
    await settle();
    expect(one.roomCount()).toBe(0);
    expect(one.failoverStats().abandoned).toBe(1);
    expect(host.closed).toBe(true);
    // The room is where the adopting process put it.
    expect(three.roomCount()).toBe(1);
    expect(await cluster.pod("pod-1").findRoom("ROOM1")).toMatchObject({ owner: "pod-3" });
    expect(three.seatsOf("ROOM1")).toHaveLength(2);
  });

  it("finds out at its next change if nothing told it before", async () => {
    const { cluster, one, three, host } = await roomOfTwo();
    cluster.kill("pod-1");
    await three.sweep();
    expect(one.roomCount()).toBe(1);
    host.say({ t: "state", state: { ready: true } });
    expect(one.roomCount()).toBe(0);
    expect(host.closed).toBe(true);
    expect(three.roomCount()).toBe(1);
  });

  it("does not lose a room that nobody adopted", async () => {
    const { cluster, one, two, host } = await roomOfTwo();
    cluster.kill("pod-1");
    cluster.revive("pod-1");
    await settle();
    expect(await two.sweep()).toEqual({ adopted: 0, linksEnded: 0, attachedEnded: 0 });
    expect(one.roomCount()).toBe(1);
    expect(host.closed).toBe(false);
  });
});

describe("one process alone", () => {
  it("has nothing to sweep and nothing to adopt", async () => {
    const server = createReferenceServer({ backplane: createMemoryBackplane("solo") });
    expect(await server.sweep()).toEqual({ adopted: 0, linksEnded: 0, attachedEnded: 0 });
    expect(server.failoverStats()).toEqual({ adopted: 0, abandoned: 0, linksEnded: 0 });
  });
});

failoverContract("the in-process cluster", () => {
  const cluster = createMemoryCluster();
  return { pod: (id) => cluster.pod(id), pause: (id) => cluster.kill(id) };
});
