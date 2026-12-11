import { describe, expect, it } from "vitest";
import { createMemoryCluster, createReferenceServer } from "@tetrizz/protocol";
import { connect, create, join, last, manualTime } from "../helpers/cluster-play";

const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

describe("a process that stops", () => {
  function setup() {
    const cluster = createMemoryCluster();
    const time = manualTime();
    const servers = [1, 2].map((i) =>
      createReferenceServer({
        backplane: cluster.pod(`pod-${i}`),
        now: time.now,
        later: time.later,
        graceMs: 1000,
        listCooldownMs: 0,
      }),
    );
    return { servers };
  }

  it("ends the pages of other processes that were in its rooms, so they come back and rejoin", async () => {
    const { servers } = setup();
    const host = connect(servers[0]!, "HOST");
    create(host, "ROOM1");
    const guest = connect(servers[1]!, "GUEST");
    await settle();
    join(guest, "room1");
    await settle();
    expect(last(guest.all("joined"))?.room).toBe("ROOM1");
    expect(servers[1]!.links()).toEqual({ remote: 1, attached: 0 });

    servers[0]!.endAttached();
    await settle();

    expect(guest.closed).toBe(true);
    expect(servers[0]!.links()).toEqual({ remote: 0, attached: 0 });
    expect(servers[1]!.links()).toEqual({ remote: 0, attached: 0 });
    // Its own pages are not touched: they belong to the process that is stopping, which ends them.
    expect(host.closed).toBe(false);
  });

  it("does nothing without a bus", () => {
    expect(() => createReferenceServer().endAttached()).not.toThrow();
  });
});
