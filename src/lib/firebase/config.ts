import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, browserLocalPersistence, getAuth, setPersistence } from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

/**
 * Public Firebase Web App configuration for project "apnamicro" (Spark plan).
 * Note: storageBucket is intentionally omitted because Spark plan does not use Cloud Storage buckets.
 */
const FIREBASE_WEB_CONFIG = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 'AIzaSyDWOUNLPAvphjB0ZDa6WD_IUCup7_vfQ7s',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'apnamicro.firebaseapp.com',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'apnamicro',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '753924594841',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:753924594841:web:c0ef6853b6ab917808ec08',
};

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (cachedApp) return cachedApp;
  cachedApp = getApps().length > 0 ? getApp() : initializeApp(FIREBASE_WEB_CONFIG);
  return cachedApp;
}

export function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  const app = getFirebaseApp();
  const auth = getAuth(app);
  if (typeof window !== 'undefined') {
    setPersistence(auth, browserLocalPersistence).catch(() => undefined);
  }
  cachedAuth = auth;
  return auth;
}

export function getFirebaseDb(): Firestore {
  if (cachedDb) return cachedDb;
  const app = getFirebaseApp();
  if (typeof window !== 'undefined') {
    try {
      cachedDb = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
      return cachedDb;
    } catch {
      cachedDb = getFirestore(app);
      return cachedDb;
    }
  }
  cachedDb = getFirestore(app);
  return cachedDb;
}

export const FIREBASE_PROJECT_ID = FIREBASE_WEB_CONFIG.projectId;
