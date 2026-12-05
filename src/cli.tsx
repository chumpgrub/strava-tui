import { main } from "./main.js";

main(process.argv.slice(2), {
  stdout: (s) => process.stdout.write(s),
  stderr: (s) => process.stderr.write(s),
  isTTY: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  stdinIsTTY: Boolean(process.stdin.isTTY),
}).then((code) => {
  process.exitCode = code;
});
