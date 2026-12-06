export type IdentifierType = 'phone' | 'gmail';

export type BeaconFilter = 'all' | 'phone' | 'gmail' | 'active';

export type WorkspaceTab = 'map' | 'register' | 'history' | 'privacy';

export interface BeaconRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  identifier: string;
  normalizedIdentifier: string;
  identifierType: IdentifierType;
  label: string;
  shareCode: string;
  sharingEnabled: boolean;
  consentConfirmed: boolean;
  lat: number;
  lng: number;
  accuracyMeters: number;
  areaLabel: string;
  authorizedViewerEmails: string[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LocationPingRecord {
  id: string;
  beaconId: string;
  ownerId: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  areaLabel: string;
  source: 'gps' | 'manual';
  recordedAtMs: number;
}
