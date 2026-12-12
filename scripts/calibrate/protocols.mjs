// The rest of the protocols, in the same shape as clients.mjs.
import { mulberry32 } from "./stats.mjs";
import { wire } from "./wire.mjs";

const VALUE = "x".repeat(100);
const be = (n, size) => { const b = Buffer.alloc(size); if (size === 8) b.writeBigInt64BE(BigInt(n)); else b.writeIntBE(n, 0, size); return b; };

// --- MySQL (protocol 4.1, prepared statements, an account with no password) ---
const myPacket = (seq, ...parts) => { const body = Buffer.concat(parts); const head = Buffer.alloc(4); head.writeUIntLE(body.length, 0, 3); head[3] = seq; return Buffer.concat([head, body]); };
// Calls `done(payload, index)` for each whole packet until it says the reply is complete.
export const takeMy = (done) => (b) => {
  for (let at = 0, i = 0; b.length >= at + 4; i++) {
    const end = at + 4 + b.readUIntLE(at, 3);
    if (b.length < end) return 0;
    const p = b.subarray(at + 4, end);
    if (p[0] === 0xff) throw new Error(p.toString("utf8", p[3] === 0x23 ? 9 : 3));
    if (done(p, i)) return end;
    at = end;
  }
  return 0;
};
const isEof = (p) => p[0] === 0xfe && p.length < 9;
// One OK packet, or a result set: columns, an end marker, rows, an end marker.
export const takeMyResult = (b) => { let ends = 0; return takeMy((p, i) => (i === 0 && p[0] === 0) || (isEof(p) && ++ends === 2))(b); };
const takeMyPrepared = (b) => { let n = 0; return takeMy((p, i) => { if (i === 0) { const cols = p.readUInt16LE(5), params = p.readUInt16LE(7); n = (cols && cols + 1) + (params && params + 1); } return i === n; })(b); };
export async function mysql(host) {
  const c = await wire(host, 3306, takeMyResult);
  const caps = 0x1 | 0x8 | 0x200 | 0x2000 | 0x8000 | 0x80000; // with a database, protocol 4.1, named auth plugin
  const head = Buffer.alloc(32);
  head.writeUInt32LE(caps, 0);
  head.writeUInt32LE(1 << 24, 4);
  head[8] = 45; // utf8mb4
  await c.ask(myPacket(1, head, Buffer.from("root\0\0sdm\0caching_sha2_password\0")), takeMy((p, i) => { if (i === 1 && p[0] === 0xfe) throw new Error("MySQL asked for another kind of login"); return i === 1; }));
  const prepare = async (sql) => (await c.ask(myPacket(0, Buffer.from([0x16]), Buffer.from(sql)), takeMyPrepared)).subarray(5, 9);
  const read = await prepare("select v from kv where id = ?");
  const write = await prepare("insert into entries (v) values (?)");
  const exec = (id, type, value) => myPacket(0, Buffer.from([0x17]), id, Buffer.from([0, 1, 0, 0, 0, 0, 1, type, 0]), value);
  const id4 = (n) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; };
  const text = Buffer.concat([Buffer.from([VALUE.length]), Buffer.from(VALUE)]);
  return { close: c.close, run: (op, key) => c.ask(op === "noop" ? myPacket(0, Buffer.from([0x0e])) : op === "read" ? exec(read, 0x03, id4(key + 1)) : exec(write, 0xfd, text)) };
}

// --- Memcached (text) ---
export function takeMem(b) {
  const eol = b.indexOf("\r\n");
  if (eol < 0) return 0;
  const line = b.toString("latin1", 0, eol);
  if (/^(ERROR|CLIENT_ERROR|SERVER_ERROR)/.test(line)) throw new Error(line);
  if (!line.startsWith("VALUE ")) return eol + 2;
  const size = eol + 2 + Number(line.split(" ")[3]) + 2 + 5; // the value, then END
  return b.length >= size ? size : 0;
}
export async function memcached(host) {
  const c = await wire(host, 11211, takeMem);
  return { close: c.close, run: (op, key) => c.ask(Buffer.from(op === "noop" ? "version\r\n" : op === "read" ? `get k:${key}\r\n` : `set k:${key} 0 0 ${VALUE.length}\r\n${VALUE}\r\n`)) };
}

