import { defineConfig } from "vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { campaignMotionPackages } from "./scripts/dotlottie-pack.mjs";
import { productionProxy, PROXY_PREFIX } from "./local-prod-proxy.mjs";

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const prodApi = command === "serve" && (mode === "prod-api" || mode === "prod-api-write");
  const localApi = command === "serve" && mode === "local-backend";
  return {
  plugins: [
    campaignMotionPackages(),
    ...(prodApi ? [productionProxy({ allowWrites: mode === "prod-api-write" })] : []),
    // Each page loads when it is opened. Home stays in the first file so it shows without a second wait.
    TanStackRouterVite({ autoCodeSplitting: true, codeSplittingOptions: { splitBehavior: ({ routeId }) => (routeId === "/" ? [] : undefined) } }),
    react(),
    tailwindcss(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
  ...(prodApi || localApi ? { define: { "import.meta.env.VITE_API_URL": JSON.stringify(prodApi ? PROXY_PREFIX : "http://localhost:8080") } } : {}),
  ...(prodApi || localApi ? { server: { host: "localhost", port: 5173, strictPort: true } } : {}),
  // One stylesheet, so page styles keep the same order as before.
  // Code used by many pages goes into one file, so opening the app is a few downloads and not dozens.
  build: { cssCodeSplit: false, rolldownOptions: { output: { codeSplitting: { groups: [{ name: "shared", minShareCount: 6, test: (id) => !/recharts|d3-|\/partner|\/admin|lottie/i.test(id) }] } } } },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  };
});
