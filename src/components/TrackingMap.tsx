import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin } from 'lucide-react';
import type { BeaconRecord, LocationPingRecord } from '../types';
import { formatRelativeTime } from '../utils/tracking';

const DEFAULT_CENTER = { lat: 37.781, lng: -122.411 };

interface PolylineHandle {
  setMap: (map: unknown) => void;
}

interface TrackingMapProps {
  apiKey: string;
  beacons: BeaconRecord[];
  selectedBeacon: BeaconRecord | null;
  selectedPings: LocationPingRecord[];
  recenterNonce: number;
  onSelectBeacon: (id: string) => void;
}

function MapCameraSync({
  selectedBeacon,
  recenterNonce,
}: {
  selectedBeacon: BeaconRecord | null;
  recenterNonce: number;
}) {
  const map = useMap();
  const lastFocusedKeyRef = useRef<string | null>(null);

  const focusKey = selectedBeacon
    ? `${selectedBeacon.id}:${selectedBeacon.lat.toFixed(5)},${selectedBeacon.lng.toFixed(5)}:${recenterNonce}`
    : null;

  useEffect(() => {
    if (!map || !selectedBeacon || !focusKey) return;
    if (lastFocusedKeyRef.current === focusKey) return;
    lastFocusedKeyRef.current = focusKey;
    map.panTo({ lat: selectedBeacon.lat, lng: selectedBeacon.lng });
    if (recenterNonce > 0) {
      map.setZoom(13);
    }
  }, [map, selectedBeacon, focusKey, recenterNonce]);

  return null;
}

