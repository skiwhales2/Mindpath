import { initializeApp, getApps } from 'firebase/app';
import {
  GoogleAuthProvider,
  deleteUser,
  getAuth,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithCredential,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

function getAlternateAuth() {
  const existing = getApps().find((a) => a.name === 'mindpath-alt-auth');
  const altApp =
    existing ||
    initializeApp(
      {
        ...firebaseConfig,
        authDomain: `${firebaseConfig.projectId}.web.app`,
      },
      'mindpath-alt-auth',
    );
  return getAuth(altApp);
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

/**
 * Fallback Google Sign-In routed via `<projectId>.web.app` in case the user's
 * network, ISP, VPN, or browser shield blocks `*.firebaseapp.com`.
 * Exchanges the returned Google OAuth credential into the primary `auth` instance.
 */
export async function signInWithGoogleAlternateDomain() {
  const altAuth = getAlternateAuth();
  const result = await signInWithPopup(altAuth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  await signOut(altAuth).catch(() => undefined);
  if (!credential) {
    throw new Error('Could not obtain Google sign-in credentials from alternate domain.');
  }
  return signInWithCredential(auth, credential);
}

export async function reauthenticateCurrentUser(useAlternateDomain = false) {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to complete this action.');
  }
  if (!useAlternateDomain) {
    return reauthenticateWithPopup(user, googleProvider);
  }
  const altAuth = getAlternateAuth();
  const result = await signInWithPopup(altAuth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  await signOut(altAuth).catch(() => undefined);
  if (!credential) {
    throw new Error('Could not re-verify your Google credentials.');
  }
  return reauthenticateWithCredential(user, credential);
}

export async function deleteCurrentFirebaseAccount() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No active user session found.');
  }
  return deleteUser(user);
}

export function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const message = error instanceof Error ? error.message : String(error);

  if (code === 'auth/popup-blocked') {
    return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Sign-in popup was closed before completing. If the popup showed "refused to connect" for firebaseapp.com, try the alternate sign-in button below or check your VPN/ad-blocker/network.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error contacting Google/Firebase Auth. Check your internet connection or try the alternate sign-in button below.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This app domain is not yet authorized in Firebase Authentication settings.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Another sign-in attempt is already open. Please close extra popups and try again.';
  }
  if (code === 'auth/requires-recent-login') {
    return 'For security, please re-verify your Google sign-in before deleting your account.';
  }
  return message || 'Google sign-in could not be completed. Please try again.';
}

export async function signOutUser() {
  return signOut(auth);
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore appears offline; verify firebase-applet-config.json.');
      return false;
    }
    return true;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
