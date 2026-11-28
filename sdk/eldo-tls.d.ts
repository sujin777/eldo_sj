export interface LocalTlsResult {
  ok: boolean;
  reused: boolean;
  generator: string;
  certPath: string;
  keyPath: string;
  lanIps?: string[];
  cert: string;
  key: string;
}

export function ensureLocalTlsCert(opts?: {
  certDir?: string;
  certPath?: string | null;
  keyPath?: string | null;
  lanIps?: Array<string | { address: string }>;
  force?: boolean;
  assistantHome?: string;
  connectAiHome?: string;
}): LocalTlsResult;
