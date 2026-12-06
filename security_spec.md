# BeaconLine Security Specification (Phase 0)

## 1. Data Invariants
1. A `Beacon` cannot be created unless `ownerId == request.auth.uid`, `email_verified == true`, and `consentConfirmed == true`.
2. `ownerId`, `ownerEmail`, `identifier`, `normalizedIdentifier`, `identifierType`, `shareCode`, and `createdAt` are immortal fields on a `Beacon` after creation.
3. PII (`beacons`, `users/{userId}/private/info`) is strictly isolated: only the `ownerId` or an explicitly listed `authorizedViewerEmails` member (when `sharingEnabled == true`) may read a beacon or its location history.
4. `LocationPing` records in `beacons/{beaconId}/locations/{locationId}` are append-only by the parent beacon owner and cannot be updated once created.
5. All timestamps (`createdAt`, `updatedAt`, `recordedAt`) must equal `request.time`.
6. Coordinates must stay bounded (`lat` in `[-90, 90]`, `lng` in `[-180, 180]`) and all string/list lengths are strictly capped.

## 2. The "Dirty Dozen" Payloads
1. **Identity Spoofing on Create**: `{ ownerId: "other-uid", ... }` -> PERMISSION_DENIED.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` creating a beacon -> PERMISSION_DENIED.
3. **Consent Bypass**: Creating a beacon with `consentConfirmed: false` -> PERMISSION_DENIED.
4. **Shadow Field Injection**: Creating a beacon with extra `isAdmin: true` or `verifiedBypass: true` -> PERMISSION_DENIED.
5. **Path Poisoning**: Creating `/beacons/bad..id$` -> PERMISSION_DENIED.
6. **Immortal Field Mutation**: Updating `ownerId` or `createdAt` or `identifier` on an existing beacon -> PERMISSION_DENIED.
7. **Client Timestamp Forgery**: Creating a beacon with backdated `createdAt` -> PERMISSION_DENIED.
8. **Out-of-Bounds Coordinate Poisoning**: Updating `lat: 250` -> PERMISSION_DENIED.
9. **Unbounded Viewer List**: Providing 11+ emails in `authorizedViewerEmails` -> PERMISSION_DENIED.
10. **Non-Owner Mutation**: Authorized viewer attempting to update `sharingEnabled` or `lat` -> PERMISSION_DENIED.
11. **Paused Beacon Snooping**: Authorized viewer reading a beacon when `sharingEnabled == false` -> PERMISSION_DENIED.
12. **Immutable Ping Tampering**: Owner attempting to `update` an existing `locations/{locationId}` document -> PERMISSION_DENIED.
