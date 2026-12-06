import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  LocateFixed,
  Mail,
  MapPin,
  Pause,
  Phone,
  Play,
  Trash2,
} from 'lucide-react';
import type { BeaconRecord, LocationPingRecord } from '../types';
import { requestPrecisePosition } from '../utils/geolocation';
import {
  formatRelativeTime,
  haversineDistanceKm,
  validateCoordinates,
} from '../utils/tracking';

interface BeaconDetailPanelProps {
  beacon: BeaconRecord;
  pings: LocationPingRecord[];
  isOwner: boolean;
  onCenterMap: () => void;
  onPingLocation: (
    beaconId: string,
    coords: {
      lat: number;
      lng: number;
      accuracyMeters: number;
      areaLabel: string;
      source: 'gps' | 'manual';
    },
  ) => Promise<void> | void;
  onToggleSharing: (beacon: BeaconRecord) => Promise<void> | void;
  onDelete: (beaconId: string) => Promise<void> | void;
}

export function BeaconDetailPanel({
  beacon,
  pings,
  isOwner,
  onCenterMap,
  onPingLocation,
  onToggleSharing,
  onDelete,
}: BeaconDetailPanelProps) {
  const [copied, setCopied] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualLat, setManualLat] = useState(String(beacon.lat));
  const [manualLng, setManualLng] = useState(String(beacon.lng));
  const [manualArea, setManualArea] = useState(beacon.areaLabel);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(beacon.shareCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatusMessage(`Share code: ${beacon.shareCode}`);
    }
  };

  const handlePingGps = async () => {
    setGpsLoading(true);
    setStatusMessage(null);
    try {
      const pos = await requestPrecisePosition();
      await onPingLocation(beacon.id, {
        lat: pos.lat,
        lng: pos.lng,
        accuracyMeters: pos.accuracyMeters,
        areaLabel: pos.isCoarse ? 'Approximate Network Check-In' : 'Live GPS Check-In',
        source: 'gps',
      });
      setStatusMessage(
        `GPS check-in recorded (${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}, ±${pos.accuracyMeters}m).`,
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error
          ? err.message
          : 'GPS permission denied or unavailable. Use Log Check-In instead.',
      );
      setShowManualForm(true);
    } finally {
      setGpsLoading(false);
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const lat = Number(manualLat);
    const lng = Number(manualLng);
    const check = validateCoordinates(lat, lng);
    if (!check.valid) {
      setStatusMessage(check.error || 'Invalid coordinates.');
      return;
    }
    await onPingLocation(beacon.id, {
      lat,
      lng,
      accuracyMeters: 15,
      areaLabel: manualArea.trim() || 'Manual Check-In',
      source: 'manual',
    });
    setShowManualForm(false);
    setStatusMessage('Check-in location updated.');
  };

  const orderedPings = pings
    .slice()
    .sort((a, b) => b.recordedAtMs - a.recordedAtMs);

  return (
    <div
      data-testid="beacon-detail-panel"
      className="bg-white border-t border-slate-200 p-4 lg:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {beacon.identifierType === 'phone' ? (
              <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            ) : (
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span>{beacon.identifierType === 'phone' ? 'Registered Phone' : 'Registered Gmail'}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                beacon.sharingEnabled
                  ? 'text-emerald-700 font-medium'
                  : 'text-amber-700 font-medium'
              }
            >
              {beacon.sharingEnabled ? 'Sharing active' : 'Sharing paused'}
            </span>
          </div>
          <h2 className="text-base font-semibold text-slate-900 mt-1 truncate">
            {beacon.label}
          </h2>
          <p className="text-sm font-mono text-slate-700 truncate">
            {beacon.identifier}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCenterMap}
            aria-label="Center map on selected identifier"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5 text-blue-700" />
            Center Map
          </button>
          <button
            type="button"
            onClick={handleCopyCode}
            aria-label={`Copy share code ${beacon.shareCode}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-500" />
            )}
            {copied ? 'Copied' : beacon.shareCode}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 py-3 border-y border-slate-100 text-xs">
        <div>
          <span className="text-slate-500 block">Current Area</span>
          <span className="font-medium text-slate-900 mt-0.5 block">
            {beacon.areaLabel}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Coordinates</span>
          <span className="font-mono tabular-nums text-slate-900 mt-0.5 block">
            {beacon.lat.toFixed(5)}, {beacon.lng.toFixed(5)}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Last Ping</span>
          <span className="tabular-nums text-slate-900 mt-0.5 block">
            {formatRelativeTime(beacon.updatedAtMs)} · ±{beacon.accuracyMeters}m
          </span>
        </div>
      </div>

      {isOwner && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePingGps}
            disabled={gpsLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            {gpsLoading ? 'Locating...' : 'Ping Live GPS'}
          </button>

          <button
            type="button"
            onClick={() => {
              setManualLat(String(beacon.lat));
              setManualLng(String(beacon.lng));
              setManualArea(beacon.areaLabel);
              setShowManualForm((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <MapPin className="w-3.5 h-3.5" />
            Log Check-In
          </button>

          <button
            type="button"
            onClick={() => onToggleSharing(beacon)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {beacon.sharingEnabled ? (
              <>
                <Pause className="w-3.5 h-3.5 text-amber-600" />
                Pause Sharing
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-emerald-600" />
                Resume Sharing
              </>
            )}
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Remove ${beacon.label}`}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg transition-colors whitespace-nowrap ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                onClick={() => onDelete(beacon.id)}
                className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
              >
                Confirm Remove
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {statusMessage && (
        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
          {statusMessage}
        </p>
      )}

      {showManualForm && isOwner && (
        <form
          onSubmit={handleManualSubmit}
          className="p-3 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
        >
          <div>
            <label
              htmlFor="checkin-lat"
              className="block text-[11px] font-medium text-slate-600 mb-1"
            >
              Latitude
            </label>
            <input
              id="checkin-lat"
              type="number"
              step="any"
              value={manualLat}
              onChange={(e) => setManualLat(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="checkin-lng"
              className="block text-[11px] font-medium text-slate-600 mb-1"
            >
              Longitude
            </label>
            <input
              id="checkin-lng"
              type="number"
              step="any"
              value={manualLng}
              onChange={(e) => setManualLng(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="checkin-area"
              className="block text-[11px] font-medium text-slate-600 mb-1"
            >
              Area Note
            </label>
            <input
              id="checkin-area"
              type="text"
              value={manualArea}
              onChange={(e) => setManualArea(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
          >
            Save Check-In
          </button>
        </form>
      )}

      <div>
        <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
          <span className="font-medium text-slate-700">Recent Check-In Trail</span>
          <span className="tabular-nums">{orderedPings.length} recorded</span>
        </div>
        {orderedPings.length === 0 ? (
          <p className="text-xs text-slate-500">
            No check-in history logged yet for this identifier.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
            {orderedPings.slice(0, 4).map((ping, index) => {
              const prev = orderedPings[index + 1];
              const deltaKm = prev
                ? haversineDistanceKm(
                    { lat: prev.lat, lng: prev.lng },
                    { lat: ping.lat, lng: ping.lng },
                  )
                : null;
              return (
                <div
                  key={ping.id}
                  className="px-3 py-2 flex items-center justify-between gap-3 text-xs bg-white"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 truncate">
                      {ping.areaLabel}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      {ping.lat.toFixed(4)}, {ping.lng.toFixed(4)}
                      {deltaKm !== null ? ` · +${deltaKm.toFixed(2)} km` : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0 text-[11px] text-slate-500 tabular-nums">
                    <div>{ping.source === 'gps' ? 'GPS' : 'Manual'}</div>
                    <div>{formatRelativeTime(ping.recordedAtMs)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
