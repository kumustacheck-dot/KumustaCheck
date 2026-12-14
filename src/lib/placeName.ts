import { useEffect, useState } from 'react';
import * as Location from 'expo-location';

// Readable place names ("Malate, Manila") for shared locations, from the phone's
// own geocoder: free and needs no Maps key, but Android only allows it once the
// app has location permission. The sharing phone (which always has permission)
// saves the name with the location; viewers fill in older locations if they can.

const cache = new Map<string, string | null>();
const pending = new Map<string, Promise<string | null>>();

const keyFor = (lat: number, lng: number) => `${lat.toFixed(4)},${lng.toFixed(4)}`;

/** Bare house numbers and plus codes are not useful as a place name. */
function isUsefulName(name: string | null | undefined): name is string {
  return !!name && !/^\d+[A-Za-z-]*$/.test(name) && !/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}/.test(name);
}

/** "Quezon Memorial Circle, Diliman, Quezon City": landmark or street, area, city (at most three parts). */
export function formatAddress(a: Location.LocationGeocodedAddress): string | null {
  const first = isUsefulName(a.name) ? a.name : a.street ? [a.streetNumber, a.street].filter(Boolean).join(' ') : null;
  const parts: string[] = [];
  for (const part of [first, a.district, a.city ?? a.subregion, a.region]) {
    if (!part || parts.some((p) => p.toLowerCase() === part.toLowerCase())) continue;
    parts.push(part);
    if (parts.length === 3) break;
  }
  return parts.length ? parts.join(', ') : null;
}

async function hasPermission(): Promise<boolean> {
  const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
  return !!perm?.granted;
}

/** Place name for a point, or null (no permission, offline, or nothing found). Never asks for permission. */
export function placeNameFor(latitude: number, longitude: number): Promise<string | null> {
  const key = keyFor(latitude, longitude);
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null);
  let p = pending.get(key);
  if (!p) {
    p = (async () => {
      if (!(await hasPermission())) return null;
      try {
        const [first] = await Location.reverseGeocodeAsync({ latitude, longitude });
        const name = first ? formatAddress(first) : null;
        cache.set(key, name);
        return name;
      } catch {
        return null;
      } finally {
        pending.delete(key);
      }
    })();
    pending.set(key, p);
  }
  return p;
}

/** Like placeNameFor, but gives up after `ms` so sharing is never held up by a slow geocoder. */
export function placeNameWithin(latitude: number, longitude: number, ms = 4000): Promise<string | null> {
  return Promise.race([placeNameFor(latitude, longitude), new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

/** The saved place name, or one looked up on this phone (if it may). */
export function usePlaceName(point: { latitude: number; longitude: number; placeName?: string | null } | null | undefined) {
  const saved = point?.placeName ?? null;
  const lat = point?.latitude;
  const lng = point?.longitude;
  const [looked, setLooked] = useState<{ key: string; name: string | null } | null>(null);
  const key = lat != null && lng != null ? keyFor(lat, lng) : null;

  useEffect(() => {
    if (saved || lat == null || lng == null || !key) return;
    let live = true;
    placeNameFor(lat, lng).then((name) => {
      if (live) setLooked({ key, name });
    });
    return () => {
      live = false;
    };
  }, [saved, lat, lng, key]);

  if (saved) return saved;
  return looked && looked.key === key ? looked.name : null;
}

export interface AddressMatch {
  latitude: number;
  longitude: number;
  label: string;
}

/**
 * Finds places for a typed address or landmark ("SM North EDSA", "Lola's street, Marikina").
 * Searches within the Philippines unless the text names another country. Asks for location
 * permission if needed (Android's geocoder requires it). Returns at most 3 matches.
 */
export async function searchAddress(text: string): Promise<AddressMatch[] | 'no-permission'> {
  const query = text.trim();
  if (!query) return [];
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return 'no-permission';
  const q = /philippines|\bph\b/i.test(query) ? query : `${query}, Philippines`;
  const found = await Location.geocodeAsync(q).catch(() => []);
  const matches: AddressMatch[] = [];
  for (const f of found.slice(0, 3)) {
    const label = (await placeNameFor(f.latitude, f.longitude)) ?? `${f.latitude.toFixed(5)}, ${f.longitude.toFixed(5)}`;
    if (!matches.some((m) => m.label === label)) matches.push({ latitude: f.latitude, longitude: f.longitude, label });
  }
  return matches;
}
