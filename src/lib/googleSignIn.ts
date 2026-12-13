import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { GoogleAuthProvider, signInWithCredential } from '@react-native-firebase/auth';
import { auth } from './firebase';
import googleServices from '../../google-services.json';

/**
 * The "web" OAuth client (client_type 3) that Firebase adds to
 * google-services.json once the Google sign-in provider is enabled.
 * Firebase needs an ID token issued for this client.
 */
function webClientId(): string | undefined {
  type OAuthClient = { client_id: string; client_type: number };
  const clients: OAuthClient[] = (googleServices.client ?? []).flatMap(
    (c: { oauth_client?: OAuthClient[] }) => c.oauth_client ?? [],
  );
  return clients.find((c) => c.client_type === 3)?.client_id;
}

export const googleSignInAvailable = () => webClientId() != null;

export function configureGoogleSignIn() {
  const id = webClientId();
  if (id) GoogleSignin.configure({ webClientId: id });
}

/** Returns false if the user cancelled. */
export async function signInWithGoogle(): Promise<boolean> {
  if (!googleSignInAvailable()) {
    throw new Error(
      'Google sign-in isn\'t set up yet. Enable it in Firebase, then download a new google-services.json.',
    );
  }
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const res = await GoogleSignin.signIn();
  if (!isSuccessResponse(res)) return false;
  const idToken = res.data.idToken;
  if (!idToken) throw new Error('Google did not return an ID token.');
  await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
  return true;
}
