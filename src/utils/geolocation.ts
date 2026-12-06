export interface PrecisePositionResult {
  lat: number;
  lng: number;
  accuracyMeters: number;
  isCoarse: boolean;
}

function getPositionOnce(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function formatGeolocationError(err: GeolocationPositionError | unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const geoErr = err as GeolocationPositionError;
    if (geoErr.code === 1) {
      return 'Location permission was blocked by the browser. Allow location access in site settings, or search your address / click the map below.';
    }
    if (geoErr.code === 2) {
      return 'Device location signal is unavailable right now. Search your address or click the map below to set your exact pin.';
    }
    if (geoErr.code === 3) {
      return 'GPS lock timed out. Search your address or click the map below to set your exact pin.';
    }
  }
  return 'Unable to read device GPS. Search your address or click the map below.';
}

export async function requestPrecisePosition(): Promise<PrecisePositionResult> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error(
      'Browser geolocation is not available. Search your address or click the map below.',
    );
  }

  try {
    const pos = await getPositionOnce({
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0,
    });
    const accuracyMeters = Math.max(5, Math.round(pos.coords.accuracy || 20));
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyMeters,
      isCoarse: accuracyMeters > 250,
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? (err as GeolocationPositionError).code
        : 0;
    if (code === 1) {
      throw new Error(formatGeolocationError(err));
    }
    // Retry once with standard/Wi-Fi accuracy when high-accuracy GPS times out or is unavailable
    try {
      const fallbackPos = await getPositionOnce({
        enableHighAccuracy: false,
        timeout: 12000,
        maximumAge: 30000,
      });
      const accuracyMeters = Math.max(
        5,
        Math.round(fallbackPos.coords.accuracy || 50),
      );
      return {
        lat: fallbackPos.coords.latitude,
        lng: fallbackPos.coords.longitude,
        accuracyMeters,
        isCoarse: accuracyMeters > 250,
      };
    } catch (fallbackErr) {
      throw new Error(formatGeolocationError(fallbackErr));
    }
  }
}
