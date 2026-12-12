// One phase of load, run inside the compose network by run.mjs: node load.mjs '<json>'. Prints one
// line of JSON. `fill` writes every key once, to have something to read.
import { open } from "./clients.mjs";
import { arrivals, flatOut, mulberry32, openLoop } from "./stats.mjs";

const { engine, op, rate, seconds, warmS = 0, conns = 4, keys, seed = 1, flatOut: full = false } = JSON.parse(process.argv[2]);
const pool = await Promise.all(Array.from({ length: conns }, () => open[engine](engine)));

if (op === "fill") {
  let next = 0;
  await Promise.all(pool.map(async (c) => { while (next < keys) await c.run(engine === "redis" || engine === "memcached" ? "write" : "fill", next++); }));
  console.log(JSON.stringify({ filled: keys }));
} else if (full) {
  console.log(JSON.stringify({ engine, op, conns, ...(await flatOut({ conns: pool, warmMs: warmS * 1000, ms: seconds * 1000, send: (c) => c.run(op, 0) })) }));
} else {
  const pickKey = mulberry32(seed + 1);
  const due = arrivals(rate, warmS + seconds, seed);
  const result = await openLoop({ due, warmMs: warmS * 1000, conns: pool, send: (c) => c.run(op, Math.floor(pickKey() * keys)) });
  console.log(JSON.stringify({ engine, op, rate, seconds, warmS, conns, ...result }));
}
pool.forEach((c) => c.close());
