import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { BeaconRecord, LocationPingRecord } from '../types';
import { formatRelativeTime } from '../utils/tracking';

interface HistoryViewProps {
  beacons: BeaconRecord[];
  pingsByBeacon: Record<string, LocationPingRecord[]>;
  onSelectAndOpenMap: (beaconId: string) => void;
}

export function HistoryView({
  beacons,
  pingsByBeacon,
  onSelectAndOpenMap,
}: HistoryViewProps) {
  const [selectedFilterId, setSelectedFilterId] = useState<string>('all');

  const rows = useMemo(() => {
    const beaconLookup: Record<string, BeaconRecord> = {};
    for (const b of beacons) {
      beaconLookup[b.id] = b;
    }

    const list: Array<{ ping: LocationPingRecord; beacon: BeaconRecord }> = [];
    for (const [beaconId, pings] of Object.entries(pingsByBeacon)) {
      const beacon = beaconLookup[beaconId];
      if (!beacon) continue;
      if (selectedFilterId !== 'all' && beaconId !== selectedFilterId) continue;
      for (const ping of pings) {
        list.push({ ping, beacon });
      }
    }

    return list.sort((a, b) => b.ping.recordedAtMs - a.ping.recordedAtMs);
  }, [beacons, pingsByBeacon, selectedFilterId]);

  return (
    <div className="max-w-5xl mx-auto p-6 lg:p-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Location Check-In History
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Audit trail of verified check-ins across your registered phone numbers and Gmail identifiers.
          </p>
        </div>

        <div>
          <label htmlFor="history-beacon-filter" className="sr-only">
            Filter history by identifier
          </label>
          <select
            id="history-beacon-filter"
            value={selectedFilterId}
            onChange={(e) => setSelectedFilterId(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          >
            <option value="all">All Registered Identifiers</option>
            {beacons.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label} ({b.identifier})
              </option>
            ))}
          </select>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <p className="text-sm text-slate-600">
            No check-in history matches this selection yet.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                <th className="py-3 px-4">Identifier</th>
                <th className="py-3 px-4">Area</th>
                <th className="py-3 px-4">Coordinates</th>
                <th className="py-3 px-4 text-right">Accuracy</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4 text-right">Recorded</th>
                <th className="py-3 px-4 text-right">Map</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {rows.map(({ ping, beacon }) => (
                <tr key={ping.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{beacon.label}</div>
                    <div className="text-xs font-mono text-slate-500">
                      {beacon.identifier}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-slate-700">{ping.areaLabel}</td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700">
                    {ping.lat.toFixed(5)}, {ping.lng.toFixed(5)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                    ±{ping.accuracyMeters}m
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {ping.source === 'gps' ? 'Device GPS' : 'Manual Check-In'}
                  </td>
                  <td className="py-3 px-4 text-right text-xs tabular-nums text-slate-500 whitespace-nowrap">
                    {formatRelativeTime(ping.recordedAtMs)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onSelectAndOpenMap(beacon.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md whitespace-nowrap"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
