import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { contentSecurityPolicy } from "./src/csp.ts";

// `--mode mock` binds the demo's in-memory data source to the page; every
// other mode binds the same-origin HTTP client. The demo code is reachable
// only through this module, so a build for a host carries neither it nor
// its synthetic data.
function source(mode: string): Plugin {
  const id = "virtual:workbench-source";
  const file = mode === "mock" ? "/src/demo-source.ts" : "/src/host-source.ts";
  return {
    name: "workbench-source",
    resolveId: (target) => (target === id ? `\0${id}` : null),
    load: (target) =>
      target === `\0${id}` ? `export { createSource } from "${file}";` : null,
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [source(mode), react(), tailwindcss(), contentSecurityPolicy()],
  build: mode === "local-host" ? { outDir: "host/dist" } : {},
  resolve: { dedupe: ["react", "react-dom"] },
  // Loopback only, for the development server and the preview alike.
  server: {
    host: "127.0.0.1",
    port: mode === "mock" ? 1431 : 1430,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: mode === "mock" ? 1431 : 1430,
    strictPort: true,
  },
  clearScreen: false,
}));
