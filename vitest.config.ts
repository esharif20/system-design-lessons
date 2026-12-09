import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "app/**/*.test.ts", "app/**/*.test.tsx"],
    exclude: ["node_modules", ".tsf/**", ".next/**"],
    environment: "node",
    // Excalidraw imports open-color JSON with an import attribute that Node's loader rejects in vitest.
    server: { deps: { inline: [/@excalidraw/, /open-color/] } },
    alias: { "server-only": new URL("./src/test/server-only-stub.ts", import.meta.url).pathname },
  },
});
