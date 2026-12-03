const { app, BrowserWindow, ipcMain, shell } = require("electron");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");

const CONFIG_HEADER = `# ThreeForge Agent local config
# Keep this file private. Do not commit it.
DEEPSEEK_API_KEY=
DEEPSEEK_MODEL=deepseek-chat
DEEPSEEK_BASE_URL=https://api.deepseek.com
AGENT_ALLOW_COMMANDS=true
`;

let mainWindow = null;
let agentRunning = false;

function configPath() {
  return path.join(app.getPath("userData"), "agent.env");
}

function historyPath() {
  return path.join(app.getPath("userData"), "agent-history.json");
}

function defaultWorkspace() {
  return path.join(app.getPath("documents"), "ThreeForgeAgentWorkspace");
}

function ensureConfig() {
  const file = configPath();
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, CONFIG_HEADER, "utf8");
  }
  return file;
}

function parseEnv(text) {
  const values = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    values[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }
  return values;
}

function readConfig() {
  const file = ensureConfig();
  const values = parseEnv(fs.readFileSync(file, "utf8"));
  const workspace = values.THREE_FORGE_AGENT_WORKSPACE || defaultWorkspace();
  fs.mkdirSync(workspace, { recursive: true });
  return {
    apiKey: values.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY || "",
    model: values.DEEPSEEK_MODEL || "deepseek-chat",
    baseURL: values.DEEPSEEK_BASE_URL || "https://api.deepseek.com",
    allowCommands: values.AGENT_ALLOW_COMMANDS !== "false",
    workspace,
    configPath: file,
  };
}

function writeConfig(next) {
  const current = readConfig();
  const merged = { ...current, ...next };
  const lines = [
    "# ThreeForge Agent local config",
    `DEEPSEEK_API_KEY=${merged.apiKey || ""}`,
    `DEEPSEEK_MODEL=${merged.model || "deepseek-chat"}`,
    `DEEPSEEK_BASE_URL=${merged.baseURL || "https://api.deepseek.com"}`,
    `AGENT_ALLOW_COMMANDS=${merged.allowCommands !== false}`,
    `THREE_FORGE_AGENT_WORKSPACE=${merged.workspace || defaultWorkspace()}`,
    "",
  ];
  fs.mkdirSync(path.dirname(current.configPath), { recursive: true });
  fs.writeFileSync(current.configPath, lines.join("\n"), "utf8");
  return readConfig();
}

function status() {
  const config = readConfig();
  return {
    configured: Boolean(config.apiKey),
    model: config.model,
    baseURL: config.baseURL,
    workspace: config.workspace,
    allowCommands: config.allowCommands,
    configPath: config.configPath,
  };
}

function loadHistory() {
  try {
    const raw = fs.readFileSync(historyPath(), "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-120) : [];
  } catch {
    return [];
  }
}

function saveHistory(messages) {
  if (!Array.isArray(messages)) return false;
  fs.mkdirSync(path.dirname(historyPath()), { recursive: true });
  fs.writeFileSync(historyPath(), JSON.stringify(messages.slice(-120), null, 2), "utf8");
  return true;
}

function clearHistory() {
  fs.rmSync(historyPath(), { force: true });
  return true;
}

function resolveInside(root, relative) {
  const target = path.resolve(root, relative || ".");
  const normalizedRoot = path.resolve(root);
  if (target !== normalizedRoot && !target.startsWith(normalizedRoot + path.sep)) {
    throw new Error("path escapes workspace");
  }
  return target;
}

const TOOLS = [
  {
    type: "function",
    function: {
      name: "list_files",
      description: "List files and directories inside the workspace.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Workspace-relative directory, default ." } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a UTF-8 text file inside the workspace.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Workspace-relative file path" } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Write a UTF-8 text file inside the workspace, overwriting it.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string", description: "Workspace-relative file path" },
          content: { type: "string", description: "Full file content" },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_time",
      description: "Return the current local time.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description:
        "Run a shell command with the workspace as working directory. Returns exit code, stdout and stderr. Use for git/npm/build commands. Timeout defaults to 30 seconds.",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "Command line to run" },
          cwd: { type: "string", description: "Workspace-relative working directory, default ." },
          timeoutMs: { type: "number", description: "Timeout in milliseconds, max 120000" },
        },
        required: ["command"],
      },
    },
  },
];

