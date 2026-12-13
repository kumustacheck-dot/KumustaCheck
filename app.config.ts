import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json with values that must not be committed.
 * GOOGLE_MAPS_ANDROID_API_KEY: Google Maps SDK for Android key (live family map).
 * iOS uses Apple Maps, which needs no key.
 * Set it in a local .env file or as an EAS environment variable.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  plugins: [
    ...(config.plugins ?? []),
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? '' }],
  ],
});
