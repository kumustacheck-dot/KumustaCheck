import * as Location from 'expo-location';
import { placeNameWithin } from './placeName';
import type { GeoPoint } from './types';

/**
 * Gets the phone's current location once, only when the user chooses to share.
 * Background location is used only for Live Location and Safe Arrival (Family Plus),
 * which the member switches on themselves; see lib/background.ts.
 * Includes a readable place name when the phone can look one up quickly.
 * Returns null if permission is refused or the location can't be read.
 */
export async function getCurrentLocation(): Promise<GeoPoint | null> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return null;
  let point: GeoPoint | null;
  try {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    point = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null };
  } catch {
    const last = await Location.getLastKnownPositionAsync();
    point = last
      ? { latitude: last.coords.latitude, longitude: last.coords.longitude, accuracy: last.coords.accuracy ?? null }
      : null;
  }
  if (!point) return null;
  const placeName = await placeNameWithin(point.latitude, point.longitude);
  return placeName ? { ...point, placeName } : point;
}
