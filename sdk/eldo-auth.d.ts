/** TypeScript declarations for eldo-ai Auth, Profiles & Chrome Bookmark Importer */

export interface EldoServiceSpec {
  id: string;
  name: string;
  nameKo: string;
  loginUrl: string;
  checkUrl: string;
  domains: string[];
  cookieNames: string[];
  loginUrlPattern?: string;
  noteKo?: string;
}

export interface EldoServiceAuthStatus {
  id: string;
  name: string;
  nameKo: string;
  status: "logged_in" | "logged_out" | "maybe_expired" | "unknown_locked" | "login_opened";
  cookieFileLocked: boolean;
  matchedDomains: string[];
  matchedCookies: string[];
  lastLoginAt: string | null;
  loginUrl: string;
}

export interface EldoAuthStatusReport {
  home: string;
  profile: string;
  profileDir: string;
  cookieFile: string | null;
  loggedInCount: number;
  total: number;
  services: EldoServiceAuthStatus[];
}

export interface EldoProfileInfo {
  name: string;
  active: boolean;
  description: string;
  createdAt: string | null;
  path: string;
  exists: boolean;
  bookmarksCount: number;
  bookmarkFolders: number;
  hasCookies: boolean;
}

export interface LocalBrowserProfile {
  dirName: string;
  displayName: string;
  account: string | null;
  bookmarksFile: string | null;
  bookmarksCount: number;
  bookmarkFolders: number;
}

export interface LocalBrowserInfo {
  id: string;
  label: string;
  root: string;
  profiles: LocalBrowserProfile[];
  totalBookmarks: number;
}

export interface BookmarkImportReport {
  ok: boolean;
  dryRun: boolean;
  mode: "merge" | "folder" | "replace";
  browser: string;
  browserLabel: string;
  targetProfile: string;
  targetBookmarksFile: string;
  backupFile: string | null;
  importedFrom: Array<{
    dirName: string;
    displayName: string;
    sourceBookmarks: number;
    addedUrls: number;
    addedFolders: number;
    skippedDuplicates: number;
  }>;
  addedUrls: number;
  addedFolders: number;
  skippedDuplicates: number;
  totalAfter: { urls: number; folders: number };
}

export function listServices(opts?: { home?: string }): EldoServiceSpec[];
export function getService(id: string, opts?: { home?: string }): EldoServiceSpec | null;
export function recordAuthState(
  serviceId: string,
  status: string,
  opts?: { home?: string; profile?: string; note?: string },
): { status: string; updatedAt: string; note?: string };
export function checkAuthStatus(opts?: { home?: string; profile?: string; serviceIds?: string[] | null }): EldoAuthStatusReport;
export function loginService(
  serviceIdOrUrl: string,
  opts?: { home?: string; connectAiHome?: string; profile?: string; mode?: "ext" | "cdp"; silent?: boolean },
): Promise<Record<string, unknown>>;

export function getActiveProfileName(opts?: { home?: string }): string;
export function resolveProfileDir(opts?: { home?: string; profile?: string }): string;
export function countBookmarksTree(data: Record<string, unknown>): { urls: number; folders: number };
export function listProfiles(opts?: { home?: string }): { home: string; active: string; profiles: EldoProfileInfo[] };
export function createProfile(
  name: string,
  opts?: { home?: string; description?: string },
): { name: string; path: string; description: string; createdAt: string };
export function useProfile(
  name: string,
  opts?: { home?: string; connectAiHome?: string },
): { active: string; path: string; launcherPath: string | null };
export function deleteProfile(
  name: string,
  opts?: { home?: string },
): { deleted: string; existed: boolean; active: string };

export function discoverLocalBrowsers(opts?: {
  platform?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
  customRoots?: Array<{ id: string; label: string; root: string }> | null;
}): LocalBrowserInfo[];
export function mergeChromeBookmarks(
  sourceDoc: Record<string, unknown>,
  targetDoc?: Record<string, unknown> | null,
  opts?: { mode?: "merge" | "folder" | "replace"; folderName?: string },
): { merged: Record<string, unknown>; stats: { addedUrls: number; addedFolders: number; skippedDuplicates: number; totalAfter: { urls: number; folders: number } } };
export function importBookmarks(opts?: {
  browser?: string;
  sourceProfile?: string;
  allProfiles?: boolean;
  home?: string;
  targetProfile?: string;
  mode?: "merge" | "folder" | "replace";
  folderName?: string | null;
  dryRun?: boolean;
  customRoots?: Array<{ id: string; label: string; root: string }> | null;
}): BookmarkImportReport;
