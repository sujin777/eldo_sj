/** TypeScript declarations for ELDO Personal AI Assistant (nanobot-inspired) */

export interface AssistantConfig {
  provider: "offline" | "ollama" | "openai" | "openrouter" | "anthropic" | "gemini";
  model: string;
  baseUrl: string;
  apiKeyEnv?: string;
  apiKey?: string;
  temperature?: number;
  maxToolSteps?: number;
}

export interface AssistantWorkspace {
  dir: string;
  sessionsDir: string;
  pluginsDir: string;
  created: string[];
  files: {
    soul: string;
    user: string;
    memory: string;
    heartbeat: string;
    config: string;
    schedules: string;
  };
}

export interface AssistantTool {
  name: string;
  source: string;
  description: string;
  parameters?: Record<string, unknown>;
  run: (args?: Record<string, unknown>) => Promise<unknown>;
}

export interface AssistantTurnResult {
  ok: boolean;
  topic: string;
  provider: string;
  reply: string;
  toolCalls: Array<{ name: string; args: Record<string, unknown>; result: unknown }>;
  pluginErrors: Array<{ file: string; error: string }>;
}

export function resolveAssistantHome(opts?: { assistantHome?: string; connectAiHome?: string }): string;
export function ensureAssistantWorkspace(opts?: { assistantHome?: string; connectAiHome?: string }): AssistantWorkspace;
export function loadAssistantConfig(opts?: { assistantHome?: string; connectAiHome?: string }): AssistantConfig;
export function saveAssistantConfig(patch: Partial<AssistantConfig>, opts?: { assistantHome?: string; connectAiHome?: string }): AssistantConfig;
export function appendMemory(note: string, opts?: { tag?: string; assistantHome?: string; connectAiHome?: string }): { ok: boolean; line: string; file: string };
export function searchMemory(query?: string, opts?: { assistantHome?: string; connectAiHome?: string }): { total: number; matches: string[]; file: string };
export function listTopics(opts?: { assistantHome?: string; connectAiHome?: string }): Array<{ topic: string; messageCount: number; lastMessageAt: string | null; preview: string; file: string }>;
export function readSession(topic?: string, opts?: { assistantHome?: string; connectAiHome?: string }): Array<{ ts: string; role: string; content: string }>;
export function appendSession(topic: string, role: string, content: string, meta?: Record<string, unknown>, opts?: { assistantHome?: string; connectAiHome?: string }): Record<string, unknown>;
export function listSchedules(opts?: { assistantHome?: string; connectAiHome?: string }): Array<{ id: string; title: string; cron: string; prompt: string; enabled: boolean; createdAt: string }>;
export function addSchedule(spec: { title?: string; cron?: string; prompt: string; enabled?: boolean }, opts?: { assistantHome?: string; connectAiHome?: string }): Record<string, unknown>;
export function searchEldoBookmarks(query?: string, opts?: { home?: string; profile?: string; limit?: number }): { totalReturned: number; bookmarksFile: string; items: Array<{ name: string; url: string; folder: string }> };
export function loadAssistantTools(opts?: { home?: string; connectAiHome?: string; assistantHome?: string }): Promise<{ tools: Map<string, AssistantTool>; pluginErrors: Array<{ file: string; error: string }>; pluginsDir: string }>;
export function runAssistantTurn(message: string, opts?: { topic?: string; home?: string; connectAiHome?: string; assistantHome?: string }): Promise<AssistantTurnResult>;
