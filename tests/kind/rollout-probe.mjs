// A host and a guest in a public room, kept there while the servers behind the ingress are replaced
// or killed. tests/kind/run.sh runs it in the server's image (for the "ws" package):
//
//   CLUSTER_ROOM=ROLLOUT node rollout-probe.mjs http://tetrizz.kind.test:8080
//
// It prints READY once the room has both players, then sends an event from one to the other every
// quarter of a second. When a socket closes (a server was stopped or lost) it takes both seats again
// as the page does (silence or a closed socket: try again; a refusal: failure) and checks that the
// host still has the host role. On SIGTERM it checks the room one more time (an event both ways, and
// the room in the public list) and prints `DONE reconnects=N worst_gap_s=S`, exit code 0. Any other
// ending prints FAIL and exits 1.
//
// check_cluster.mjs (the Compose stack's check) expects one lost connection per loss; a rolling
// update replaces every pod, so a player may be dropped more than once. This one counts them.
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(`${process.cwd()}/`);
const { WebSocket } = require("ws");

const site = new URL(process.argv[2] ?? "http://127.0.0.1");
const socketUrl = `${site.protocol === "https:" ? "wss" : "ws"}://${site.host}/ws`;
const room = process.env.CLUSTER_ROOM ?? "ROLLOUT";
const seatSeconds = Number(process.env.SEAT_SECONDS ?? "90");

// As playerIdFromKey() in packages/protocol/src/identity.ts; the server refuses any other id.
const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const player = (name) => {
  const key = sha256(`kind-probe:${room}:${name}`);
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
    const ws = new WebSocket(socketUrl, { origin: site.origin, handshakeTimeout: 5000 });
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
    ws.on("error", (error) => {
      client.closed = true;
      reject(error);
    });
    ws.on("open", async () => {
      const { id, key, name } = who;
      client.send({ t: "hello", v: 1, app: "kind-probe", id, key, name });
      if (await client.next((m) => m.t === "welcome")) resolve(client);
      else reject(new Error("no welcome"));
    });
  });
}

/** Joins until seated, for at most `seatSeconds`. */
async function takeSeat(who) {
  const end = Date.now() + seatSeconds * 1000;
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
  return fail(`${who.name} did not get a seat within ${seatSeconds} s`);
}

/**
 * One event from `from` to `to`: "ok" when it arrived, "closed" when a socket closed meanwhile (the
 * caller takes the seats again) and "slow" when both sockets stayed open and it did not arrive in
 * time (a room whose owner was just lost is taken over within seconds). The caller decides how long
 * "slow" may go on.
 */
async function relay(from, to, payload) {
  if (from.closed || to.closed) return "closed";
  from.send({ t: "ev", event: "garbage", payload });
  const got = await to.next((m) => m.t === "ev" && m.from === from.who.id && m.payload === payload);
  if (got) return "ok";
  return from.closed || to.closed ? "closed" : "slow";
}

/** The room, with both players, in the public list as a fresh connection sees it. */
async function listed() {
  const end = Date.now() + 10_000;
  for (;;) {
    const viewer = await connect(player("viewer"));
    viewer.send({ t: "list", rid: 9 });
    const answer = await viewer.next((m) => m.t === "rooms");
    viewer.ws.terminate();
    if (answer?.rooms?.some((r) => r.code === room && r.players === 2)) return;
    if (Date.now() > end)
      fail(`the room is not in the public list: ${JSON.stringify(answer?.rooms)}`);
    await pause(500);
  }
}

let stopping = false;
process.on("SIGTERM", () => {
  stopping = true;
});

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
  console.log("READY");

  let reconnects = 0;
  let worstGap = 0;
  let n = 0;
  let lastOk = Date.now();
  /** A failure when events have not got through for `seatSeconds` with both sockets open. */
  const tooSlow = () => Date.now() - lastOk > seatSeconds * 1000;
  for (;;) {
    if (host.closed || guest.closed) {
      const lostAt = Date.now();
      host.ws.terminate();
      guest.ws.terminate();
      let seat;
      [host, seat] = await takeSeat(player("HOST"));
      if (!seat.isHost) fail("the host came back without the host role");
      [guest] = await takeSeat(player("GUEST"));
      const gap = (Date.now() - lostAt) / 1000;
      reconnects += 1;
      worstGap = Math.max(worstGap, gap);
      lastOk = Date.now();
      console.log(`RECONNECTED ${reconnects} after ${gap.toFixed(1)} s`);
      continue;
    }
    n += 1;
    const forth = await relay(host, guest, n);
    if (stopping) {
      // The last word: an event each way and the public list, with the sockets that are open now.
      const back = forth === "ok" ? await relay(guest, host, -n) : forth;
      if (forth === "ok" && back === "ok") {
        await listed();
        break;
      }
      if (tooSlow()) fail("the room does not carry events any more");
      continue;
    }
    if (forth === "ok") lastOk = Date.now();
    else if (forth === "slow" && tooSlow()) fail("the room does not carry events any more");
    await pause(250);
  }
  console.log(`DONE reconnects=${reconnects} worst_gap_s=${worstGap.toFixed(1)}`);
  process.exit(0);
}

main().catch((error) => fail(error.stack ?? error.message));
