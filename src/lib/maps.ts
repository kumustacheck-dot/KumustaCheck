import Constants from 'expo-constants';

/**
 * True when the app was built with a Google Maps API key (GOOGLE_MAPS_ANDROID_API_KEY, see app.config.ts).
 * Without one, rendering a MapView leaves the screen blank on Android, so map screens show a list instead.
 */
export const mapsEnabled = Constants.expoConfig?.extra?.mapsEnabled === true;
