import { ShieldCheck } from 'lucide-react';
import type { BeaconRecord } from '../types';

interface PrivacyViewProps {
  beacons: BeaconRecord[];
  isSignedIn: boolean;
  onPauseAll: () => Promise<void> | void;
}

export function PrivacyView({ beacons, isSignedIn, onPauseAll }: PrivacyViewProps) {
  const activeCount = beacons.filter((b) => b.sharingEnabled).length;

  return (
    <div className="max-w-3xl mx-auto p-6 lg:p-8 space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-6 h-6 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Consent, Privacy &amp; Maps Terms
            </h1>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              BeaconLine only tracks phone numbers and Gmail identifiers that have been explicitly registered with revocable owner consent.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-sm">
          <div className="space-y-1.5">
            <h2 className="font-semibold text-slate-900">
              Explicit &amp; Revocable Consent
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every registered phone number or Gmail address requires affirmative consent at enrollment. Owners can pause sharing or delete an identifier and its check-in trail at any moment.
            </p>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-semibold text-slate-900">
              Authorized Viewer Scoping
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              When signed in with Google, Firestore security rules restrict read access strictly to the identifier owner and explicitly listed Gmail viewers while sharing is active.
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-slate-600">
            <span className="font-medium text-slate-900 tabular-nums">
              {activeCount}
            </span>{' '}
            active {activeCount === 1 ? 'identifier' : 'identifiers'} currently sharing ·{' '}
            <span>{isSignedIn ? 'Synced to Cloud Firestore' : 'Local browser preview'}</span>
          </div>

          <button
            type="button"
            disabled={activeCount === 0}
            onClick={onPauseAll}
            className="px-4 py-2 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 border border-amber-200 rounded-lg transition-colors whitespace-nowrap"
          >
            Pause All Active Shares
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 text-xs text-slate-600 space-y-2 leading-relaxed">
        <p className="font-medium text-slate-800">
          Google Maps Platform Integration Notice
        </p>
        <p>
          This application integrates Google Maps Platform features to display interactive map pins and check-in trails, and is subject to the{' '}
          <a
            href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-700 underline hover:text-blue-800"
          >
            Google Maps End User Additional Terms of Service
          </a>{' '}
          and{' '}
          <a
            href="https://policies.google.com/privacy?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-700 underline hover:text-blue-800"
          >
            Google Privacy Policy
          </a>
          .
        </p>
      </div>
    </div>
  );
}
