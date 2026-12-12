// Turns run.mjs's raw timings into docs/accuracy.json and docs/accuracy.md: tsx report.ts <raw.json> <out dir>
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { compare, markdown, type Raw } from "../../src/workings/calibration";

const [rawFile, out] = process.argv.slice(2);
const raw = JSON.parse(readFileSync(rawFile, "utf8")) as Raw;
const measured = compare(raw);
writeFileSync(path.join(out, "accuracy.json"), `${JSON.stringify(measured, null, 2)}\n`);
writeFileSync(path.join(out, "accuracy.md"), markdown(raw, measured));
console.log(readFileSync(path.join(out, "accuracy.md"), "utf8"));
console.error(`Written to ${out}`);
