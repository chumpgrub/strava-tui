import { defineConfig } from "tsup";

export default defineConfig({
  entry: { cli: "src/cli.tsx" },
  format: ["esm"],
  target: "node22",
  platform: "node",
  clean: true,
  // keep "node:" prefixes: node:sqlite has no un-prefixed form
  removeNodeProtocol: false,
  banner: { js: "#!/usr/bin/env node" },
});
