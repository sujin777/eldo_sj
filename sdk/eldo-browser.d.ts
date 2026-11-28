/** TypeScript declarations for eldo-ai Browser Installer, Patcher & Launcher */

export interface EngineTargetInfo {
  dirName: string;
  label: string;
  url: string;
  file: string;
  innerDir?: string;
  archive: "zip" | "dmg";
}

export interface CabRuntimeInfo {
  version: string;
  dir: string;
  cabBin: string;
  daemonFile: string;
}

export interface PatchReport {
  runtimesFound: number;
  patchedFiles: Array<{ version: string; file: string; fixes: string[] }>;
  alreadyPatched: Array<{ version: string; file: string }>;
  skipped: Array<{ version: string; file: string; reason: string }>;
}

export interface EnsureEngineResult {
  installed: boolean;
  downloaded: boolean;
  enginePath: string;
  home: string;
  target?: string;
}

export interface VisibilityCheck {
  checked: boolean;
  visible: boolean | null;
  handle: number | null;
}

export interface CleanRuntimeReport {
  home: string;
  removed: string[];
  preserved: string[];
  locked?: Array<{ name: string; path: string; error: string; message: string }>;
}

export const ENGINE_PREFIX: string;
export const ENGINE_TARGETS: Record<string, EngineTargetInfo>;
export const PRESERVED_PERSONAL_ENTRIES: string[];
export const CLEANABLE_RUNTIME_ENTRIES: string[];

export function currentEngineTarget(platform?: string, arch?: string): EngineTargetInfo | null;
export function resolveConnectAiHome(connectAiHome?: string): string;
export function unpackedExtensionId(dir: string, platform?: string): string;
export function findInstalledEngine(opts?: { home?: string; platform?: string; arch?: string }): string | null;
export function findCabRuntime(opts?: { connectAiHome?: string }): CabRuntimeInfo | null;
export function patchConnectAiBrowser(opts?: { connectAiHome?: string }): PatchReport;
export function ensureBrowserProfile(opts?: { home?: string }): { home: string; profileDir: string; configFile: string };
export function stopEngineProcesses(opts?: { home?: string }): { stopped: number };
export function cleanBrowserRuntime(opts?: { home?: string; includeEngine?: boolean }): CleanRuntimeReport;
export interface DesktopShortcutResult {
  created: boolean;
  path: string;
  desktopDir: string;
  platform: string;
  fallback?: boolean;
}

export function resolveDesktopDir(opts?: { desktopDir?: string; platform?: string }): string;
export function createDesktopShortcut(opts: {
  home?: string;
  launcherPath: string;
  enginePath?: string | null;
  desktopDir?: string | null;
  name?: string;
  platform?: string;
}): DesktopShortcutResult;
export function installGoogleFixExtension(opts?: { home?: string }): { installed: boolean; path: string | null };
export function writeBrowserLauncher(opts: {
  home?: string;
  enginePath: string;
  cabBin?: string | null;
  platform?: string;
}): string;
export function ensureBrowserEngine(opts?: {
  home?: string;
  connectAiHome?: string;
  force?: boolean;
  cleanReinstall?: boolean;
  keepEngine?: boolean;
  silent?: boolean;
  onProgress?: ((msg: string) => void) | null;
}): Promise<EnsureEngineResult & { cleanReinstalled?: boolean; cleaned?: CleanRuntimeReport | null }>;
export function checkWindowsVisibility(pid: number): VisibilityCheck;
export function startBrowser(opts?: {
  home?: string;
  connectAiHome?: string;
  mode?: "ext" | "cdp";
  url?: string | null;
  mobile?: boolean;
  silent?: boolean;
  autoInstall?: boolean;
}): Promise<Record<string, unknown>>;
export function stopBrowser(opts?: { home?: string; connectAiHome?: string }): Promise<Record<string, unknown>>;
