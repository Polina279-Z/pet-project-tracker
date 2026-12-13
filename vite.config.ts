// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { readFile, writeFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { resolve } from "node:path";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { Plugin } from "vite";
import { plantCalibrationSchema, updatePlantUserConfig } from "./tools/plant-calibration";

async function requestBody(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) {
    body += String(chunk);
  }
  return body;
}

// This middleware exists only in the local Vite development server. It is never bundled into
// the published app, whose browser can still copy the same settings as JSON.
function plantCalibrationWriter(): Plugin {
  return {
    name: "hydra-plant-calibration-writer",
    configureServer(server) {
      server.middlewares.use("/api/dev/plant-calibration", (request, response) => {
        if (request.method !== "POST") {
          response.statusCode = 405;
          response.end("Method not allowed");
          return;
        }
        void (async () => {
          try {
            const json: unknown = JSON.parse(await requestBody(request));
            const calibration = plantCalibrationSchema.parse(json);
            const filePath = resolve("src/data/plants-user-config.json");
            const source = await readFile(filePath, "utf8");
            await writeFile(filePath, updatePlantUserConfig(source, calibration), "utf8");
            response.setHeader("Content-Type", "application/json");
            response.end(JSON.stringify({ saved: true }));
          } catch {
            response.statusCode = 400;
            response.end("Invalid calibration");
          }
        })();
      });
    },
  };
}

export default defineConfig({
  vite: {
    plugins: [plantCalibrationWriter()],
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
