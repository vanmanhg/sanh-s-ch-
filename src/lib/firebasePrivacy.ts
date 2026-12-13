import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface FirestoreUserExport {
  profile: Record<string, unknown> | null;
  weatherPreferences: Record<string, unknown> | null;
  diagnoses: Array<Record<string, unknown>>;
  growthJournals: Array<Record<string, unknown>>;
}

export async function exportUserFirestoreData(uid: string): Promise<FirestoreUserExport> {
  let profile: Record<string, unknown> | null = null;
  let weatherPreferences: Record<string, unknown> | null = null;
  const diagnoses: Array<Record<string, unknown>> = [];
  const growthJournals: Array<Record<string, unknown>> = [];

  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      profile = { id: userSnap.id, ...userSnap.data() };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  try {
    const weatherSnap = await getDoc(doc(db, 'weatherPreferences', uid));
    if (weatherSnap.exists()) {
      weatherPreferences = { id: weatherSnap.id, ...weatherSnap.data() };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `weatherPreferences/${uid}`);
  }

  try {
    const diagSnap = await getDocs(
      query(collection(db, 'diagnoses'), where('ownerId', '==', uid))
    );
    diagSnap.forEach(d => {
      diagnoses.push({ id: d.id, ...d.data() });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'diagnoses');
  }

  try {
    const journalSnap = await getDocs(
      query(collection(db, 'growthJournals'), where('ownerId', '==', uid))
    );
    journalSnap.forEach(d => {
      growthJournals.push({ id: d.id, ...d.data() });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'growthJournals');
  }

  return {
    profile,
    weatherPreferences,
    diagnoses,
    growthJournals,
  };
}

export async function eraseUserFirestoreData(uid: string): Promise<{
  deletedDiagnoses: number;
  deletedJournals: number;
  deletedWeatherPrefs: boolean;
  deletedProfile: boolean;
}> {
  let deletedDiagnoses = 0;
  let deletedJournals = 0;
  let deletedWeatherPrefs = false;
  let deletedProfile = false;

  try {
    const diagSnap = await getDocs(
      query(collection(db, 'diagnoses'), where('ownerId', '==', uid))
    );
    for (const item of diagSnap.docs) {
      await deleteDoc(doc(db, 'diagnoses', item.id));
      deletedDiagnoses += 1;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'diagnoses');
  }

  try {
    const journalSnap = await getDocs(
      query(collection(db, 'growthJournals'), where('ownerId', '==', uid))
    );
    for (const item of journalSnap.docs) {
      await deleteDoc(doc(db, 'growthJournals', item.id));
      deletedJournals += 1;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'growthJournals');
  }

  try {
    const weatherRef = doc(db, 'weatherPreferences', uid);
    const weatherSnap = await getDoc(weatherRef);
    if (weatherSnap.exists()) {
      await deleteDoc(weatherRef);
      deletedWeatherPrefs = true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `weatherPreferences/${uid}`);
  }

  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await deleteDoc(userRef);
      deletedProfile = true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
  }

  return {
    deletedDiagnoses,
    deletedJournals,
    deletedWeatherPrefs,
    deletedProfile,
  };
}
