import { useEffect, useRef } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';

interface LocationPickerMapProps {
  hasApiKey: boolean;
  lat: number;
  lng: number;
  onChangeCoordinates: (lat: number, lng: number) => void;
}

function PickerCameraSync({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  const lastPanRef = useRef<string>('');

  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  useEffect(() => {
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (lastPanRef.current === key) return;
    lastPanRef.current = key;
    map.panTo({ lat, lng });
  }, [map, lat, lng, key]);

  return null;
}

export function LocationPickerMap({
  hasApiKey,
  lat,
  lng,
  onChangeCoordinates,
}: LocationPickerMapProps) {
  const status = useApiLoadingStatus();

  if (
    !hasApiKey ||
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="h-[180px] w-full rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center p-4 text-center text-xs text-slate-500">
        Interactive map picker unavailable; enter exact Latitude and Longitude below.
      </div>
    );
  }

  const safeLat = Number.isFinite(lat) ? lat : 37.7749;
  const safeLng = Number.isFinite(lng) ? lng : -122.4194;

  return (
    <div
      data-testid="register-location-map"
      className="h-[220px] w-full rounded-lg overflow-hidden border border-slate-200 relative"
    >
      <GoogleMap
        mapId="DEMO_MAP_ID"
        defaultCenter={{ lat: safeLat, lng: safeLng }}
        defaultZoom={15}
        gestureHandling="greedy"
        disableDefaultUI={true}
        zoomControl={true}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
        onClick={(ev) => {
          const clicked = ev.detail.latLng;
          if (!clicked) return;
          onChangeCoordinates(clicked.lat, clicked.lng);
        }}
      >
        <PickerCameraSync lat={safeLat} lng={safeLng} />
        <AdvancedMarker
          position={{ lat: safeLat, lng: safeLng }}
          draggable={true}
          title="Drag pin or click map to set exact location"
          onDragEnd={(ev) => {
            if (!ev.latLng) return;
            onChangeCoordinates(ev.latLng.lat(), ev.latLng.lng());
          }}
        >
          <Pin background="#1D4ED8" borderColor="#1E3A8A" glyphColor="#FFFFFF" />
        </AdvancedMarker>
      </GoogleMap>
    </div>
  );
}
