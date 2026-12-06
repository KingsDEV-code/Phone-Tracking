import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterBeacons,
  findMatchingBeacon,
  formatRelativeTime,
  generateShareCode,
  haversineDistanceKm,
  normalizePhoneNumber,
  parseViewerEmails,
  SEED_BEACONS,
  validateCoordinates,
  validateGmailAddress,
  validatePhoneNumber,
} from './tracking';

test('normalizePhoneNumber standardizes 10-digit and international numbers', () => {
  assert.equal(normalizePhoneNumber('(415) 555-0142'), '+14155550142');
  assert.equal(normalizePhoneNumber('+44 20 7946 0958'), '+442079460958');
  assert.equal(normalizePhoneNumber(''), '');
});

test('validatePhoneNumber enforces digit count and rejects letters', () => {
  const valid = validatePhoneNumber('+1 415 890 2211');
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized, '+14158902211');

  const tooShort = validatePhoneNumber('12345');
  assert.equal(tooShort.valid, false);

  const letters = validatePhoneNumber('415-ABC-1234');
  assert.equal(letters.valid, false);
});

test('validateGmailAddress normalizes case and rejects invalid emails', () => {
  const ok = validateGmailAddress('  Elena.Vance@Gmail.com ');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'elena.vance@gmail.com');

  const bad = validateGmailAddress('not-an-email');
  assert.equal(bad.valid, false);
});

test('validateCoordinates enforces [-90,90] and [-180,180]', () => {
  assert.equal(validateCoordinates(37.7749, -122.4194).valid, true);
  assert.equal(validateCoordinates(91, 0).valid, false);
  assert.equal(validateCoordinates(0, -181).valid, false);
});

test('findMatchingBeacon locates beacons by phone, gmail, or share code', () => {
  const byPhone = findMatchingBeacon(SEED_BEACONS, '4155550142');
  assert.equal(byPhone?.id, 'demo-sf-phone');

  const byGmail = findMatchingBeacon(SEED_BEACONS, 'MAYA.CHEN@GMAIL.COM');
  assert.equal(byGmail?.id, 'demo-maya-gmail');

  const byCode = findMatchingBeacon(SEED_BEACONS, 'bl-5103-ok');
  assert.equal(byCode?.id, 'demo-oakland-phone');

  assert.equal(findMatchingBeacon(SEED_BEACONS, 'unknown@gmail.com'), null);
});

test('filterBeacons filters by type, active state, and search text', () => {
  assert.equal(filterBeacons(SEED_BEACONS, 'phone', '').length, 2);
  assert.equal(filterBeacons(SEED_BEACONS, 'gmail', '').length, 1);
  assert.equal(filterBeacons(SEED_BEACONS, 'active', '').length, 2);
  assert.equal(filterBeacons(SEED_BEACONS, 'all', 'oakland').length, 1);
});

test('parseViewerEmails validates comma-separated emails and cap', () => {
  const parsed = parseViewerEmails('a@gmail.com, B@GMAIL.COM, a@gmail.com');
  assert.deepEqual(parsed.emails, ['a@gmail.com', 'b@gmail.com']);

  const invalid = parseViewerEmails('ok@gmail.com, bad-email');
  assert.ok(invalid.error);
});

test('haversineDistanceKm computes realistic great-circle distance', () => {
  const dist = haversineDistanceKm(
    { lat: 37.7897, lng: -122.3972 },
    { lat: 37.8044, lng: -122.2712 },
  );
  assert.ok(dist > 10 && dist < 13);
});

test('generateShareCode matches security rule pattern', () => {
  const code = generateShareCode('seed-123');
  assert.match(code, /^[A-Z0-9\-]{6,24}$/);
});

test('formatRelativeTime formats seconds, minutes, and hours', () => {
  const now = 1000000;
  assert.equal(formatRelativeTime(now - 10_000, now), 'Just now');
  assert.equal(formatRelativeTime(now - 5 * 60_000, now), '5m ago');
  assert.equal(formatRelativeTime(now - 3 * 3600_000, now), '3h ago');
});
