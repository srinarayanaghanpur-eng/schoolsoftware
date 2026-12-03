import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function getServiceAccount() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
  }

  if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
    return {
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n")
    };
  }

  return null;
}

export function getAdminApp(): App {
  if (getApps().length) return getApps()[0];
  const serviceAccount = getServiceAccount();
  if (!serviceAccount) {
    throw new Error("Firebase Admin credentials are missing. Configure FIREBASE_SERVICE_ACCOUNT_KEY or client email/private key.");
  }
  return initializeApp({ credential: cert(serviceAccount) });
}

export function adminDb() {
  return getFirestore(getAdminApp());
}

export function adminAuth() {
  return getAuth(getAdminApp());
}

export type VerifyBearerOptions = {
  checkRevoked?: boolean;
  maxAuthAgeSeconds?: number;
};

export function isRecentAuth(authTimeSeconds: unknown, maxAuthAgeSeconds: number): boolean {
  if (!Number.isFinite(maxAuthAgeSeconds) || maxAuthAgeSeconds <= 0) return true;
  const authTime = Number(authTimeSeconds);
  if (!Number.isFinite(authTime) || authTime <= 0) return false;
  return Math.floor(Date.now() / 1000) - authTime <= maxAuthAgeSeconds;
}

export async function verifyBearerToken(request: Request, options: VerifyBearerOptions = {}) {
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : undefined;
  if (!token) return null;

  const checkRevoked =
    options.checkRevoked ??
    (process.env.STRICT_TOKEN_REVOCATION === "true" ||
      (request.method !== "GET" && request.method !== "HEAD"));

  try {
    const decoded = await adminAuth().verifyIdToken(token, checkRevoked);
    if (options.maxAuthAgeSeconds && !isRecentAuth(decoded.auth_time, options.maxAuthAgeSeconds)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export async function verifyStrictBearerToken(request: Request, maxAuthAgeSeconds?: number) {
  const configuredMaxAge = Number(process.env.STEP_UP_AUTH_MAX_AGE_SECONDS || 0);
  const effectiveMaxAge =
    maxAuthAgeSeconds ?? (Number.isFinite(configuredMaxAge) && configuredMaxAge > 0 ? configuredMaxAge : undefined);
  return verifyBearerToken(request, { checkRevoked: true, maxAuthAgeSeconds: effectiveMaxAge });
}