// --- Kafka (Produce v7, acks=all, one message a request or a batch of 100) ---
const CRC32C = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0x82f63b78 : n >>> 1; return n; });
export const crc32c = (b) => { let c = -1; for (const x of b) c = CRC32C[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const varint = (n) => { const out = []; let z = ((n << 1) ^ (n >> 31)) >>> 0; for (; z > 127; z >>>= 7) out.push((z & 127) | 128); out.push(z); return Buffer.from(out); };
const kStr = (s) => Buffer.concat([be(Buffer.byteLength(s), 2), Buffer.from(s)]);
export function recordBatch(value, at, count = 1) {
  const records = Array.from({ length: count }, (_, i) => { const r = Buffer.concat([Buffer.from([0]), varint(0), varint(i), varint(-1), varint(value.length), value, varint(0)]); return Buffer.concat([varint(r.length), r]); });
  const body = Buffer.concat([be(0, 2), be(count - 1, 4), be(at, 8), be(at, 8), be(-1, 8), be(-1, 2), be(-1, 4), be(count, 4), ...records]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32c(body));
  const rest = Buffer.concat([be(-1, 4), Buffer.from([2]), crc, body]);
  return Buffer.concat([be(0, 8), be(rest.length, 4), rest]);
}
const takeSized = (b) => (b.length < 4 || b.length < 4 + b.readInt32BE(0) ? 0 : 4 + b.readInt32BE(0));
export function takeProduced(b) {
  const size = takeSized(b);
  if (!size) return 0;
  const code = b.readInt16BE(14 + b.readInt16BE(12) + 8); // after one topic's name, a count and the partition
  if (code) throw new Error(`Kafka error ${code}`);
  return size;
}
export async function kafka(host) {
  const c = await wire(host, 9092, takeSized);
  const request = (api, version, ...body) => { const b = Buffer.concat([be(api, 2), be(version, 2), be(1, 4), kStr("sdm"), ...body]); return Buffer.concat([be(b.length, 4), b]); };
  const noop = request(18, 0);
  const produce = (count) => { const batch = recordBatch(Buffer.from(VALUE), Date.now(), count); return request(0, 7, be(-1, 2), be(-1, 2), be(30_000, 4), be(1, 4), kStr("entries"), be(1, 4), be(0, 4), be(batch.length, 4), batch); };
  const one = produce(1), many = produce(100);
  return { close: c.close, run: (op) => (op === "noop" ? c.ask(noop) : c.ask(op === "batch" ? many : one, takeProduced)) };
}

// --- HTTP/1.1, one connection kept open ---
export function takeHttp(b) {
  const end = b.indexOf("\r\n\r\n");
  if (end < 0) return 0;
  const head = b.toString("latin1", 0, end);
  const status = Number(head.slice(9, 12));
  let size = end + 4;
  if (/\r\ntransfer-encoding: *chunked/i.test(head)) {
    for (let n = -1; n !== 0; ) {
      const eol = b.indexOf("\r\n", size);
      if (eol < 0) return 0;
      n = parseInt(b.toString("latin1", size, eol), 16);
      size = eol + 2 + n + 2;
    }
  } else if (status !== 204) {
    const length = /\r\ncontent-length: *(\d+)/i.exec(head);
    if (!length) throw new Error("a reply of unknown length");
    size += Number(length[1]);
  }
  if (b.length < size) return 0;
  if (status >= 400) throw new Error(`HTTP ${status}: ${b.toString("utf8", end + 4, Math.min(size, end + 204))}`);
  return size;
}
const ask = (method, path, body = "", headers = "") => Buffer.from(`${method} ${path} HTTP/1.1\r\nHost: sdm\r\n${headers}${body || method === "POST" ? `Content-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\n` : ""}\r\n${body}`);
const http = (port, requests) => async (host) => {
  const c = await wire(host, port, takeHttp);
  return { close: c.close, run: async (op, key) => { const r = requests(op, key); return r && c.ask(r); } };
};
// A proxy does the same work for a read and a write, so each gets the same small request.
export const nginx = http(8080, (op) => ask("GET", op === "noop" ? "/ping" : "/"));
export const kong = http(8000, (op) => (op === "noop" ? ask("GET", "/ping") : ask("GET", "/", "", "apikey: sdm\r\n")));
const app = http(8080, (op, key) => (op === "noop" ? ask("GET", "/ping") : op === "read" ? ask("GET", `/item?id=${key + 1}`) : ask("POST", `/item?id=${key + 1}`)));
export const node = app;
export const go = app;

// Documents of twelve words from 5,000, filled 500 at a time. A search is for one word.
const WORDS = 5000, BULK = 500;
const doc = (key) => { const rng = mulberry32(key + 1); return JSON.stringify({ v: Array.from({ length: 12 }, () => `w${Math.floor(rng() * WORDS)}`).join(" ") }); };
export const opensearch = http(9200, (op, key) => {
  if (op === "noop") return ask("GET", "/");
  if (op === "read") return ask("POST", "/kv/_search", `{"query":{"match":{"v":"w${key % WORDS}"}},"size":10}`);
  if (op === "write") return ask("POST", "/entries/_doc", doc(key));
  return key % BULK ? null : ask("POST", "/kv/_bulk", Array.from({ length: BULK }, (_, i) => `{"index":{}}\n${doc(key + i)}\n`).join(""));
});