function runCommand(command, cwd, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      windowsHide: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "" },
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const limit = 120000;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.stdout?.on("data", (chunk) => {
      if (stdout.length < limit) stdout += chunk.toString();
    });
    child.stderr?.on("data", (chunk) => {
      if (stderr.length < limit) stderr += chunk.toString();
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: String(error), timedOut });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr, timedOut });
    });
  });
}

async function executeTool(name, args, workspace) {
  if (name === "list_files") {
    const dir = resolveInside(workspace, args.path || ".");
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    return entries.map((entry) => ({
      name: entry.name,
      type: entry.isDirectory() ? "dir" : "file",
    }));
  }
  if (name === "read_file") {
    if (typeof args.path !== "string") throw new Error("path required");
    const file = resolveInside(workspace, args.path);
    const content = await fsp.readFile(file, "utf8");
    return content.length > 120000 ? `${content.slice(0, 120000)}\n[truncated]` : content;
  }
  if (name === "write_file") {
    if (typeof args.path !== "string" || typeof args.content !== "string") {
      throw new Error("path and content required");
    }
    const file = resolveInside(workspace, args.path);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, args.content, "utf8");
    return { ok: true, path: args.path, bytes: Buffer.byteLength(args.content) };
  }
  if (name === "get_time") {
    return { iso: new Date().toISOString(), local: new Date().toString() };
  }
  if (name === "run_command") {
    if (typeof args.command !== "string" || !args.command.trim()) throw new Error("command required");
    const cwd = resolveInside(workspace, args.cwd || ".");
    const requested = Number(args.timeoutMs);
    const timeoutMs = Number.isFinite(requested) ? Math.min(120000, Math.max(1000, requested)) : 30000;
    return runCommand(args.command, cwd, timeoutMs);
  }
  throw new Error(`unknown tool: ${name}`);
}

async function runAgent(prompt) {
  if (agentRunning) throw new Error("Agent is already running");
  const config = readConfig();
  if (!config.apiKey) throw new Error(`API key missing: ${config.configPath}`);

  agentRunning = true;
  const messages = [...loadHistory(), { role: "user", content: prompt }];
  const executions = [];
  const availableTools = config.allowCommands
    ? TOOLS
    : TOOLS.filter((tool) => tool.function?.name !== "run_command");
  try {
    for (let step = 0; step < 6; step += 1) {
      const response = await fetch(`${config.baseURL.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          messages,
          tools: availableTools,
          tool_choice: "auto",
          temperature: 0.3,
        }),
      });
      if (!response.ok) {
        throw new Error(`API ${response.status}: ${(await response.text()).slice(0, 500)}`);
      }
      const payload = await response.json();
      const message = payload.choices?.[0]?.message;
      if (!message) throw new Error("empty response");
      messages.push(message);

      const calls = message.tool_calls || [];
      if (calls.length === 0) {
        saveHistory(messages);
        return { content: message.content || "", steps: step + 1, executions };
      }

      for (const call of calls) {
        const name = call.function?.name || "unknown";
        let args = {};
        try {
          args = JSON.parse(call.function?.arguments || "{}");
        } catch {
          args = {};
        }
        let result;
        let ok = true;
        try {
          result = await executeTool(name, args, config.workspace);
        } catch (error) {
          ok = false;
          result = { error: error instanceof Error ? error.message : String(error) };
        }
        executions.push({ name, ok, result });
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content: JSON.stringify(result),
        });
      }
    }
    throw new Error("Agent exceeded 6 steps");
  } finally {
    agentRunning = false;
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 980,
    height: 760,
    minWidth: 680,
    minHeight: 520,
    backgroundColor: "#070b10",
    title: "ThreeForge Agent",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  mainWindow = window;
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });
  const devUrl = process.env.THREE_FORGE_AGENT_DEV_URL;
  if (devUrl) void window.loadURL(devUrl);
  else void window.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  return window;
}

ipcMain.handle("agent:status", () => status());
ipcMain.handle("agent:save-config", (_event, next) => {
  const config = writeConfig(next || {});
  return status();
});
ipcMain.handle("agent:run", (_event, prompt) => {
  if (typeof prompt !== "string" || !prompt.trim()) throw new Error("prompt is empty");
  return runAgent(prompt.trim());
});
ipcMain.handle("agent:history", () => loadHistory());
ipcMain.handle("agent:history-save", (_event, messages) => saveHistory(messages));
ipcMain.handle("agent:history-clear", () => clearHistory());
ipcMain.handle("agent:open-workspace", async () => {
  const { workspace } = readConfig();
  return shell.openPath(workspace);
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
