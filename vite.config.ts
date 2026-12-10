import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error type error without @types/node package
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

export default defineConfig(() => ({
  plugins: [react()],
  // Keep Rust compiler errors on screen during `tauri dev`.
  clearScreen: false,
  // Tauri loads the dev server from a fixed port, so a busy port is an error, not a retry.
  // TAURI_DEV_HOST is set only when developing on a phone or another machine.
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // Cargo rebuilds the Rust side; Vite reloading on those files would only add noise.
      ignored: ["**/src-tauri/**"],
    },
  },
}));
