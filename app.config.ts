import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json with values that must not be committed.
 * GOOGLE_MAPS_ANDROID_API_KEY: Google Maps SDK for Android key (live family map).
 * iOS uses Apple Maps, which needs no key.
 * Set it in a local .env file or as an EAS environment variable.
 */
const mapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? '';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  // Without a key the Google Maps SDK cannot start, so map screens fall back to a list
  // (src/lib/maps.ts). The key is baked into the native build: add it, then rebuild.
  extra: { ...config.extra, mapsEnabled: mapsKey.length > 0 },
  plugins: [
    ...(config.plugins ?? []),
    ['react-native-maps', { androidGoogleMapsApiKey: mapsKey }],
  ],
});
