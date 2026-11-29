// Verifies Google sign-in ID tokens from the browser (Firebase Auth).
// Loaded lazily so the rest of the API works when Firebase is not configured.
import { httpError } from './utils.js';

let authPromise = null;

async function getAuth() {
  if (!authPromise) {
    authPromise = (async () => {
      const encoded = process.env.FIREBASE_SERVICE_ACCOUNT;
      if (!encoded) throw httpError(503, 'Google sign-in is not set up yet.');
      const { initializeApp, getApps, cert } = await import('firebase-admin/app');
      const { getAuth: adminAuth } = await import('firebase-admin/auth');
      const serviceAccount = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
      const app = getApps()[0] || initializeApp({
        credential: cert(serviceAccount),
        projectId: process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id,
      });
      return adminAuth(app);
    })().catch((err) => {
      authPromise = null;
      throw err;
    });
  }
  return authPromise;
}

export async function verifyGoogleIdToken(idToken) {
  const auth = await getAuth();
  try {
    return await auth.verifyIdToken(idToken);
  } catch {
    throw httpError(401, 'Google sign-in could not be verified. Please try again.');
  }
}
