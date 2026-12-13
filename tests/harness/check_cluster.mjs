// A player's view of deploy/compose/compose.cluster.yaml, through the front door. check_stack.sh runs it in the
// server's image (for the "ws" package) and stops the server that holds the room while it waits.
//
//   node check_cluster.mjs http://127.0.0.1:18080 [servers to lose]
//
// It makes a public room with a host and a guest, then, for each server to lose: prints "HOLDING n"
// and waits for the host's socket to close, takes both seats again as the page does (silence or a
// closed socket: try again; a refusal: failure) and plays on. Prints "DONE" and exits 0.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(`${process.cwd()}/`);
const { WebSocket } = require("ws");

const site = new URL(process.argv[2] ?? "http://127.0.0.1");
const losses = Number(process.argv[3] ?? "0");
const socketUrl = `${site.protocol === "https:" ? "wss" : "ws"}://${site.host}/ws`;
const room = process.env.CLUSTER_ROOM ?? "CLUSTER";

// As playerIdFromKey() in packages/protocol/src/identity.ts; the server refuses any other id.
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const player = (name) => {
  const key = sha256(`cluster-check:${room}:${name}`);
  return { name, key, id: sha256(`tetrizz-player-id-v1:${key}`).slice(0, 32) };
};

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(why) {
  console.error(`FAIL: ${why}`);
  process.exit(1);
}

/** One connection, greeted; its frames collect in `inbox`. */
function connect(who) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(socketUrl, { origin: site.origin });
    const client = { ws, who, inbox: [], closed: false };
    client.send = (message) => ws.send(JSON.stringify(message));
    /** The first frame that passes `where`, or null when the socket closes or time runs out. */
    client.next = async (where, ms = 8000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const at = client.inbox.findIndex(where);
        if (at >= 0) return client.inbox.splice(at, 1)[0];
        if (client.closed) return null;
        await pause(20);
      }
      return null;
    };
    ws.on("message", (data) => client.inbox.push(JSON.parse(String(data))));
    ws.on("close", () => (client.closed = true));
    ws.on("error", (error) => reject(error));
    ws.on("open", async () => {
      const { id, key, name } = who;
      client.send({ t: "hello", v: 1, app: "cluster-check", id, key, name });
      if (await client.next((m) => m.t === "welcome")) resolve(client);
      else reject(new Error("no welcome"));
    });
  });
}

/** Joins until seated, for at most `ms`. */
async function takeSeat(who, ms = 30_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const client = await connect(who);
      client.send({ t: "join", rid: 2, room, name: who.name, password: "" });
      const answer = await client.next((m) => m.t === "joined" || m.t === "refused");
      if (answer?.t === "joined") return [client, answer];
      if (answer) fail(`${who.name} was refused: ${answer.reason}`);
      client.ws.terminate();
    } catch (error) {
      console.log(`  ${who.name}: ${error.message}; trying again`);
    }
    await pause(1000);
  }
  return fail(`${who.name} did not get a seat within ${ms / 1000} s`);
}

async function relay(from, to, payload) {
  from.send({ t: "ev", event: "garbage", payload });
  const got = await to.next((m) => m.t === "ev" && m.from === from.who.id);
  if (got?.payload !== payload)
    fail(`${from.who.name} -> ${to.who.name} did not arrive: ${JSON.stringify(to.inbox)} from ${from.who.id}`);
}

/**
 * Asks for the public rooms on fresh connections, which the servers share out between them. Each
 * server keeps its answer for a second, so an answer may lag by that much.
 */
async function listed(times) {
  for (let i = 0; i < times; i++) {
    const end = Date.now() + 3000;
    for (;;) {
      const viewer = await connect(player(`viewer${i}`));
      viewer.send({ t: "list", rid: 9 });
      const answer = await viewer.next((m) => m.t === "rooms");
      viewer.ws.terminate();
      if (answer?.rooms?.some((r) => r.code === room && r.players === 2)) break;
      if (Date.now() > end) fail(`list ${i}: ${JSON.stringify(answer?.rooms)}`);
      await pause(300);
    }
  }
}

async function main() {
  let host = await connect(player("HOST"));
  host.send({
    t: "create",
    rid: 1,
    room,
    name: "HOST",
    settings: { seed: 7 },
    password: "",
    visibility: "public",
  });
  if (!(await host.next((m) => m.t === "created"))) fail("the room was not made");
  let [guest] = await takeSeat(player("GUEST"));
  await relay(host, guest, 1);
  await relay(guest, host, 2);
  await listed(12);

  for (let n = 1; n <= losses; n++) {
    console.log(`HOLDING ${n}`);
    const end = Date.now() + 120_000;
    while (!host.closed) {
      if (Date.now() > end) fail("the host's connection was never closed");
      await pause(100);
    }
    guest.ws.terminate();
    const lostAt = Date.now();
    let seat;
    [host, seat] = await takeSeat(player("HOST"));
    if (!seat.isHost) fail("the host came back without the host role");
    [guest] = await takeSeat(player("GUEST"));
    await relay(host, guest, 10 * n);
    await relay(guest, host, 10 * n + 1);
    console.log(`  back after ${((Date.now() - lostAt) / 1000).toFixed(1)} s`);
    await listed(6);
  }
  console.log("DONE");
  process.exit(0);
}

main().catch((error) => fail(error.stack ?? error.message));
