// Firebase is configured natively from google-services.json (Android) and
// GoogleService-Info.plist (iOS): project kumustacheck-92693.
// Free (Spark) plan: Authentication and Firestore only, no Cloud Functions or Storage.
import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { getFirestore } from '@react-native-firebase/firestore';

export const app = getApp();
export const auth = getAuth(app);
export const db = getFirestore(app);
