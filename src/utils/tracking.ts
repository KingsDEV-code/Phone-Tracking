import type { BeaconFilter, BeaconRecord, LocationPingRecord } from '../types';

export const MAX_LABEL_LENGTH = 80;
export const MAX_IDENTIFIER_LENGTH = 160;
export const MAX_AREA_LABEL_LENGTH = 140;
export const MAX_VIEWER_EMAILS = 10;

export function normalizePhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (hasPlus) {
    return `+${digits}`;
  }
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  return `+${digits}`;
}

export function validatePhoneNumber(raw: string): {
  valid: boolean;
  normalized: string;
  display: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, normalized: '', display: '', error: 'Enter a phone number to register.' };
  }
  if (/[a-zA-Z]/.test(trimmed)) {
    return { valid: false, normalized: '', display: '', error: 'Phone numbers cannot contain letters.' };
  }
  const normalized = normalizePhoneNumber(trimmed);
  const digits = normalized.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return {
      valid: false,
      normalized: '',
      display: '',
      error: 'Enter a valid phone number with 7 to 15 digits (e.g. +1 415 555 0192).',
    };
  }
  return {
    valid: true,
    normalized,
    display: trimmed,
  };
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateGmailAddress(raw: string): {
  valid: boolean;
  normalized: string;
  display: string;
  error?: string;
} {
  const normalized = normalizeEmail(raw);
  if (!normalized) {
    return { valid: false, normalized: '', display: '', error: 'Enter a Gmail address to register.' };
  }
  const emailRegex = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
  if (!emailRegex.test(normalized) || normalized.length > MAX_IDENTIFIER_LENGTH) {
    return {
      valid: false,
      normalized: '',
      display: '',
      error: 'Enter a valid Gmail address (e.g. alex.rivera@gmail.com).',
    };
  }
  return {
    valid: true,
    normalized,
    display: normalized,
  };
}

export function validateCoordinates(
  lat: number,
  lng: number,
): { valid: boolean; error?: string } {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { valid: false, error: 'Latitude and longitude must be valid numbers.' };
  }
  if (lat < -90 || lat > 90) {
    return { valid: false, error: 'Latitude must be between -90 and 90.' };
  }
  if (lng < -180 || lng > 180) {
    return { valid: false, error: 'Longitude must be between -180 and 180.' };
  }
  return { valid: true };
}

export function parseViewerEmails(raw: string): { emails: string[]; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { emails: [] };
  const parts = trimmed
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  const unique = Array.from(new Set(parts));
  if (unique.length > MAX_VIEWER_EMAILS) {
    return {
      emails: [],
      error: `You can authorize at most ${MAX_VIEWER_EMAILS} viewer email addresses.`,
    };
  }
  const emailRegex = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
  for (const email of unique) {
    if (!emailRegex.test(email) || email.length > 200) {
      return {
        emails: [],
        error: `Invalid authorized viewer email: "${email}".`,
      };
    }
  }
  return { emails: unique };
}

export function generateShareCode(seed?: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let hash = 2166136261;
  const source = seed ?? `${Date.now()}-${Math.random()}`;
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const pick = (offset: number) => alphabet[Math.abs((hash >>> offset) + offset) % alphabet.length];
  const block1 = `${pick(0)}${pick(4)}${pick(8)}${pick(12)}`;
  const block2 = `${pick(16)}${pick(20)}`;
  return `BL-${block1}-${block2}`;
}

export function findMatchingBeacon(
  beacons: BeaconRecord[],
  rawQuery: string,
): BeaconRecord | null {
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;
  const upperCode = trimmed.toUpperCase();
  const normalizedEmail = normalizeEmail(trimmed);
  const normalizedPhone = normalizePhoneNumber(trimmed);

  for (const beacon of beacons) {
    if (beacon.shareCode.toUpperCase() === upperCode) {
      return beacon;
    }
    if (beacon.identifierType === 'gmail' && beacon.normalizedIdentifier === normalizedEmail) {
      return beacon;
    }
    if (beacon.identifierType === 'phone' && normalizedPhone && beacon.normalizedIdentifier === normalizedPhone) {
      return beacon;
    }
  }
  return null;
}

export function filterBeacons(
  beacons: BeaconRecord[],
  filter: BeaconFilter,
  search: string,
): BeaconRecord[] {
  const q = search.trim().toLowerCase();
  const qDigits = search.replace(/\D/g, '');

  return beacons.filter((beacon) => {
    if (filter === 'phone' && beacon.identifierType !== 'phone') return false;
    if (filter === 'gmail' && beacon.identifierType !== 'gmail') return false;
    if (filter === 'active' && !beacon.sharingEnabled) return false;

    if (!q) return true;
    const matchesText =
      beacon.identifier.toLowerCase().includes(q) ||
      beacon.normalizedIdentifier.toLowerCase().includes(q) ||
      beacon.label.toLowerCase().includes(q) ||
      beacon.areaLabel.toLowerCase().includes(q) ||
      beacon.shareCode.toLowerCase().includes(q);
    if (matchesText) return true;
    if (qDigits.length >= 3 && beacon.identifierType === 'phone') {
      return beacon.normalizedIdentifier.replace(/\D/g, '').includes(qDigits);
    }
    return false;
  });
}

