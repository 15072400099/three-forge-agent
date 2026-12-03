export interface AgentStatus {
  configured: boolean;
  model: string;
  baseURL: string;
  workspace: string;
  allowCommands: boolean;
  configPath: string;
}

export interface AgentConfigInput {
  apiKey: string;
  model: string;
  baseURL: string;
  workspace: string;
  allowCommands: boolean;
}

export interface AgentMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface AgentRunResult {
  content: string;
  steps: number;
  executions: Array<{ name: string; ok: boolean; result: unknown }>;
}

declare global {
  interface Window {
    threeForgeAgent?: {
      status(): Promise<AgentStatus>;
      saveConfig(config: AgentConfigInput): Promise<AgentStatus>;
      run(prompt: string): Promise<AgentRunResult>;
      history(): Promise<AgentMessage[]>;
      saveHistory(messages: AgentMessage[]): Promise<boolean>;
      clearHistory(): Promise<boolean>;
      openWorkspace(): Promise<string>;
    };
  }
}
