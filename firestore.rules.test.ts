import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('Dirty Dozen security invariants are enforced in firestore.rules', () => {
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /data\.consentConfirmed == true/);
  assert.match(rulesContent, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /isValidId\(beaconId\)/);
  assert.match(rulesContent, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180/);
  assert.match(rulesContent, /viewers\.size\(\) <= 10/);
  assert.match(rulesContent, /existing\(\)\.ownerId == request\.auth\.uid/);
  assert.match(rulesContent, /beaconData\.sharingEnabled == true/);
  assert.match(rulesContent, /allow update: if false;/);
});
