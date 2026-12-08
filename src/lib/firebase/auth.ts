import {
  AuthError,
  createUserWithEmailAndPassword,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase/config';

export interface AuthUserSummary {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
}

export function toAuthUserSummary(user: User | null): AuthUserSummary | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email?.split('@')[0] || 'Student',
    photoURL: user.photoURL || '',
  };
}

export function formatFirebaseAuthError(err: unknown): string {
  const code = (err as Partial<AuthError>)?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password. Please check your credentials.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not yet enabled in Firebase Console (Authentication → Sign-in method). You can still use Local Offline Mode right now.';
    case 'auth/configuration-not-found':
      return 'Firebase Authentication is not yet initialized in Firebase Console for project apnamicro. Enable Email/Password & Google Sign-In in Console, or use Local Offline Mode.';
    case 'auth/unauthorized-domain':
      return 'Current domain is not authorized in Firebase Authentication → Settings → Authorized domains.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing login.';
    case 'auth/network-request-failed':
      return 'Network error contacting Firebase Authentication. Check your internet connection or use Local Offline Mode.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    default: {
      const msg = err instanceof Error ? err.message : 'Authentication request failed.';
      if (/CONSUMER_SUSPENDED|API_KEY_SERVICE_BLOCKED|403/i.test(msg)) {
        return 'Firebase project "apnamicro" is temporarily suspended on Google Cloud (CONSUMER_SUSPENDED). Use Local Mode while the appeal is reviewed.';
      }
      return msg;
    }
  }
}

async function syncUserProfileDocs(user: User, isNewUser = false) {
  try {
    const db = getFirebaseDb();
    const nowIso = new Date().toISOString();
    await setDoc(
      doc(db, 'users', user.uid),
      {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email?.split('@')[0] || 'Student',
        photoURL: user.photoURL || '',
        lastLoginAt: nowIso,
        updatedAt: serverTimestamp(),
        ...(isNewUser ? { createdAt: nowIso } : {}),
      },
      { merge: true }
    );
    if (isNewUser) {
      await setDoc(
        doc(db, 'userProfiles', user.uid),
        {
          uid: user.uid,
          displayName: user.displayName || user.email?.split('@')[0] || 'Student',
          studentName: user.displayName || '',
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Firestore sync deferred';
    if (typeof console !== 'undefined') {
      console.warn('[Apna Micro] Profile sync deferred:', reason);
    }
  }
}

export async function signUpWithEmail(email: string, password: string, displayName: string): Promise<AuthUserSummary> {
  const auth = getFirebaseAuth();
  const cleanName = displayName.trim() || email.split('@')[0] || 'Student';
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
    }
    await syncUserProfileDocs(cred.user, true);
    return toAuthUserSummary(cred.user)!;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signInWithEmail(email: string, password: string): Promise<AuthUserSummary> {
  const auth = getFirebaseAuth();
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    await syncUserProfileDocs(cred.user, false);
    return toAuthUserSummary(cred.user)!;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signInWithGoogle(): Promise<AuthUserSummary | null> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(auth, provider);
    await syncUserProfileDocs(cred.user, false);
    return toAuthUserSummary(cred.user);
  } catch (err) {
    const code = (err as Partial<AuthError>)?.code || '';
    if (code === 'auth/popup-blocked') {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function completeGoogleRedirectSignIn(): Promise<AuthUserSummary | null> {
  try {
    const auth = getFirebaseAuth();
    const res = await getRedirectResult(auth);
    if (res?.user) {
      await syncUserProfileDocs(res.user, false);
      return toAuthUserSummary(res.user);
    }
    return null;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function sendResetPassword(email: string): Promise<void> {
  const auth = getFirebaseAuth();
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signOutUser(): Promise<void> {
  const auth = getFirebaseAuth();
  await signOut(auth);
}

export function subscribeToAuth(cb: (user: AuthUserSummary | null) => void): () => void {
  const auth = getFirebaseAuth();
  return onAuthStateChanged(auth, (u) => cb(toAuthUserSummary(u)));
}
