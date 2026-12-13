import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, GOOGLE_WORKSPACE_SCOPES, googleAuthProvider } from '../lib/firebase';
import { ensureUserProfile } from '../lib/firebaseDiagnoses';

// Strict in-memory cache for Google Workspace OAuth access token (never persisted to storage)
let inMemoryDriveAccessToken: string | null = null;
let isPopupSignInActive = false;

interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  driveAccessToken: string | null;
  needsDriveAuth: boolean;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<User | null>;
  connectGoogleDrive: (forceConsent?: boolean) => Promise<string | null>;
  clearDriveAccessToken: () => void;
  signOutUser: () => Promise<void>;
}

const FirebaseAuthContext = createContext<FirebaseAuthContextValue | undefined>(undefined);

export const FirebaseAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(inMemoryDriveAccessToken);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async currentUser => {
      if (currentUser) {
        if (!inMemoryDriveAccessToken && !isPopupSignInActive) {
          setDriveAccessToken(null);
        } else if (inMemoryDriveAccessToken) {
          setDriveAccessToken(inMemoryDriveAccessToken);
        }

        try {
          await ensureUserProfile(currentUser);
        } catch (err) {
          console.warn('Could not sync Firestore user profile:', err);
        }
        // Authenticated backend user sync for Cloud SQL care planner & security profile
        currentUser
          .getIdToken()
          .then(idToken =>
            fetch('/api/users/sync', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                displayName: currentUser.displayName,
              }),
            })
          )
          .catch(() => {});
      } else {
        inMemoryDriveAccessToken = null;
        setDriveAccessToken(null);
      }
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const performGooglePopupAuth = useCallback(async (forceConsent = false): Promise<{ user: User; accessToken: string | null } | null> => {
    setIsSigningIn(true);
    setAuthError(null);
    isPopupSignInActive = true;
    try {
      const provider = forceConsent ? new GoogleAuthProvider() : googleAuthProvider;
      if (forceConsent) {
        GOOGLE_WORKSPACE_SCOPES.forEach(scope => provider.addScope(scope));
        provider.setCustomParameters({ prompt: 'consent' });
      }
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken || null;
      if (token) {
        inMemoryDriveAccessToken = token;
        setDriveAccessToken(token);
      }
      if (result.user) {
        await ensureUserProfile(result.user);
      }
      return { user: result.user, accessToken: token };
    } catch (error: any) {
      const code = error?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Google sign-in popup was closed before completion.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup blocked by browser. Please allow popups for this site and try again.');
      } else {
        setAuthError(error?.message || 'Google authentication failed. Please try again.');
      }
      return null;
    } finally {
      isPopupSignInActive = false;
      setIsSigningIn(false);
    }
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    const res = await performGooglePopupAuth(false);
    return res?.user || null;
  }, [performGooglePopupAuth]);

  const connectGoogleDrive = useCallback(async (forceConsent = false): Promise<string | null> => {
    const res = await performGooglePopupAuth(forceConsent);
    return res?.accessToken || null;
  }, [performGooglePopupAuth]);

  const clearDriveAccessToken = useCallback(() => {
    inMemoryDriveAccessToken = null;
    setDriveAccessToken(null);
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    inMemoryDriveAccessToken = null;
    setDriveAccessToken(null);
    await signOut(auth);
  }, []);

  const needsDriveAuth = !user || !driveAccessToken;

  return (
    <FirebaseAuthContext.Provider
      value={{
        user,
        authReady,
        isSigningIn,
        authError,
        driveAccessToken,
        needsDriveAuth,
        clearAuthError: () => setAuthError(null),
        signInWithGoogle,
        connectGoogleDrive,
        clearDriveAccessToken,
        signOutUser,
      }}
    >
      {children}
    </FirebaseAuthContext.Provider>
  );
};

export const useFirebaseAuth = (): FirebaseAuthContextValue => {
  const ctx = useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used within a FirebaseAuthProvider');
  }
  return ctx;
};
