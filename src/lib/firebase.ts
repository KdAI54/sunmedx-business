import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer, type Firestore } from 'firebase/firestore';

interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

// Loads local firebase-applet-config.json when present (AI Studio preview)
// while allowing clean builds from GitHub via VITE_FIREBASE_* env vars.
const configModules = import.meta.glob<{ default: FirebaseAppletConfig }>(
  '/firebase-applet-config.json',
  { eager: true }
);
const fileConfig = configModules['/firebase-applet-config.json']?.default;

function computeMissingVars(cfg: FirebaseAppletConfig, explicitDbId: string): string[] {
  const required: Array<[string, string]> = [
    ['VITE_FIREBASE_API_KEY', cfg.apiKey],
    ['VITE_FIREBASE_PROJECT_ID', cfg.projectId],
    ['VITE_FIREBASE_APP_ID', cfg.appId],
    ['VITE_FIREBASE_AUTH_DOMAIN', cfg.authDomain],
    ['VITE_FIREBASE_FIRESTORE_DATABASE_ID', explicitDbId],
  ];
  return required.filter(([, val]) => !val).map(([key]) => key);
}

const initialDbId =
  import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || fileConfig?.firestoreDatabaseId || '';

const firebaseConfig: FirebaseAppletConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || fileConfig?.apiKey || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || fileConfig?.authDomain || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || fileConfig?.projectId || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || fileConfig?.storageBucket || '',
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || fileConfig?.messagingSenderId || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || fileConfig?.appId || '',
  firestoreDatabaseId: initialDbId || '(default)',
};

export let missingFirebaseEnvVars: string[] = computeMissingVars(firebaseConfig, initialDbId);
export let isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let auth: Auth | null = null;
let runtimeInitPromise: Promise<boolean> | null = null;

function applyFirebaseConfig(cfg: FirebaseAppletConfig, explicitDbId: string): boolean {
  if (!cfg.apiKey || !cfg.projectId || !cfg.appId) {
    return false;
  }
  try {
    const resolvedDbId = explicitDbId || cfg.firestoreDatabaseId || '(default)';
    app = getApps().length
      ? getApp()
      : initializeApp({
          apiKey: cfg.apiKey,
          authDomain: cfg.authDomain,
          projectId: cfg.projectId,
          storageBucket: cfg.storageBucket,
          messagingSenderId: cfg.messagingSenderId,
          appId: cfg.appId,
        });
    db = getFirestore(app, resolvedDbId);
    auth = getAuth(app);
    isFirebaseConfigured = true;
    missingFirebaseEnvVars = computeMissingVars(cfg, explicitDbId);
    return true;
  } catch (error) {
    console.warn('Firebase initialization skipped due to invalid configuration.', error);
    app = null;
    db = null;
    auth = null;
    isFirebaseConfigured = false;
    return false;
  }
}

if (isFirebaseConfigured) {
  applyFirebaseConfig(firebaseConfig, initialDbId);
}

export { db, auth };

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

/**
 * Ensures Firebase is initialized, falling back to the Cloudflare Worker's
 * public GET /api/firebase-config endpoint when VITE_FIREBASE_* variables are
 * configured as Runtime variables instead of Build-time variables.
 */
export async function ensureFirebaseInitialized(): Promise<boolean> {
  if (isFirebaseConfigured && db && auth) {
    return true;
  }
  if (typeof window === 'undefined') {
    return false;
  }
  if (runtimeInitPromise) {
    return runtimeInitPromise;
  }
  runtimeInitPromise = (async () => {
    try {
      const resp = await fetch('/api/firebase-config', { cache: 'no-store' });
      if (!resp.ok || !(resp.headers.get('content-type') || '').includes('application/json')) {
        return false;
      }
      const data = (await resp.json()) as {
        ok?: boolean;
        config?: Partial<FirebaseAppletConfig>;
      };
      if (!data.ok || !data.config) {
        return false;
      }
      const runtimeCfg: FirebaseAppletConfig = {
        apiKey: String(data.config.apiKey || '').trim(),
        authDomain: String(data.config.authDomain || '').trim(),
        projectId: String(data.config.projectId || '').trim(),
        storageBucket: String(data.config.storageBucket || '').trim(),
        messagingSenderId: String(data.config.messagingSenderId || '').trim(),
        appId: String(data.config.appId || '').trim(),
        firestoreDatabaseId: String(data.config.firestoreDatabaseId || '').trim(),
      };
      const ok = applyFirebaseConfig(runtimeCfg, runtimeCfg.firestoreDatabaseId || '');
      if (ok && db) {
        testConnection();
      }
      return ok;
    } catch {
      return false;
    } finally {
      if (!isFirebaseConfigured) {
        runtimeInitPromise = null;
      }
    }
  })();
  return runtimeInitPromise;
}

if (typeof window !== 'undefined' && db) {
  testConnection();
}
