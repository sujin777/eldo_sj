export interface TailscaleStatus {
  ok: boolean;
  installed?: boolean;
  bin?: string | null;
  running: boolean;
  loggedIn: boolean;
  backendState: string;
  hostName?: string | null;
  dnsName: string | null;
  tailscaleIps: string[];
  ipv4?: string | null;
  authUrl?: string | null;
  httpsUrl: string | null;
  installHint?: string;
  stderr?: string;
}

export function findTailscaleBin(customBin?: string | null): string | null;
export function findCloudflaredBin(customBin?: string | null): string | null;
export function parseTailscaleStatus(rawJson: string | Record<string, unknown>): TailscaleStatus;
export function getTailscaleStatus(opts?: { bin?: string | null }): TailscaleStatus;
export function installTailscale(): { ok: boolean; alreadyInstalled?: boolean; exitCode?: number | null; bin?: string | null; error?: string };
export function startTailscaleServe(opts?: { port?: number; targetProtocol?: "http" | "https"; token?: string; bin?: string | null }): Record<string, unknown> & { stop: () => Promise<void> };
export function stopTailscaleServe(opts?: { bin?: string | null }): { ok: boolean; output?: string; error?: string };
export function startCloudflareTunnel(opts?: { port?: number; targetProtocol?: "http" | "https"; token?: string; timeoutMs?: number }): Promise<Record<string, unknown> & { stop: () => Promise<void> }>;
