/** TypeScript declarations for ELDO Mobile Web Workbench & Smartphone Remote Server */

export interface LanAddress {
  interface: string;
  address: string;
}

export interface MobileServerHandle {
  port: number;
  host: string;
  token: string;
  pin: string;
  localUrl: string;
  lanUrls: Array<{ interface: string; url: string; pairUrl: string }>;
  workspace: string;
  close: () => Promise<void>;
}

export function getLanAddresses(): LanAddress[];
export function startMobileServer(opts?: {
  host?: string;
  port?: number;
  home?: string;
  connectAiHome?: string;
  assistantHome?: string;
  token?: string | null;
  pin?: string | null;
}): Promise<MobileServerHandle>;
