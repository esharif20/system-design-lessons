// Just enough of each wire protocol to time one request per connection, with no driver in between
// and nothing to install. MySQL, Memcached, Kafka and HTTP are in protocols.mjs. Every client has `open`, and returns connections with the same shape:
// run(op, key) resolves when the whole reply has arrived. The "noop" op is the cheapest round trip
// the server offers, which shows how much of a timing is the network and the socket.
import { go, kafka, kong, memcached, mysql, nginx, node, opensearch } from "./protocols.mjs";
import { wire } from "./wire.mjs";

const VALUE = "x".repeat(100);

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

// A token bucket per caller, as one script so that no other request can run between its steps.
const BUCKET = `local now = redis.call("TIME")
local t = now[1] * 1000 + now[2] / 1000
local b = redis.call("HMGET", KEYS[1], "n", "t")
local n = math.min(100, (tonumber(b[1]) or 100) + (t - (tonumber(b[2]) or t)) * 0.1)
local ok = n >= 1
if ok then n = n - 1 end
redis.call("HSET", KEYS[1], "n", n, "t", t)
redis.call("PEXPIRE", KEYS[1], 2000)
return ok and 1 or 0`;
async function redisTokenBucket() {
  const c = await wire("redis", 6379, takeResp);
  const sha = (await c.ask(resp("SCRIPT", "LOAD", BUCKET))).toString("latin1").split("\r\n")[1];
  const ping = resp("PING");
  return { close: c.close, run: (op, key) => c.ask(op === "noop" ? ping : resp("EVALSHA", sha, 1, `tb:${key}`)) };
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

export const open = { redis, redis_token_bucket: redisTokenBucket, postgres, cassandra, mysql, memcached, kafka, nginx, kong, node, go, opensearch };
