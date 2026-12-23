// "A new version is available" check. Each new APK is announced in
// latest-apk.json at the root of the GitHub repo (public), so no server or
// database rule is needed: edit that file and push when a new APK is built.

import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

const LATEST_URL = 'https://raw.githubusercontent.com/kumustacheck-dot/KumustaCheck/main/latest-apk.json';

export interface LatestApk {
  version: string;
  url: string;
  notes?: string;
}

/** The version of the installed APK (runtimeVersion follows the app version). */
export function installedVersion(): string {
  return Updates.runtimeVersion ?? Constants.expoConfig?.version ?? '0.0.0';
}

/** Compares "1.10.0" and "1.9.2" by number: negative if a < b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** The newer APK, if there is one; null when up to date or offline. */
export async function fetchNewerApk(): Promise<LatestApk | null> {
  try {
    const res = await fetch(`${LATEST_URL}?t=${Date.now()}`);
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<LatestApk>;
    if (typeof data.version !== 'string' || typeof data.url !== 'string' || !data.url.startsWith('https://')) return null;
    return compareVersions(data.version, installedVersion()) > 0 ? { version: data.version, url: data.url, notes: data.notes } : null;
  } catch {
    return null;
  }
}
