// Firebase is configured natively from google-services.json (Android) and
// GoogleService-Info.plist (iOS): project kumustacheck-92693.
import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { getFirestore } from '@react-native-firebase/firestore';
import { getFunctions } from '@react-native-firebase/functions';
import { getStorage } from '@react-native-firebase/storage';

/** Must match REGION in functions/src/index.ts. */
export const FUNCTIONS_REGION = 'asia-southeast1';

export const app = getApp();
export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(app, FUNCTIONS_REGION);
export const storage = getStorage(app);
