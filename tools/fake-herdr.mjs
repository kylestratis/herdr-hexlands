#!/usr/bin/env node
// Stands in for herdr: replies with $FAKE_HERDR/snapshot.json and logs every call.
import { appendFileSync, readFileSync } from "node:fs";

const dir = process.env.FAKE_HERDR;
const args = process.argv.slice(2);
appendFileSync(`${dir}/calls.log`, `${args.join(" ")}\n`);

if (args.join(" ") === "api snapshot") {
  process.stdout.write(readFileSync(`${dir}/snapshot.json`));
} else if (args[0] === "agent" && args[1] === "focus" && args[2] !== "w1:p2") {
  console.log('{"id":"x","result":{}}');
} else {
  console.log('{"id":"x","error":{"code":"refused","message":"private text"}}');
  process.exitCode = 1;
}
