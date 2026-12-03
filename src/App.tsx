import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { AgentConfigInput, AgentMessage, AgentStatus } from "./global";

export function App() {
  const bridge = window.threeForgeAgent;
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draft, setDraft] = useState<AgentConfigInput>({ apiKey: "", model: "", baseURL: "", workspace: "", allowCommands: true });
  const messagesRef = useRef<HTMLDivElement | null>(null);

  const refreshStatus = useCallback(async () => {
    if (!bridge) return;
    const next = await bridge.status();
    setStatus(next);
    setDraft({
      apiKey: "",
      model: next.model,
      baseURL: next.baseURL,
      workspace: next.workspace,
      allowCommands: next.allowCommands,
    });
  }, [bridge]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (!bridge) return;
    void bridge.history().then((history) => setMessages(history));
  }, [bridge]);

  useEffect(() => {
    if (!bridge) return;
    const timer = setTimeout(() => {
      void bridge.saveHistory(messages).catch(() => undefined);
    }, 250);
    return () => clearTimeout(timer);
  }, [bridge, messages]);

  useEffect(() => {
    const element = messagesRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, busy]);

  const saveSettings = async () => {
    if (!bridge) return;
    const next = await bridge.saveConfig(draft);
    setStatus(next);
    setSettingsOpen(false);
    setError(null);
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const prompt = input.trim();
    if (!bridge || !prompt || busy) return;
    setMessages((current) => [...current, { role: "user", content: prompt }]);
    setInput("");
    setBusy(true);
    setError(null);
    try {
      const result = await bridge.run(prompt);
      const tools = result.executions.length
        ? `\n\n工具：${result.executions.map((execution) => `${execution.name}${execution.ok ? " ✓" : " ✗"}`).join("、")}`
        : "";
      setMessages((current) => [...current, { role: "assistant", content: `${result.content}${tools}` }]);
    } catch (runError) {
      const message = runError instanceof Error ? runError.message : String(runError);
      setError(message);
      setMessages((current) => [...current, { role: "system", content: `请求失败：${message}` }]);
    } finally {
      setBusy(false);
    }
  };

  if (!bridge) {
    return (
      <main className="agent-shell">
        <section className="empty">
          <h1>ThreeForge Agent</h1>
          <p>请使用 Electron 桌面启动。浏览器模式没有文件与配置桥。</p>
        </section>
      </main>
    );
  }

  return (
    <main className="agent-shell">
      <header className="topbar">
        <div>
          <h1>ThreeForge Agent</h1>
          <p>{status?.configured ? `${status.model} · 本机配置` : "未配置"}</p>
        </div>
        <div className="topbar-actions">
          <button type="button" onClick={() => void bridge.openWorkspace()}>工作区</button>
          <button type="button" onClick={() => setSettingsOpen((value) => !value)}>设置</button>
          <button
            type="button"
            onClick={() => {
              void bridge.clearHistory();
              setMessages([]);
              setError(null);
            }}
            disabled={messages.length === 0 || busy}
          >
            清空
          </button>
        </div>
      </header>

      {settingsOpen ? (
        <section className="settings">
          <label>
            API Key
            <input
              type="password"
              value={draft.apiKey}
              placeholder="留空则保留当前 key"
              onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
            />
          </label>
          <label>
            Model
            <input value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })} />
          </label>
          <label>
            Base URL
            <input value={draft.baseURL} onChange={(event) => setDraft({ ...draft, baseURL: event.target.value })} />
          </label>
          <label>
            Workspace
            <input value={draft.workspace} onChange={(event) => setDraft({ ...draft, workspace: event.target.value })} />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={draft.allowCommands}
              onChange={(event) => setDraft({ ...draft, allowCommands: event.target.checked })}
            />
            允许 run_command
          </label>
          <div className="settings-actions">
            <button type="button" className="primary" onClick={() => void saveSettings()}>保存</button>
            <button type="button" onClick={() => setSettingsOpen(false)}>取消</button>
          </div>
          <p className="hint">配置保存在本机 {status?.configPath}</p>
        </section>
      ) : null}

      <div className="messages" ref={messagesRef}>
        {messages.length === 0 ? (
          <div className="empty">
            <h2>本地工作区 Agent</h2>
            <p>试试：列出工作区文件，或者创建一个 hello.txt。</p>
          </div>
        ) : (
          messages.map((message, index) => (
            <article key={index} className={`message ${message.role}`}>
              <span>{message.role === "user" ? "你" : message.role === "assistant" ? "Agent" : "系统"}</span>
              <div>{message.content}</div>
            </article>
          ))
        )}
        {busy ? <article className="message assistant"><span>Agent</span><div>思考中…</div></article> : null}
      </div>

      {error ? <p className="error">{error}</p> : null}

      <form className="composer" onSubmit={(event) => void send(event)}>
        <textarea
          rows={2}
          value={input}
          disabled={!status?.configured || busy}
          placeholder={status?.configured ? "输入任务，Enter 发送，Shift+Enter 换行" : "先在设置里填写 API Key"}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button type="submit" className="primary" disabled={!status?.configured || busy || !input.trim()}>
          {busy ? "运行中" : "发送"}
        </button>
      </form>
    </main>
  );
}
