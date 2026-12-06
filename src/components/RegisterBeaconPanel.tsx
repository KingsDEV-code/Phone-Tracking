import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { LocateFixed, Mail, MapPin, Phone, Search } from 'lucide-react';
import {
  useAutocompleteSuggestions,
  type PlaceSuggestionItem,
} from '../hooks/useAutocompleteSuggestions';
import type { IdentifierType } from '../types';
import { requestPrecisePosition } from '../utils/geolocation';
import {
  MAX_AREA_LABEL_LENGTH,
  MAX_LABEL_LENGTH,
  parseViewerEmails,
  validateCoordinates,
  validateGmailAddress,
  validatePhoneNumber,
} from '../utils/tracking';
import { LocationPickerMap } from './LocationPickerMap';

interface RegisterBeaconPanelProps {
  hasMapsApiKey: boolean;
  defaultEmail?: string | null;
  onSubmit: (payload: {
    identifierType: IdentifierType;
    identifier: string;
    normalizedIdentifier: string;
    label: string;
    lat: number;
    lng: number;
    accuracyMeters: number;
    areaLabel: string;
    authorizedViewerEmails: string[];
  }) => Promise<void> | void;
  onCancel: () => void;
}

export function RegisterBeaconPanel({
  hasMapsApiKey,
  defaultEmail,
  onSubmit,
  onCancel,
}: RegisterBeaconPanelProps) {
  const [identifierType, setIdentifierType] = useState<IdentifierType>('phone');
  const [identifier, setIdentifier] = useState('');
  const [label, setLabel] = useState('');
  const [latInput, setLatInput] = useState('37.7749');
  const [lngInput, setLngInput] = useState('-122.4194');
  const [accuracyInput, setAccuracyInput] = useState('18');
  const [areaLabel, setAreaLabel] = useState('San Francisco, CA');
  const [viewersInput, setViewersInput] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(
    'Detecting your exact device GPS location...',
  );
  const [detectingGps, setDetectingGps] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Places API (New) address search state
  const [addressQuery, setAddressQuery] = useState('');
  const {
    suggestions,
    isLoading: suggestionsLoading,
    error: suggestionsError,
    resetSession,
    isReady: placesReady,
  } = useAutocompleteSuggestions(hasMapsApiKey ? addressQuery : '');

  const hasManualLocationEditRef = useRef(false);

  const detectDeviceLocation = useCallback(async (isAutomatic: boolean) => {
    setDetectingGps(true);
    if (!isAutomatic) {
      setGpsStatus('Requesting exact GPS coordinates from your device...');
    }
    try {
      const pos = await requestPrecisePosition();
      if (isAutomatic && hasManualLocationEditRef.current) {
        return;
      }
      setLatInput(pos.lat.toFixed(6));
      setLngInput(pos.lng.toFixed(6));
      setAccuracyInput(String(pos.accuracyMeters));
      setAreaLabel(
        pos.isCoarse
          ? `Approximate Area (±${pos.accuracyMeters}m)`
          : `GPS Pin (±${pos.accuracyMeters}m)`,
      );
      setGpsStatus(
        pos.isCoarse
          ? `Network-estimated location detected (±${pos.accuracyMeters}m). Search your street address or click the map below for rooftop accuracy.`
          : `Exact GPS coordinates locked (±${pos.accuracyMeters}m). Drag the pin or search an address if needed.`,
      );
    } catch (err) {
      if (isAutomatic && hasManualLocationEditRef.current) {
        return;
      }
      setGpsStatus(
        err instanceof Error
          ? err.message
          : 'GPS permission denied or unavailable. Search your address or click the map below.',
      );
    } finally {
      setDetectingGps(false);
    }
  }, []);

  useEffect(() => {
    void detectDeviceLocation(true);
  }, [detectDeviceLocation]);

  const handleSelectSuggestion = async (suggestion: PlaceSuggestionItem) => {
    hasManualLocationEditRef.current = true;
    try {
      const place = suggestion.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location'],
      });
      if (place.location) {
        const nextLat = place.location.lat();
        const nextLng = place.location.lng();
        setLatInput(nextLat.toFixed(6));
        setLngInput(nextLng.toFixed(6));
        setAccuracyInput('10');
        const resolvedArea =
          place.formattedAddress || place.displayName || suggestion.text;
        setAreaLabel(resolvedArea.slice(0, MAX_AREA_LABEL_LENGTH));
        setGpsStatus(`Pin set to ${resolvedArea}.`);
      }
      setAddressQuery('');
      resetSession();
    } catch {
      setGpsStatus('Could not load details for that place. Try clicking directly on the map.');
    }
  };

  const handleMapPinChange = (nextLat: number, nextLng: number) => {
    hasManualLocationEditRef.current = true;
    setLatInput(nextLat.toFixed(6));
    setLngInput(nextLng.toFixed(6));
    setAccuracyInput('10');
    if (
      areaLabel === 'San Francisco, CA' ||
      areaLabel.startsWith('GPS Pin') ||
      areaLabel.startsWith('Approximate Area')
    ) {
      setAreaLabel('Pinned Map Location');
    }
    setGpsStatus(
      `Exact pin placed at ${nextLat.toFixed(6)}, ${nextLng.toFixed(6)}.`,
    );
  };

  const handleTypeSwitch = (nextType: IdentifierType) => {
    setIdentifierType(nextType);
    setError(null);
    if (nextType === 'gmail' && !identifier && defaultEmail) {
      setIdentifier(defaultEmail);
    } else if (nextType === 'phone' && identifier === defaultEmail) {
      setIdentifier('');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const idValidation =
      identifierType === 'phone'
        ? validatePhoneNumber(identifier)
        : validateGmailAddress(identifier);

    if (!idValidation.valid) {
      setError(idValidation.error || 'Enter a valid identifier.');
      return;
    }

    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setError('Enter a device or contact label (e.g. "Work Phone").');
      return;
    }
    if (trimmedLabel.length > MAX_LABEL_LENGTH) {
      setError(`Label must be ${MAX_LABEL_LENGTH} characters or fewer.`);
      return;
    }

    const lat = Number(latInput);
    const lng = Number(lngInput);
    const coordCheck = validateCoordinates(lat, lng);
    if (!coordCheck.valid) {
      setError(coordCheck.error || 'Enter valid coordinates.');
      return;
    }

    const viewerCheck = parseViewerEmails(viewersInput);
    if (viewerCheck.error) {
      setError(viewerCheck.error);
      return;
    }

    if (!consentChecked) {
      setError('Confirm explicit, revocable consent before registering.');
      return;
    }

    const accuracy = Number.isFinite(Number(accuracyInput))
      ? Math.max(0, Math.min(50000, Math.round(Number(accuracyInput))))
      : 20;

    setSubmitting(true);
    try {
      await onSubmit({
        identifierType,
        identifier: idValidation.display,
        normalizedIdentifier: idValidation.normalized,
        label: trimmedLabel,
        lat,
        lng,
        accuracyMeters: accuracy,
        areaLabel: areaLabel.trim().slice(0, MAX_AREA_LABEL_LENGTH) || 'Registered location',
        authorizedViewerEmails: viewerCheck.emails,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register identifier.');
    } finally {
      setSubmitting(false);
    }
  };

  const numericLat = latInput.trim() === '' ? Number.NaN : Number(latInput);
  const numericLng = lngInput.trim() === '' ? Number.NaN : Number(lngInput);

  return (
    <div className="max-w-2xl mx-auto p-6 lg:p-8">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Register Number or Gmail
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Enroll a phone number or Gmail address with explicit consent and pinpoint its exact location.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
          >
            Back to Map
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-2">
              Identifier Type
            </span>
            <div className="inline-flex p-1 bg-slate-100 rounded-lg gap-1" role="tablist" aria-label="Identifier type">
              <button
                type="button"
                role="tab"
                aria-selected={identifierType === 'phone'}
                onClick={() => handleTypeSwitch('phone')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  identifierType === 'phone'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                Phone Number
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={identifierType === 'gmail'}
                onClick={() => handleTypeSwitch('gmail')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  identifierType === 'gmail'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                Gmail Address
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="reg-identifier"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                {identifierType === 'phone' ? 'Phone Number' : 'Gmail Address'}
              </label>
              <input
                id="reg-identifier"
                type={identifierType === 'phone' ? 'tel' : 'email'}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  identifierType === 'phone' ? '+1 415 555 0192' : 'name@gmail.com'
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 font-mono"
              />
            </div>

            <div>
              <label
                htmlFor="reg-label"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Device or Contact Label
              </label>
              <input
                id="reg-label"
                type="text"
                value={label}
                maxLength={MAX_LABEL_LENGTH}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. My Primary Phone"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">
                Exact Location Pin
              </span>
              <button
                type="button"
                disabled={detectingGps}
                onClick={() => {
                  hasManualLocationEditRef.current = false;
                  void detectDeviceLocation(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                {detectingGps ? 'Detecting GPS...' : 'Use My Exact GPS'}
              </button>
            </div>

            {gpsStatus && (
              <p className="text-xs text-slate-600 leading-relaxed">{gpsStatus}</p>
            )}

            {hasMapsApiKey && placesReady && (
              <div className="relative">
                <label htmlFor="reg-address-search" className="sr-only">
                  Search street address or place
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reg-address-search"
                    type="text"
                    value={addressQuery}
                    onChange={(e) => setAddressQuery(e.target.value)}
                    placeholder="Search street address, building, or city to snap pin..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                  />
                </div>
                {suggestionsLoading && (
                  <div className="mt-1 text-xs text-slate-500">Searching places...</div>
                )}
                {suggestionsError && (
                  <div className="mt-1 text-xs text-amber-700">
                    Address search unavailable; click directly on the map or enter coordinates.
                  </div>
                )}
                {suggestions.length > 0 && (
                  <ul className="mt-1 bg-white border border-slate-200 rounded-lg shadow-sm divide-y divide-slate-100 max-h-48 overflow-y-auto">
                    {suggestions.map((item) => (
                      <li key={item.placeId}>
                        <button
                          type="button"
                          onClick={() => void handleSelectSuggestion(item)}
                          className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-blue-50 hover:text-slate-900 flex items-center gap-2"
                        >
                          <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                          <span className="truncate">{item.text}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <LocationPickerMap
              hasApiKey={hasMapsApiKey}
              lat={numericLat}
              lng={numericLng}
              onChangeCoordinates={handleMapPinChange}
            />
            <p className="text-[11px] text-slate-500">
              Click anywhere on the map or drag the blue pin to adjust your exact location.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="reg-lat"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Latitude
                </label>
                <input
                  id="reg-lat"
                  type="number"
                  step="any"
                  value={latInput}
                  onChange={(e) => {
                    hasManualLocationEditRef.current = true;
                    setLatInput(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>
              <div>
                <label
                  htmlFor="reg-lng"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Longitude
                </label>
                <input
                  id="reg-lng"
                  type="number"
                  step="any"
                  value={lngInput}
                  onChange={(e) => {
                    hasManualLocationEditRef.current = true;
                    setLngInput(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>
              <div>
                <label
                  htmlFor="reg-area"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Area Name
                </label>
                <input
                  id="reg-area"
                  type="text"
                  maxLength={MAX_AREA_LABEL_LENGTH}
                  value={areaLabel}
                  onChange={(e) => {
                    hasManualLocationEditRef.current = true;
                    setAreaLabel(e.target.value);
                  }}
                  placeholder="Street, neighborhood, or city"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-viewers"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Authorized Viewer Gmail Addresses (optional, comma-separated)
            </label>
            <input
              id="reg-viewers"
              type="text"
              value={viewersInput}
              onChange={(e) => setViewersInput(e.target.value)}
              placeholder="partner@gmail.com, dispatch@gmail.com"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
            <input
              id="reg-consent"
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              I confirm explicit, revocable consent from the holder of this phone number or Gmail address to share and view check-in locations. Sharing can be paused or deleted at any time.
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {submitting ? 'Registering...' : 'Register & Start Tracking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
