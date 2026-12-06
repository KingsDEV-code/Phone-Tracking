import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { BeaconRecord, LocationPingRecord } from '../types';
import {
  MAX_AREA_LABEL_LENGTH,
  MAX_IDENTIFIER_LENGTH,
  MAX_LABEL_LENGTH,
  MAX_VIEWER_EMAILS,
  sanitizeId,
  SEED_BEACONS,
  SEED_PINGS,
} from '../utils/tracking';

const LOCAL_BEACONS_KEY = 'beaconline.local.beacons.v1';
const LOCAL_PINGS_KEY = 'beaconline.local.pings.v1';

function timestampToMs(value: unknown, fallbackMs: number): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    const fn = (value as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') return fn();
  }
  return fallbackMs;
}

function mapDocToBeacon(id: string, data: Record<string, unknown>): BeaconRecord {
  const now = Date.now();
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    ownerEmail: String(data.ownerEmail ?? ''),
    identifier: String(data.identifier ?? ''),
    normalizedIdentifier: String(data.normalizedIdentifier ?? ''),
    identifierType: data.identifierType === 'gmail' ? 'gmail' : 'phone',
    label: String(data.label ?? ''),
    shareCode: String(data.shareCode ?? ''),
    sharingEnabled: Boolean(data.sharingEnabled),
    consentConfirmed: Boolean(data.consentConfirmed),
    lat: Number(data.lat ?? 0),
    lng: Number(data.lng ?? 0),
    accuracyMeters: Number(data.accuracyMeters ?? 25),
    areaLabel: String(data.areaLabel ?? ''),
    authorizedViewerEmails: Array.isArray(data.authorizedViewerEmails)
      ? data.authorizedViewerEmails.map((e) => String(e))
      : [],
    createdAtMs: timestampToMs(data.createdAt, now),
    updatedAtMs: timestampToMs(data.updatedAt, now),
  };
}

function mapDocToPing(
  id: string,
  beaconId: string,
  data: Record<string, unknown>,
): LocationPingRecord {
  return {
    id,
    beaconId,
    ownerId: String(data.ownerId ?? ''),
    lat: Number(data.lat ?? 0),
    lng: Number(data.lng ?? 0),
    accuracyMeters: Number(data.accuracyMeters ?? 25),
    areaLabel: String(data.areaLabel ?? ''),
    source: data.source === 'gps' ? 'gps' : 'manual',
    recordedAtMs: timestampToMs(data.recordedAt, Date.now()),
  };
}

export function loadLocalBeacons(): BeaconRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_BEACONS_KEY);
    if (!raw) return SEED_BEACONS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return SEED_BEACONS;
    return parsed as BeaconRecord[];
  } catch {
    return SEED_BEACONS;
  }
}

export function saveLocalBeacons(beacons: BeaconRecord[]): void {
  try {
    window.localStorage.setItem(LOCAL_BEACONS_KEY, JSON.stringify(beacons));
  } catch {
    // Ignore storage quota issues in local preview mode
  }
}

export function loadLocalPings(): Record<string, LocationPingRecord[]> {
  try {
    const raw = window.localStorage.getItem(LOCAL_PINGS_KEY);
    if (!raw) return SEED_PINGS;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return SEED_PINGS;
    return parsed as Record<string, LocationPingRecord[]>;
  } catch {
    return SEED_PINGS;
  }
}

export function saveLocalPings(pings: Record<string, LocationPingRecord[]>): void {
  try {
    window.localStorage.setItem(LOCAL_PINGS_KEY, JSON.stringify(pings));
  } catch {
    // Ignore storage quota issues in local preview mode
  }
}

