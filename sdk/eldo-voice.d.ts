export const VOICE_BACKEND_SCRIPT: string;

export interface VoiceGuardConfig {
  engine: string;
  model: string;
  threshold: number;
  requireWakeWord: boolean;
  wakeWords: string[];
  serviceUrl: string;
  geminiModel: string;
  geminiApiKeyEnv: string;
  pythonBin: string | null;
  openGoogleCalendarOnAdd: boolean;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  notes: string;
  source: string;
  createdAt: string;
  updatedAt?: string;
  googleCalendarUrl: string;
}

export function resolveVoiceDir(opts?: { assistantHome?: string; connectAiHome?: string; voiceDir?: string }): string;
export function resolveCalendarFile(opts?: { assistantHome?: string; connectAiHome?: string }): string;
export function loadVoiceGuardConfig(opts?: { assistantHome?: string; connectAiHome?: string; voiceDir?: string }): VoiceGuardConfig;
export function saveVoiceGuardConfig(patch: Partial<VoiceGuardConfig>, opts?: { assistantHome?: string; connectAiHome?: string; voiceDir?: string }): VoiceGuardConfig;
export function readVoiceAuditLog(opts?: { limit?: number; assistantHome?: string; connectAiHome?: string; voiceDir?: string }): Array<Record<string, unknown>>;
export function formatLocalDate(d?: Date): string;
export function buildGoogleCalendarLink(event: Partial<CalendarEvent>): string;
export function listCalendarEvents(opts?: { date?: string; from?: string; to?: string; query?: string; assistantHome?: string; connectAiHome?: string }): { ok: boolean; total: number; count: number; file: string; events: CalendarEvent[] };
export function addCalendarEvent(event: { title: string; date?: string; startTime?: string; endTime?: string; location?: string; notes?: string; source?: string }, opts?: { assistantHome?: string; connectAiHome?: string }): { ok: boolean; event: CalendarEvent; file: string };
export function updateCalendarEvent(id: string, patch: Partial<CalendarEvent>, opts?: { assistantHome?: string; connectAiHome?: string }): { ok: boolean; event?: CalendarEvent; error?: string; file?: string };
export function deleteCalendarEvent(idOrQuery: string, opts?: { date?: string; assistantHome?: string; connectAiHome?: string }): { ok: boolean; deletedCount: number; deleted: CalendarEvent[]; file: string; error?: string };
export function exportCalendarIcs(opts?: { assistantHome?: string; connectAiHome?: string }): string;
export function checkWakeWord(transcript: string, wakeWords?: string[], now?: Date): { matched: boolean; matchedWord: string | null };
export function parseKoreanCalendarIntent(rawText: string, now?: Date): { intent: string; calendar: Record<string, string>; command: string };
export function getVoiceGuardStatus(opts?: { assistantHome?: string; connectAiHome?: string; voiceDir?: string }): Promise<Record<string, unknown>>;
export function enrollOwnerVoice(params: { audioBuffer: Buffer; filename?: string; label?: string; append?: boolean }, opts?: { assistantHome?: string; connectAiHome?: string; voiceDir?: string }): Promise<Record<string, unknown>>;
export function resetOwnerVoice(opts?: { assistantHome?: string; connectAiHome?: string; voiceDir?: string }): Promise<Record<string, unknown>>;
export function verifySpeakerVoice(params: { audioBuffer: Buffer; filename?: string; threshold?: number }, opts?: { assistantHome?: string; connectAiHome?: string; voiceDir?: string }): Promise<Record<string, unknown>>;
export function analyzeAudioWithGeminiDirect(params: { audioBuffer: Buffer; mimeType?: string; model?: string; apiKey?: string; wakeWords?: string[]; requireWakeWord?: boolean; now?: Date }): Promise<Record<string, unknown>>;
export function verifyAndExecuteVoiceCommand(params: Record<string, unknown>): Promise<Record<string, unknown>>;
