// Google sign-in through Firebase Auth. Loaded only when the Google button is pressed.
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const googleSignInAvailable = () => !!(config.apiKey && config.authDomain && config.projectId);

let modules = null;
/** Fetch the Firebase code ahead of the tap, so the popup is not blocked for opening late. */
export function preloadGoogle() {
  modules ||= Promise.all([import('firebase/app'), import('firebase/auth')]);
  return modules;
}

/** Opens the Google popup and returns a Firebase ID token for POST /api/auth/google. */
export async function getGoogleIdToken() {
  if (!googleSignInAvailable()) throw new Error('Google sign-in is not set up yet.');
  const [{ initializeApp, getApps }, { getAuth, GoogleAuthProvider, signInWithPopup, signOut }] = await preloadGoogle();
  const app = getApps()[0] || initializeApp(config);
  const auth = getAuth(app);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await signInWithPopup(auth, provider);
    const token = await result.user.getIdToken();
    signOut(auth).catch(() => {}); // our own JWT is used from here on
    return token;
  } catch (err) {
    if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
      const e = new Error('Sign-in was cancelled.');
      e.cancelled = true;
      throw e;
    }
    if (err?.code === 'auth/popup-blocked') throw new Error('Your browser blocked the Google window. Allow pop-ups and try again.');
    throw new Error('Google sign-in did not work. Please try again.');
  }
}