export async function ensureUserProfile(user: User): Promise<void> {
  const uid = sanitizeId(user.uid);
  const profilePath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;
  const displayName = (user.displayName || user.email || 'BeaconLine User').slice(0, 120);
  const email = (user.email || '').toLowerCase().slice(0, 200);

  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: false },
    ).catch(async () => {
      await updateDoc(doc(db, 'users', uid), {
        displayName,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }

  if (email) {
    try {
      await setDoc(
        doc(db, 'users', uid, 'private', 'info'),
        {
          email,
          updatedAt: serverTimestamp(),
        },
        { merge: false },
      ).catch(async () => {
        await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
          email,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}

export function subscribeOwnedBeacons(
  uid: string,
  onData: (beacons: BeaconRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'beacons';
  const q = query(
    collection(db, path),
    where('ownerId', '==', uid),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapDocToBeacon(d.id, d.data() as Record<string, unknown>),
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeSharedBeacons(
  userEmail: string,
  onData: (beacons: BeaconRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = 'beacons';
  const normalized = userEmail.trim().toLowerCase();
  const q = query(
    collection(db, path),
    where('authorizedViewerEmails', 'array-contains', normalized),
    where('sharingEnabled', '==', true),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapDocToBeacon(d.id, d.data() as Record<string, unknown>),
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeBeaconLocations(
  beaconId: string,
  onData: (pings: LocationPingRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const safeId = sanitizeId(beaconId);
  const path = `beacons/${safeId}/locations`;
  const q = query(
    collection(db, 'beacons', safeId, 'locations'),
    orderBy('recordedAt', 'desc'),
    limit(25),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const pings = snapshot.docs.map((d) =>
        mapDocToPing(d.id, safeId, d.data() as Record<string, unknown>),
      );
      onData(pings);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createFirestoreBeacon(input: {
  user: User;
  beaconId: string;
  identifier: string;
  normalizedIdentifier: string;
  identifierType: 'phone' | 'gmail';
  label: string;
  shareCode: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  areaLabel: string;
  authorizedViewerEmails: string[];
}): Promise<void> {
  const safeBeaconId = sanitizeId(input.beaconId);
  const safeUid = sanitizeId(input.user.uid);
  const beaconRef = doc(db, 'beacons', safeBeaconId);
  const pingId = sanitizeId(`ping-${Date.now()}`);
  const pingRef = doc(db, 'beacons', safeBeaconId, 'locations', pingId);

  const boundedArea = input.areaLabel.trim().slice(0, MAX_AREA_LABEL_LENGTH) || 'Registered check-in';
  const boundedLabel = input.label.trim().slice(0, MAX_LABEL_LENGTH);
  const boundedIdentifier = input.identifier.trim().slice(0, MAX_IDENTIFIER_LENGTH);
  const boundedNormalized = input.normalizedIdentifier.trim().slice(0, MAX_IDENTIFIER_LENGTH);
  const boundedViewers = input.authorizedViewerEmails.slice(0, MAX_VIEWER_EMAILS);
  const accuracy = Math.max(0, Math.min(50000, Math.round(input.accuracyMeters)));

  try {
    const batch = writeBatch(db);
    batch.set(beaconRef, {
      ownerId: safeUid,
      ownerEmail: (input.user.email || '').toLowerCase().slice(0, 200),
      identifier: boundedIdentifier,
      normalizedIdentifier: boundedNormalized,
      identifierType: input.identifierType,
      label: boundedLabel,
      shareCode: input.shareCode.toUpperCase().slice(0, 24),
      sharingEnabled: true,
      consentConfirmed: true,
      lat: input.lat,
      lng: input.lng,
      accuracyMeters: accuracy,
      areaLabel: boundedArea,
      authorizedViewerEmails: boundedViewers,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(pingRef, {
      ownerId: safeUid,
      lat: input.lat,
      lng: input.lng,
      accuracyMeters: accuracy,
      areaLabel: boundedArea,
      source: 'manual',
      recordedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `beacons/${safeBeaconId}`);
  }
}

export async function recordFirestoreLocationPing(input: {
  uid: string;
  beaconId: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  areaLabel: string;
  source: 'gps' | 'manual';
}): Promise<void> {
  const safeBeaconId = sanitizeId(input.beaconId);
  const safeUid = sanitizeId(input.uid);
  const pingId = sanitizeId(`ping-${Date.now()}`);
  const beaconRef = doc(db, 'beacons', safeBeaconId);
  const pingRef = doc(db, 'beacons', safeBeaconId, 'locations', pingId);

  const boundedArea = input.areaLabel.trim().slice(0, MAX_AREA_LABEL_LENGTH) || 'Updated check-in';
  const accuracy = Math.max(0, Math.min(50000, Math.round(input.accuracyMeters)));

  try {
    const batch = writeBatch(db);
    batch.update(beaconRef, {
      lat: input.lat,
      lng: input.lng,
      accuracyMeters: accuracy,
      areaLabel: boundedArea,
      updatedAt: serverTimestamp(),
    });
    batch.set(pingRef, {
      ownerId: safeUid,
      lat: input.lat,
      lng: input.lng,
      accuracyMeters: accuracy,
      areaLabel: boundedArea,
      source: input.source,
      recordedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `beacons/${safeBeaconId}`);
  }
}

export async function updateFirestoreBeaconSettings(input: {
  beaconId: string;
  label: string;
  sharingEnabled: boolean;
  authorizedViewerEmails: string[];
}): Promise<void> {
  const safeBeaconId = sanitizeId(input.beaconId);
  try {
    await updateDoc(doc(db, 'beacons', safeBeaconId), {
      label: input.label.trim().slice(0, MAX_LABEL_LENGTH),
      sharingEnabled: input.sharingEnabled,
      authorizedViewerEmails: input.authorizedViewerEmails.slice(0, MAX_VIEWER_EMAILS),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `beacons/${safeBeaconId}`);
  }
}

export async function deleteFirestoreBeacon(beaconId: string): Promise<void> {
  const safeBeaconId = sanitizeId(beaconId);
  try {
    const pingsSnap = await getDocs(
      query(collection(db, 'beacons', safeBeaconId, 'locations'), limit(50)),
    );
    const batch = writeBatch(db);
    for (const pingDoc of pingsSnap.docs) {
      batch.delete(pingDoc.ref);
    }
    batch.delete(doc(db, 'beacons', safeBeaconId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `beacons/${safeBeaconId}`);
  }
}