export function haversineDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatRelativeTime(timestampMs: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
}

const BASE_TIME = 1796550000000;

export const SEED_BEACONS: BeaconRecord[] = [
  {
    id: 'demo-sf-phone',
    ownerId: 'local-preview',
    ownerEmail: 'preview@beaconline.local',
    identifier: '+1 (415) 555-0142',
    normalizedIdentifier: '+14155550142',
    identifierType: 'phone',
    label: 'Primary Field Phone',
    shareCode: 'BL-4158-SF',
    sharingEnabled: true,
    consentConfirmed: true,
    lat: 37.7897,
    lng: -122.3972,
    accuracyMeters: 14,
    areaLabel: 'Financial District, San Francisco, CA',
    authorizedViewerEmails: ['dispatch@gmail.com'],
    createdAtMs: BASE_TIME - 1000 * 60 * 180,
    updatedAtMs: BASE_TIME - 1000 * 60 * 4,
  },
  {
    id: 'demo-maya-gmail',
    ownerId: 'local-preview',
    ownerEmail: 'preview@beaconline.local',
    identifier: 'maya.chen@gmail.com',
    normalizedIdentifier: 'maya.chen@gmail.com',
    identifierType: 'gmail',
    label: 'Maya Transit Tablet',
    shareCode: 'BL-2069-MA',
    sharingEnabled: true,
    consentConfirmed: true,
    lat: 37.7694,
    lng: -122.4862,
    accuracyMeters: 22,
    areaLabel: 'Golden Gate Park, San Francisco, CA',
    authorizedViewerEmails: ['alex.rivera@gmail.com'],
    createdAtMs: BASE_TIME - 1000 * 60 * 240,
    updatedAtMs: BASE_TIME - 1000 * 60 * 18,
  },
  {
    id: 'demo-oakland-phone',
    ownerId: 'local-preview',
    ownerEmail: 'preview@beaconline.local',
    identifier: '+1 (510) 555-0189',
    normalizedIdentifier: '+15105550189',
    identifierType: 'phone',
    label: 'Courier Spare Unit',
    shareCode: 'BL-5103-OK',
    sharingEnabled: false,
    consentConfirmed: true,
    lat: 37.8044,
    lng: -122.2712,
    accuracyMeters: 35,
    areaLabel: 'Downtown Oakland, CA',
    authorizedViewerEmails: [],
    createdAtMs: BASE_TIME - 1000 * 60 * 600,
    updatedAtMs: BASE_TIME - 1000 * 60 * 95,
  },
];

export const SEED_PINGS: Record<string, LocationPingRecord[]> = {
  'demo-sf-phone': [
    {
      id: 'ping-sf-3',
      beaconId: 'demo-sf-phone',
      ownerId: 'local-preview',
      lat: 37.7897,
      lng: -122.3972,
      accuracyMeters: 14,
      areaLabel: 'Financial District, San Francisco, CA',
      source: 'gps',
      recordedAtMs: BASE_TIME - 1000 * 60 * 4,
    },
    {
      id: 'ping-sf-2',
      beaconId: 'demo-sf-phone',
      ownerId: 'local-preview',
      lat: 37.7849,
      lng: -122.4074,
      accuracyMeters: 18,
      areaLabel: 'Union Square, San Francisco, CA',
      source: 'gps',
      recordedAtMs: BASE_TIME - 1000 * 60 * 42,
    },
    {
      id: 'ping-sf-1',
      beaconId: 'demo-sf-phone',
      ownerId: 'local-preview',
      lat: 37.7765,
      lng: -122.4167,
      accuracyMeters: 25,
      areaLabel: 'Civic Center, San Francisco, CA',
      source: 'manual',
      recordedAtMs: BASE_TIME - 1000 * 60 * 110,
    },
  ],
  'demo-maya-gmail': [
    {
      id: 'ping-maya-2',
      beaconId: 'demo-maya-gmail',
      ownerId: 'local-preview',
      lat: 37.7694,
      lng: -122.4862,
      accuracyMeters: 22,
      areaLabel: 'Golden Gate Park, San Francisco, CA',
      source: 'gps',
      recordedAtMs: BASE_TIME - 1000 * 60 * 18,
    },
    {
      id: 'ping-maya-1',
      beaconId: 'demo-maya-gmail',
      ownerId: 'local-preview',
      lat: 37.7749,
      lng: -122.4445,
      accuracyMeters: 30,
      areaLabel: 'Panhandle Corridor, San Francisco, CA',
      source: 'gps',
      recordedAtMs: BASE_TIME - 1000 * 60 * 75,
    },
  ],
  'demo-oakland-phone': [
    {
      id: 'ping-oak-1',
      beaconId: 'demo-oakland-phone',
      ownerId: 'local-preview',
      lat: 37.8044,
      lng: -122.2712,
      accuracyMeters: 35,
      areaLabel: 'Downtown Oakland, CA',
      source: 'manual',
      recordedAtMs: BASE_TIME - 1000 * 60 * 95,
    },
  ],
};
