# ThreeForge Agent

Standalone local Agent chat window. Extracted from the ThreeForge desktop Agent
pipeline.

> 代码由 AI agent 编写，USER 一行代码未敲。

## What it is

```text
Electron window
+ OpenAI-compatible provider
+ tool-calling loop
+ local workspace tools
```

No ThreeForge dependency. No system prompt.

## Tools

```text
list_files
read_file
write_file
get_time
```

All file paths are restricted to the configured workspace.\n\nun_command runs with the workspace as cwd, defaults to a 30s timeout,\nand can be disabled in Settings.

## Run

```bash
npm install
npm run dev
```

`npm run build` builds the renderer; `npm start` launches Electron against the
built files.

## Configuration

On first launch, the app creates:

```text
<userData>/agent.env
```

Fields:

```text
DEEPSEEK_API_KEY
DEEPSEEK_MODEL
DEEPSEEK_BASE_URL
THREE_FORGE_AGENT_WORKSPACE\nAGENT_ALLOW_COMMANDS=true
```

You can also edit these in the in-app settings panel.

Default workspace:

```text
<Documents>/ThreeForgeAgentWorkspace
```

## Structure

```text
electron/main.cjs    window, config, Agent loop, file tools
electron/preload.cjs IPC bridge
src/App.tsx           chat UI
src/global.d.ts       bridge types
scripts/dev.mjs       Vite + Electron dev launcher
```

## Limits

- single Agent run at a time;
- six tool steps maximum;
- no shell execution;
- no remote plugin system;
- text files only;
- API key stored locally in plain text, like ThreeForge.

## License

MIT. See [LICENSE](LICENSE).
