import { spawn } from "node:child_process";
import process from "node:process";

const port = 4182;
const vite = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["vite", "--port", String(port), "--strictPort"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});

let electron = null;
const timer = setTimeout(() => {
  electron = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["electron", "."],
    {
      stdio: "inherit",
      shell: process.platform === "win32",
      env: { ...process.env, THREE_FORGE_AGENT_DEV_URL: `http://127.0.0.1:${port}` },
    },
  );
  electron.on("exit", stop);
}, 1200);

const stop = () => {
  clearTimeout(timer);
  electron?.kill();
  vite.kill();
};

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
