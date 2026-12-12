// Just enough of three wire protocols to time one request per connection, with no driver in between
// and nothing to install. Every client has `open`, and returns connections with the same shape:
// run(op, key) resolves when the whole reply has arrived. The "noop" op is the cheapest round trip
// the server offers, which shows how much of a timing is the network and the socket.
import net from "node:net";

const VALUE = "x".repeat(100);

// One outstanding request per connection. `take(buffer)` returns the bytes a complete reply used, or
// 0 to wait for more, and may throw the server's error.
function wire(host, port, take) {
  return new Promise((opened, failed) => {
    const socket = net.connect({ host, port, noDelay: true });
    let buf = Buffer.alloc(0);
    let waiting = null;
    const settle = (err, reply) => {
      const w = waiting;
      waiting = null;
      if (w) return err ? w.reject(err) : w.resolve(reply);
      if (err) failed(err);
    };
    socket.on("data", (d) => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      let used = 0;
      let err;
      try {
        used = take(buf);
      } catch (e) {
        err = e;
        used = buf.length;
      }
      if (!used) return;
      const reply = buf.subarray(0, used);
      buf = buf.subarray(used);
      settle(err, reply);
    });
    socket.on("error", settle);
    socket.on("close", () => settle(new Error("connection closed")));
    socket.on("connect", () =>
      opened({
        ask: (bytes) => new Promise((resolve, reject) => { waiting = { resolve, reject }; socket.write(bytes); }),
        close: () => socket.destroy(),
      }),
    );
  });
}

// --- Redis (RESP) ---
export const resp = (...args) => Buffer.from(`*${args.length}\r\n${args.map((a) => `$${Buffer.byteLength(String(a))}\r\n${a}\r\n`).join("")}`);
export function takeResp(b) {
  const eol = b.indexOf("\r\n");
  if (eol < 0) return 0;
  const line = b.toString("latin1", 1, eol);
  if (b[0] === 0x2d) throw new Error(line);
  if (b[0] !== 0x24) return eol + 2;
  const size = eol + 2 + (Number(line) < 0 ? 0 : Number(line) + 2);
  return b.length >= size ? size : 0;
}
async function redis(host) {
  const c = await wire(host, 6379, takeResp);
  const ping = resp("PING");
  return { close: c.close, run: (op, key) => c.ask(op === "noop" ? ping : op === "read" ? resp("GET", `k:${key}`) : resp("SET", `k:${key}`, VALUE)) };
}

// --- Postgres (protocol 3.0, prepared statements, text values) ---
const int32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const int16 = (n) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
const cstr = (s) => Buffer.from(`${s}\0`);
const pgMsg = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from(type), int32(body.length + 4), body]); };
// A reply ends at ReadyForQuery; an ErrorResponse on the way makes it a failure.
export function takePg(b) {
  let at = 0;
  let error;
  while (b.length >= at + 5) {
    const size = 1 + b.readInt32BE(at + 1);
    if (b.length < at + size) return 0;
    if (b[at] === 0x45) error = b.toString("utf8", at + 5, at + size).split("\0").find((f) => f[0] === "M")?.slice(1) ?? "server error";
    if (b[at] === 0x5a) {
      if (error) throw new Error(error);
      return at + size;
    }
    at += size;
  }
  return 0;
}
const SYNC = pgMsg("S");
async function postgres(host) {
  const c = await wire(host, 5432, takePg);
  const hello = Buffer.concat([int32(196608), cstr("user"), cstr("postgres"), cstr("database"), cstr("postgres"), Buffer.from([0])]);
  await c.ask(Buffer.concat([int32(hello.length + 4), hello]));
  const prepare = (name, sql) => c.ask(Buffer.concat([pgMsg("P", cstr(name), cstr(sql), int16(0)), SYNC]));
  await prepare("read", "select v from kv where id = $1");
  await prepare("write", "insert into entries (v) values ($1)");
  const exec = (name, value) => {
    const v = Buffer.from(String(value));
    return Buffer.concat([pgMsg("B", cstr(""), cstr(name), int16(0), int16(1), int32(v.length), v, int16(0)), pgMsg("E", cstr(""), int32(0)), SYNC]);
  };
  return { close: c.close, run: (op, key) => c.ask(op === "noop" ? SYNC : exec(op, op === "read" ? key + 1 : VALUE)) };
}

// --- Cassandra (CQL native protocol v4) ---
const cqlFrame = (opcode, body = Buffer.alloc(0)) => Buffer.concat([Buffer.from([4, 0, 0, 0, opcode]), int32(body.length), body]);
const longStr = (s) => Buffer.concat([int32(Buffer.byteLength(s)), Buffer.from(s)]);
const shortStr = (s) => Buffer.concat([int16(Buffer.byteLength(s)), Buffer.from(s)]);
export function takeCql(b) {
  if (b.length < 9) return 0;
  const size = 9 + b.readInt32BE(5);
  if (b.length < size) return 0;
  if (b[4] === 0) throw new Error(b.toString("utf8", 15, size)); // after the code and the string's length
  return size;
}
async function cassandra(host) {
  const c = await wire(host, 9042, takeCql);
  await c.ask(cqlFrame(0x01, Buffer.concat([int16(1), shortStr("CQL_VERSION"), shortStr("3.0.0")])));
  const prepare = async (cql) => {
    const r = await c.ask(cqlFrame(0x09, longStr(cql)));
    return Buffer.from(r.subarray(13, 15 + r.readInt16BE(13))); // the id, still carrying its length
  };
  const ids = {
    read: await prepare("select v from sdm.kv where id = ?"),
    fill: await prepare("insert into sdm.kv (id, v) values (?, ?)"),
    write: await prepare("insert into sdm.entries (id, v) values (?, ?)"),
  };
  const value = (b) => Buffer.concat([int32(b.length), b]);
  const exec = (id, ...values) => cqlFrame(0x0a, Buffer.concat([id, int16(1), Buffer.from([1]), int16(values.length), ...values.map(value)])); // consistency ONE
  const text = Buffer.from(VALUE);
  return { close: c.close, run: (op, key) => c.ask(op === "noop" ? cqlFrame(0x05) : op === "read" ? exec(ids.read, int32(key)) : exec(ids[op], int32(key), text)) };
}

export const open = { redis, postgres, cassandra };