function TrailPolylineOverlay({
  pings,
  isActive,
}: {
  pings: LocationPingRecord[];
  isActive: boolean;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const polylineRef = useRef<PolylineHandle | null>(null);

  const trailKey = useMemo(
    () =>
      pings
        .slice()
        .sort((a, b) => a.recordedAtMs - b.recordedAtMs)
        .map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`)
        .join('|'),
    [pings],
  );

  useEffect(() => {
    if (!map || !mapsLib) return;

    if (polylineRef.current) {
      polylineRef.current.setMap(null);
      polylineRef.current = null;
    }

    if (pings.length < 2) return;

    const orderedPath = pings
      .slice()
      .sort((a, b) => a.recordedAtMs - b.recordedAtMs)
      .map((p) => ({ lat: p.lat, lng: p.lng }));

    polylineRef.current = new mapsLib.Polyline({
      path: orderedPath,
      geodesic: true,
      strokeColor: isActive ? '#1D4ED8' : '#64748B',
      strokeOpacity: 0.75,
      strokeWeight: 3,
      map,
    });

    return () => {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
        polylineRef.current = null;
      }
    };
  }, [map, mapsLib, trailKey, isActive, pings]);

  return null;
}

function BeaconMarkerItem({
  beacon,
  isSelected,
  onSelect,
}: {
  beacon: BeaconRecord;
  isSelected: boolean;
  onSelect: (id: string) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    if (!isSelected) {
      setInfoOpen(false);
    }
  }, [isSelected]);

  const handleMarkerClick = useCallback(() => {
    onSelect(beacon.id);
    setInfoOpen((prev) => (isSelected ? !prev : true));
  }, [beacon.id, isSelected, onSelect]);

  const pinBg = isSelected
    ? '#1D4ED8'
    : beacon.sharingEnabled
      ? '#16A34A'
      : '#64748B';
  const pinBorder = isSelected
    ? '#1E3A8A'
    : beacon.sharingEnabled
      ? '#15803D'
      : '#475569';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: beacon.lat, lng: beacon.lng }}
        onClick={handleMarkerClick}
        title={`${beacon.label} (${beacon.identifier})`}
        zIndex={isSelected ? 20 : 10}
      >
        <Pin
          background={pinBg}
          borderColor={pinBorder}
          glyphColor="#FFFFFF"
          glyphText={beacon.identifierType === 'phone' ? 'P' : 'G'}
          scale={isSelected ? 1.2 : 1.0}
        />
      </AdvancedMarker>
      {infoOpen && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={260}
          onCloseClick={() => setInfoOpen(false)}
        >
          <div className="p-1 text-slate-900 space-y-1">
            <div className="text-xs font-semibold text-slate-900">
              {beacon.label}
            </div>
            <div className="text-xs font-mono text-slate-700">
              {beacon.identifier}
            </div>
            <div className="text-[11px] text-slate-500">
              {beacon.areaLabel}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500">
              {beacon.lat.toFixed(4)}, {beacon.lng.toFixed(4)} ·{' '}
              {formatRelativeTime(beacon.updatedAtMs)}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapCanvasInner({
  beacons,
  selectedBeacon,
  selectedPings,
  recenterNonce,
  onSelectBeacon,
}: Omit<TrackingMapProps, 'apiKey'>) {
  const status = useApiLoadingStatus();

  if (
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div
        data-testid="map-fallback"
        className="h-full w-full bg-slate-100 flex flex-col items-center justify-center p-6 text-center"
      >
        <MapPin className="w-8 h-8 text-slate-400 mb-3" />
        <h2 className="text-base font-semibold text-slate-900">
          Map tiles unavailable right now
        </h2>
        <p className="text-sm text-slate-600 max-w-md mt-1">
          Verify your Google Maps Platform API key or quota. Registered
          coordinates remain available in the identifier panel.
        </p>
        {selectedBeacon && (
          <div className="mt-4 px-4 py-2.5 bg-white border border-slate-200 rounded-lg text-xs font-mono tabular-nums text-slate-700">
            {selectedBeacon.label}: {selectedBeacon.lat.toFixed(5)},{' '}
            {selectedBeacon.lng.toFixed(5)}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full" data-testid="tracking-map-container">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={
          selectedBeacon
            ? { lat: selectedBeacon.lat, lng: selectedBeacon.lng }
            : DEFAULT_CENTER
        }
        defaultZoom={12}
        gestureHandling="greedy"
        disableDefaultUI={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        <MapCameraSync
          selectedBeacon={selectedBeacon}
          recenterNonce={recenterNonce}
        />
        <TrailPolylineOverlay
          pings={selectedPings}
          isActive={Boolean(selectedBeacon?.sharingEnabled)}
        />
        {beacons.map((beacon) => (
          <BeaconMarkerItem
            key={beacon.id}
            beacon={beacon}
            isSelected={selectedBeacon?.id === beacon.id}
            onSelect={onSelectBeacon}
          />
        ))}
      </GoogleMap>
    </div>
  );
}

export function TrackingMap(props: TrackingMapProps) {
  if (!props.apiKey) {
    const beacon = props.selectedBeacon;
    return (
      <div
        data-testid="map-missing-key"
        className="h-full w-full bg-slate-100 flex flex-col items-center justify-center p-6 text-center"
      >
        <MapPin className="w-8 h-8 text-blue-700 mb-3" />
        <h2 className="text-base font-semibold text-slate-900">
          {beacon
            ? `${beacon.label} · ${beacon.areaLabel}`
            : 'Google Maps API key not configured'}
        </h2>
        <p className="text-sm text-slate-600 max-w-md mt-1">
          {beacon
            ? 'Embedded map requires VITE_GOOGLE_MAPS_API_KEY in deployment secrets. Exact coordinates and check-in tracking remain active.'
            : 'Configure VITE_GOOGLE_MAPS_API_KEY to render live map markers.'}
        </p>
        {beacon && (
          <div className="mt-4 flex flex-col items-center gap-2.5">
            <div className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono tabular-nums text-slate-800">
              {beacon.lat.toFixed(6)}, {beacon.lng.toFixed(6)}
            </div>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${beacon.lat},${beacon.lng}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Open Pin in Google Maps
            </a>
          </div>
        )}
      </div>
    );
  }

  return (
    <MapCanvasInner
      beacons={props.beacons}
      selectedBeacon={props.selectedBeacon}
      selectedPings={props.selectedPings}
      recenterNonce={props.recenterNonce}
      onSelectBeacon={props.onSelectBeacon}
    />
  );
}
