import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node20",
  outDir: "dist",
  clean: true,
  sourcemap: false,
  // O pacote compartilhado é TypeScript puro; precisa entrar no bundle para
  // o Node de produção conseguir executar a API.
  noExternal: ["@stash/shared"],
});
