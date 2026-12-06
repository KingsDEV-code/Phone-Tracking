import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Mail, Phone, Plus, Search } from 'lucide-react';
import { BeaconDetailPanel } from './components/BeaconDetailPanel';
import { HistoryView } from './components/HistoryView';
import { PrivacyView } from './components/PrivacyView';
import { RegisterBeaconPanel } from './components/RegisterBeaconPanel';
import { TrackingMap } from './components/TrackingMap';
import { auth, googleProvider } from './firebase';
import {
  createFirestoreBeacon,
  deleteFirestoreBeacon,
  ensureUserProfile,
  loadLocalBeacons,
  loadLocalPings,
  recordFirestoreLocationPing,
  saveLocalBeacons,
  saveLocalPings,
  subscribeBeaconLocations,
  subscribeOwnedBeacons,
  subscribeSharedBeacons,
  updateFirestoreBeaconSettings,
} from './services/beaconStore';
import type {
  BeaconFilter,
  BeaconRecord,
  IdentifierType,
  LocationPingRecord,
  WorkspaceTab,
} from './types';
import {
  filterBeacons,
  findMatchingBeacon,
  formatRelativeTime,
  generateShareCode,
  sanitizeId,
} from './utils/tracking';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('map');

  // Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Local preview store (used when signed out)
  const [localBeacons, setLocalBeacons] = useState<BeaconRecord[]>(() =>
    loadLocalBeacons(),
  );
  const [localPings, setLocalPings] = useState<
    Record<string, LocationPingRecord[]>
  >(() => loadLocalPings());

  // Firestore synced store (used when signed in)
  const [ownedBeacons, setOwnedBeacons] = useState<BeaconRecord[]>([]);
  const [sharedBeacons, setSharedBeacons] = useState<BeaconRecord[]>([]);
  const [remotePingsByBeacon, setRemotePingsByBeacon] = useState<
    Record<string, LocationPingRecord[]>
  >({});

  // Lookup & filter state
  const [lookupInput, setLookupInput] = useState('');
  const [lookupFeedback, setLookupFeedback] = useState<{
    kind: 'info' | 'error';
    text: string;
  } | null>(null);
  const [filter, setFilter] = useState<BeaconFilter>('all');
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [selectedId, setSelectedId] = useState<string>(() => {
    const initial = loadLocalBeacons();
    return initial[0]?.id ?? '';
  });

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void ensureUserProfile(nextUser);
      }
    });
    return unsubscribe;
  }, []);

  // Sync local preview state to localStorage
  useEffect(() => {
    if (!user) {
      saveLocalBeacons(localBeacons);
    }
  }, [localBeacons, user]);

  useEffect(() => {
    if (!user) {
      saveLocalPings(localPings);
    }
  }, [localPings, user]);

  // Subscribe to Firestore owned & shared beacons when authenticated
  const uid = user?.uid ?? null;
  const userEmail = user?.email ?? null;

  useEffect(() => {
    if (!authReady || !uid) {
      setOwnedBeacons([]);
      setSharedBeacons([]);
      return;
    }

    const unsubOwned = subscribeOwnedBeacons(
      uid,
      (items) => setOwnedBeacons(items),
      (err) => setAuthError(err.message),
    );

    const unsubShared = userEmail
      ? subscribeSharedBeacons(
          userEmail,
          (items) => setSharedBeacons(items),
          (err) => setAuthError(err.message),
        )
      : () => {};

    return () => {
      unsubOwned();
      unsubShared();
    };
  }, [authReady, uid, userEmail]);

  const beacons = useMemo(() => {
    if (!user) return localBeacons;
    const merged: Record<string, BeaconRecord> = {};
    for (const item of sharedBeacons) merged[item.id] = item;
    for (const item of ownedBeacons) merged[item.id] = item;
    return Object.values(merged).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [user, localBeacons, ownedBeacons, sharedBeacons]);

  // Keep selectedId valid when list changes
  useEffect(() => {
    if (beacons.length === 0) {
      if (selectedId) setSelectedId('');
      return;
    }
    const exists = beacons.some((b) => b.id === selectedId);
    if (!exists) {
      setSelectedId(beacons[0].id);
    }
  }, [beacons, selectedId]);

  // Subscribe to selected beacon's locations in Firestore
  useEffect(() => {
    if (!authReady || !uid || !selectedId) return;
    const isRemote = beacons.some((b) => b.id === selectedId);
    if (!isRemote) return;

    return subscribeBeaconLocations(
      selectedId,
      (pings) => {
        setRemotePingsByBeacon((prev) => ({
          ...prev,
          [selectedId]: pings,
        }));
      },
      (err) => setAuthError(err.message),
    );
  }, [authReady, uid, selectedId, beacons]);

  const pingsByBeacon = user ? remotePingsByBeacon : localPings;

  const filteredBeacons = useMemo(
    () => filterBeacons(beacons, filter, lookupInput),
    [beacons, filter, lookupInput],
  );

  const selectedBeacon = useMemo(
    () => beacons.find((b) => b.id === selectedId) ?? null,
    [beacons, selectedId],
  );

  const selectedPings = useMemo(
    () => (selectedBeacon ? pingsByBeacon[selectedBeacon.id] ?? [] : []),
    [selectedBeacon, pingsByBeacon],
  );

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign in with Google.',
      );
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const handleLookupSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = lookupInput.trim();
    if (!q) {
      setLookupFeedback({
        kind: 'error',
        text: 'Enter a phone number, Gmail address, or share code to track.',
      });
      return;
    }

    const match = findMatchingBeacon(beacons, q);
    if (!match) {
      setLookupFeedback({
        kind: 'error',
        text: `No registered identifier matched "${q}". You can register it to start tracking.`,
      });
      return;
    }

    setFilter('all');
    setSelectedId(match.id);
    setActiveTab('map');
    setLookupFeedback({
      kind: 'info',
      text: match.sharingEnabled
        ? `Tracking ${match.label} (${match.identifier}) at ${match.areaLabel}.`
        : `${match.label} (${match.identifier}) is registered, but sharing is currently paused.`,
    });
  };

  const handleRegisterBeacon = async (payload: {
    identifierType: IdentifierType;
    identifier: string;
    normalizedIdentifier: string;
    label: string;
    lat: number;
    lng: number;
    accuracyMeters: number;
    areaLabel: string;
    authorizedViewerEmails: string[];
  }) => {
    const now = Date.now();
    const newId = sanitizeId(
      `bcn-${payload.identifierType}-${now}-${Math.random().toString(36).slice(2, 6)}`,
    );
    const shareCode = generateShareCode(`${payload.normalizedIdentifier}-${now}`);

    if (user) {
      await createFirestoreBeacon({
        user,
        beaconId: newId,
        identifier: payload.identifier,
        normalizedIdentifier: payload.normalizedIdentifier,
        identifierType: payload.identifierType,
        label: payload.label,
        shareCode,
        lat: payload.lat,
        lng: payload.lng,
        accuracyMeters: payload.accuracyMeters,
        areaLabel: payload.areaLabel,
        authorizedViewerEmails: payload.authorizedViewerEmails,
      });
    } else {
      const created: BeaconRecord = {
        id: newId,
        ownerId: 'local-preview',
        ownerEmail: 'preview@beaconline.local',
        identifier: payload.identifier,
        normalizedIdentifier: payload.normalizedIdentifier,
        identifierType: payload.identifierType,
        label: payload.label,
        shareCode,
        sharingEnabled: true,
        consentConfirmed: true,
        lat: payload.lat,
        lng: payload.lng,
        accuracyMeters: payload.accuracyMeters,
        areaLabel: payload.areaLabel,
        authorizedViewerEmails: payload.authorizedViewerEmails,
        createdAtMs: now,
        updatedAtMs: now,
      };
      const initialPing: LocationPingRecord = {
        id: `ping-${now}`,
        beaconId: newId,
        ownerId: 'local-preview',
        lat: payload.lat,
        lng: payload.lng,
        accuracyMeters: payload.accuracyMeters,
        areaLabel: payload.areaLabel,
        source: 'manual',
        recordedAtMs: now,
      };
      setLocalBeacons((prev) => [created, ...prev]);
      setLocalPings((prev) => ({
        ...prev,
        [newId]: [initialPing],
      }));
    }

    setFilter('all');
    setLookupInput('');
    setSelectedId(newId);
    setActiveTab('map');
    setLookupFeedback({
      kind: 'info',
      text: `Registered ${payload.identifier} (${shareCode}) and started tracking.`,
    });
  };

  const handlePingLocation = async (
    beaconId: string,
    coords: {
      lat: number;
      lng: number;
      accuracyMeters: number;
      areaLabel: string;
      source: 'gps' | 'manual';
    },
  ) => {
    setLookupFeedback(null);
    const now = Date.now();
    if (user) {
      await recordFirestoreLocationPing({
        uid: user.uid,
        beaconId,
        lat: coords.lat,
        lng: coords.lng,
        accuracyMeters: coords.accuracyMeters,
        areaLabel: coords.areaLabel,
        source: coords.source,
      });
      return;
    }

    setLocalBeacons((prev) =>
      prev.map((b) =>
        b.id === beaconId
          ? {
              ...b,
              lat: coords.lat,
              lng: coords.lng,
              accuracyMeters: coords.accuracyMeters,
              areaLabel: coords.areaLabel,
              updatedAtMs: now,
            }
          : b,
      ),
    );
    const nextPing: LocationPingRecord = {
      id: `ping-${now}`,
      beaconId,
      ownerId: 'local-preview',
      lat: coords.lat,
      lng: coords.lng,
      accuracyMeters: coords.accuracyMeters,
      areaLabel: coords.areaLabel,
      source: coords.source,
      recordedAtMs: now,
    };
    setLocalPings((prev) => ({
      ...prev,
      [beaconId]: [nextPing, ...(prev[beaconId] ?? [])],
    }));
  };

  const handleToggleSharing = async (beacon: BeaconRecord) => {
    const nextEnabled = !beacon.sharingEnabled;
    if (user) {
      await updateFirestoreBeaconSettings({
        beaconId: beacon.id,
        label: beacon.label,
        sharingEnabled: nextEnabled,
        authorizedViewerEmails: beacon.authorizedViewerEmails,
      });
      return;
    }

    const now = Date.now();
    setLocalBeacons((prev) =>
      prev.map((b) =>
        b.id === beacon.id
          ? { ...b, sharingEnabled: nextEnabled, updatedAtMs: now }
          : b,
      ),
    );
  };

  const handleDeleteBeacon = async (beaconId: string) => {
    if (user) {
      await deleteFirestoreBeacon(beaconId);
      return;
    }
    setLocalBeacons((prev) => prev.filter((b) => b.id !== beaconId));
    setLocalPings((prev) => {
      const next = { ...prev };
      delete next[beaconId];
      return next;
    });
  };

  const handlePauseAll = async () => {
    const active = beacons.filter(
      (b) => b.sharingEnabled && (!user || b.ownerId === user.uid),
    );
    for (const item of active) {
      await handleToggleSharing(item);
    }
  };

  const isSelectedOwner = Boolean(
    selectedBeacon &&
      (!user || selectedBeacon.ownerId === user.uid),
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Three-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-4 lg:px-6 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8 shrink-0">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('map');
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          BeaconLine
        </a>

        {/* Zone 2: 4 clean single-line navigation links (desktop) */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {(
            [
              { id: 'map', label: 'Live Map' },
              { id: 'register', label: 'Register' },
              { id: 'history', label: 'History' },
              { id: 'privacy', label: 'Privacy' },
            ] as const
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  active
                    ? 'text-slate-900 border-blue-700'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign out ({user.email?.split('@')[0] || 'Account'})
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign in with Google
            </button>
          )}
        </div>
      </header>

      {/* Mobile Navigation Row (unclipped on 390px viewports) */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center justify-between bg-white border-b border-slate-200 px-4 h-10 text-xs font-medium"
      >
        {(
          [
            { id: 'map', label: 'Live Map' },
            { id: 'register', label: 'Register' },
            { id: 'history', label: 'History' },
            { id: 'privacy', label: 'Privacy' },
          ] as const
        ).map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`h-full px-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-slate-900 border-blue-700'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {authError && (
        <div
          role="alert"
          className="bg-red-50 border-b border-red-200 px-6 py-2 text-xs text-red-700 flex items-center justify-between gap-4"
        >
          <span>{authError}</span>
          <button
            type="button"
            onClick={() => setAuthError(null)}
            className="text-red-800 font-medium underline whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        {(() => {
          const workspace = (
            <>
              {activeTab === 'register' && (
                <RegisterBeaconPanel
                  hasMapsApiKey={Boolean(MAPS_API_KEY)}
                  defaultEmail={user?.email}
                  onSubmit={handleRegisterBeacon}
                  onCancel={() => setActiveTab('map')}
                />
              )}

        {activeTab === 'history' && (
          <HistoryView
            beacons={beacons}
            pingsByBeacon={pingsByBeacon}
            onSelectAndOpenMap={(id) => {
              setSelectedId(id);
              setActiveTab('map');
            }}
          />
        )}

        {activeTab === 'privacy' && (
          <PrivacyView
            beacons={beacons}
            isSignedIn={Boolean(user)}
            onPauseAll={handlePauseAll}
          />
        )}

        {activeTab === 'map' && (
          <div className="flex-1 flex flex-col lg:flex-row min-h-[calc(100vh-4rem)]">
            {/* Left Registry & Lookup Sidebar */}
            <aside className="w-full lg:w-[390px] xl:w-[410px] bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col shrink-0">
              <div className="p-4 border-b border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h1 className="text-base font-semibold text-slate-900">
                    Track Number or Gmail
                  </h1>
                  <button
                    type="button"
                    onClick={() => setActiveTab('register')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Register New
                  </button>
                </div>

                <form onSubmit={handleLookupSubmit} className="flex gap-2">
                  <label htmlFor="lookup-input" className="sr-only">
                    Search phone number, Gmail, or share code
                  </label>
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="lookup-input"
                      type="text"
                      value={lookupInput}
                      onChange={(e) => {
                        setLookupInput(e.target.value);
                        if (lookupFeedback) setLookupFeedback(null);
                      }}
                      placeholder="Phone, Gmail, or code (BL-...)"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Track
                  </button>
                </form>

                {lookupFeedback && (
                  <div
                    role={lookupFeedback.kind === 'error' ? 'alert' : 'status'}
                    className={`text-xs px-3 py-2 rounded-lg border ${
                      lookupFeedback.kind === 'error'
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : 'bg-blue-50 border-blue-200 text-blue-900'
                    }`}
                  >
                    <span>{lookupFeedback.text}</span>
                    {lookupFeedback.kind === 'error' &&
                      lookupInput.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('register')}
                          className="ml-2 underline font-medium"
                        >
                          Register now
                        </button>
                      )}
                  </div>
                )}

                <div
                  className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg"
                  role="tablist"
                  aria-label="Filter registered identifiers"
                >
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'phone', label: 'Phone' },
                      { id: 'gmail', label: 'Gmail' },
                      { id: 'active', label: 'Active' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={filter === tab.id}
                      onClick={() => setFilter(tab.id)}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        filter === tab.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Registered Identifiers List */}
              <div
                data-testid="beacon-list"
                className="flex-1 overflow-y-auto divide-y divide-slate-200"
              >
                {filteredBeacons.length === 0 ? (
                  <div className="p-6 text-center space-y-3">
                    <p className="text-sm text-slate-600">
                      {beacons.length === 0
                        ? 'No phone numbers or Gmail addresses registered yet.'
                        : 'No registered identifiers match this filter.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('register')}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Register Number or Gmail
                    </button>
                  </div>
                ) : (
                  filteredBeacons.map((item) => {
                    const isSelected = item.id === selectedBeacon?.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`w-full text-left px-4 py-3.5 transition-colors flex items-start justify-between gap-3 ${
                          isSelected
                            ? 'bg-blue-50/70'
                            : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            {item.identifierType === 'phone' ? (
                              <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            ) : (
                              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {item.label}
                            </span>
                          </div>
                          <div className="text-xs font-mono text-slate-700 truncate">
                            {item.identifier}
                          </div>
                          <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                            <span
                              className={
                                item.sharingEnabled
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-amber-700 font-medium'
                              }
                            >
                              {item.sharingEnabled ? 'Active' : 'Paused'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[170px]">
                              {item.areaLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {formatRelativeTime(item.updatedAtMs)}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 block">
                            {item.lat.toFixed(3)}, {item.lng.toFixed(3)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {!user && (
                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-3">
                  <span>
                    Saved locally in browser preview. Sign in for cloud sync across devices.
                  </span>
                </div>
              )}
            </aside>

            {/* Right Interactive Map + Detail Drawer */}
            <section className="flex-1 flex flex-col min-w-0 bg-slate-100">
              <div className="h-[360px] lg:h-[460px] xl:flex-1 min-h-[360px] w-full relative">
                <TrackingMap
                  apiKey={MAPS_API_KEY}
                  beacons={filteredBeacons}
                  selectedBeacon={selectedBeacon}
                  selectedPings={selectedPings}
                  recenterNonce={recenterNonce}
                  onSelectBeacon={(id) => setSelectedId(id)}
                />
              </div>

              {selectedBeacon ? (
                <BeaconDetailPanel
                  beacon={selectedBeacon}
                  pings={selectedPings}
                  isOwner={isSelectedOwner}
                  onCenterMap={() => setRecenterNonce((n) => n + 1)}
                  onPingLocation={handlePingLocation}
                  onToggleSharing={handleToggleSharing}
                  onDelete={handleDeleteBeacon}
                />
              ) : (
                <div className="bg-white border-t border-slate-200 p-5 text-sm text-slate-600">
                  Select a registered phone number or Gmail identifier to view coordinates and check-in history.
                </div>
              )}
            </section>
          </div>
        )}
            </>
          );

          if (!MAPS_API_KEY) {
            return workspace;
          }

          return (
            <APIProvider
              apiKey={MAPS_API_KEY}
              libraries={['marker', 'places']}
              language="en"
              region="US"
            >
              {workspace}
            </APIProvider>
          );
        })()}
      </main>
    </div>
  );
}
