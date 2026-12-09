import { useEffect, useMemo, useRef, useState } from "react";
import {
  BottomSheet,
  ContextPrompt,
  Icon,
  PrimaryButton,
  ResultRow,
  SafetyButton,
  SearchBar,
  SpeedLimitSign,
  SuggestionChip,
  TripBar,
  TurnBanner,
} from "./components";
import { places, type Place, type TurnStep } from "./data";
import { HomeColorSheet, homeStyle, useHomeColors, type HomeColors } from "./homeColors";
import { CarDisplay, type CarPrompt } from "./CarDisplay";
import { QuickPlaceRow, SaveQuickSheet } from "./QuickPlaces";
import { SettingsSheet } from "./SettingsSheet";
import {
  FREQUENT_AFTER,
  samePlace,
  usePrefersLight,
  useQuickPlaces,
  useSettings,
  useStored,
  useVisits,
  type OfflineDownloads,
  type QuickPlace,
} from "./prefs";
import {
  FALLBACK_LABEL,
  FALLBACK_ORIGIN,
  distanceFromRoute,
  formatMiles,
  formatStepDistance,
  getRoute,
  haversine,
  metersAlong,
  moveAlong,
  pointAlong,
  searchPlaces,
  useSpeedLimit,
  straightRoute,
  toMiles,
  useLocation,
  type LatLng,
  type LocationStatus,
  type Route,
} from "./geo";
import { RealMap, type MapPlace, type MapTone } from "./RealMap";

type Screen = "home" | "search" | "preview" | "navigation" | "arrival";
type Theme = "true-black" | "amber" | "low-blue";
type DiscoveryPrompt = "offline" | "theme" | null;
type SafetyState = "closed" | "mode" | "sent";
type DriveMode = "sim" | "live";
type Trip = {
  placeId: string;
  route: Route;
  from: "you" | "fallback";
  /** Flow 2: the usual route, which has road work (the trip uses the detour). */
  usual?: Route | null;
  detour?: boolean;
};
type RerouteReason = "missed" | "closed" | "off-route" | "live";
type Reroute =
  // Driving the wrong way along `path` (a real road) after missing a turn.
  | { phase: "drift"; reason: RerouteReason; path: Route; start: number; duration: number }
  | {
      phase: "fetch";
      reason: RerouteReason;
      pos: LatLng;
      bearing: number;
      /** Road closure to stay away from, and the direction that road runs there. */
      avoid?: LatLng;
      avoidBearing?: number;
    };
/** A turn the demo car is going to miss, and the road it will take instead. */
type PlannedMiss = { at: number; path: Route | null };
type Loc = ReturnType<typeof useLocation>;

// Simulated driving: drive at the speed limit, ease off before turns, stop at the end.
const MPH = 0.44704; // meters per second in 1 mph
const DEFAULT_MPH = 30; // when the speed limit isn't known
const ACCEL = 2.0; // m/s² speeding up
const DECEL = 2.5; // m/s² slowing down (gentle braking)
const SIM_RATES = [1, 4, 10] as const;

/** How fast to take each kind of turn (m/s); null = no need to slow down. */
function turnSpeed(maneuver: string): number | null {
  if (maneuver === "uturn") return 4;
  if (maneuver === "left" || maneuver === "right" || maneuver.startsWith("sharp")) return 6; // ~13 mph
  if (maneuver === "roundabout") return 7;
  if (maneuver.startsWith("slight") || maneuver.startsWith("exit") || maneuver === "merge") return 11; // ~25 mph
  return null;
}

/** The speed the car wants right now (m/s): the limit, less if a turn or the end is coming up. */
function targetSpeed(route: Route, meters: number, limitMph: number | null, skipTurnAt?: number) {
  let target = (limitMph ?? DEFAULT_MPH) * MPH;
  for (const step of route.steps) {
    const ahead = step.at - meters;
    if (ahead <= 0 || ahead > 500) continue;
    // The turn the driver is about to miss: they don't slow down for it.
    if (skipTurnAt !== undefined && Math.abs(step.at - skipTurnAt) < 1) continue;
    const slow = turnSpeed(step.maneuver);
    // Fastest speed from which you can still brake gently down to the turn speed.
    if (slow !== null) target = Math.min(target, Math.sqrt(slow * slow + 2 * DECEL * ahead));
  }
  const toEnd = route.meters - meters;
  target = Math.min(target, Math.sqrt(2 * DECEL * Math.max(0, toEnd)));
  return Math.max(target, toEnd > 3 ? 2 : 0);
}
const FUEL_LEVEL = 18;

/**
 * Demo flows (from the /demo page):
 *   (none) Flow 1: navigate somewhere unfamiliar (Road Work Ahead alert on the way)
 *   ?flow=2 Flow 2: weekday 5:00 AM commute, usual route has road work -> detour
 *   ?flow=3 Flow 3: already driving the Flow 1 route, to test the Safety button
 *   ?flow=reroute   Rerouting: the car misses a turn and a new route is found
 */
const DEMO = (new URLSearchParams(window.location.search).get("flow") ?? "1") as
  | "1"
  | "2"
  | "3"
  | "reroute";
const LOADED_AT = Date.now();
const DEMO_START = (() => {
  if (DEMO !== "2") return null;
  const morning = new Date();
  morning.setHours(5, 0, 0, 0);
  while (morning.getDay() === 0 || morning.getDay() === 6) morning.setDate(morning.getDate() + 1);
  return morning.getTime();
})();

/** The app's clock: real time, except Flow 2 starts at 5:00 AM on a weekday. */
function appNow() {
  return new Date(DEMO_START === null ? Date.now() : DEMO_START + (Date.now() - LOADED_AT));
}

const MISSED_TURN_METERS = 120; // how far the car goes the wrong way in the reroute demo

function LiveClock() {
  const [now, setNow] = useState(appNow());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(appNow()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span>
      {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
    </span>
  );
}

function StatusBar() {
  return (
    <div className="status-bar">
      <LiveClock />
      <div className="status-icons" aria-label="Phone status">
        <span className="signal">▮▮▮</span>
        <span className="wifi">⌁</span>
        <span className="battery"><i /></span>
      </div>
    </div>
  );
}

function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="back-button" onClick={onClick} aria-label={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m15 18-6-6 6-6" />
      </svg>
    </button>
  );
}

function LocationButton({
  status,
  onClick,
  onHelp,
}: {
  status: LocationStatus;
  onClick: () => void;
  onHelp: () => void;
}) {
  if (status === "live" || status === "unsupported") return null;
  return (
    <button
      className={`location-button ${status === "denied" ? "is-blocked" : ""}`}
      onClick={status === "denied" ? onHelp : onClick}
      disabled={status === "asking"}
    >
      <span className="location-button-dot" aria-hidden="true" />
      {status === "asking"
        ? "Finding you…"
        : status === "denied"
          ? "Location blocked · How to fix"
          : status === "unavailable"
            ? "Couldn't find you · Try again"
            : "Use my location"}
    </button>
  );
}

/** Steps to turn location back on when the phone or browser blocked it. */
function LocationHelp({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="Turn on location" onDismiss={onClose}>
      <div className="location-help">
        <p>Your phone blocked location for this site, so it can't ask again by itself.</p>
        <strong>iPhone (Safari)</strong>
        <ol>
          <li>Settings → Privacy &amp; Security → Location Services: turn it on.</li>
          <li>On that same screen, tap Safari Websites → While Using the App.</li>
          <li>Back in Safari, tap the page menu (aA or ☰) in the address bar → Website Settings → Location → Allow.</li>
        </ol>
        <strong>iPhone (Chrome)</strong>
        <ol>
          <li>Settings → Privacy &amp; Security → Location Services → Chrome → While Using the App.</li>
        </ol>
        <strong>Android (Chrome)</strong>
        <ol>
          <li>Tap the icon left of the web address → Permissions → Location → Allow.</li>
          <li>Make sure the phone's own Location is on (swipe down from the top).</li>
        </ol>
        <p>
          Opened this from Instagram, Discord or another app? Open it in Safari or Chrome instead:
          those apps often block location.
        </p>
        <p>Then reload this page and tap Use my location.</p>
      </div>
      <PrimaryButton onClick={() => window.location.reload()}>Reload page</PrimaryButton>
    </BottomSheet>
  );
}

/** A list of nearby places of one kind (gas, gym...) to choose from, closest first. */
function NearbySheet({
  title,
  searches,
  fallbackName,
  saved,
  savedLabel,
  origin,
  fromYou,
  onPlace,
  onClose,
}: {
  title: string;
  searches: string[];
  fallbackName: string;
  saved: Place;
  savedLabel?: string;
  origin: LatLng;
  fromYou: boolean;
  onPlace: (place: Place) => void;
  onClose: () => void;
}) {
  const [results, setResults] = useState<Place[]>([]);
  const [status, setStatus] = useState<"loading" | "done" | "error">("loading");

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      const found = new Map<string, Place>();
      for (const query of searches) {
        // Only try the next wording if the first found too few.
        if (found.size >= 3) break;
        const rows = await searchPlaces(query, origin, controller.signal);
        for (const row of rows) {
          if (!found.has(row.id)) {
            found.set(row.id, { ...row, name: row.name || fallbackName, distance: "", minutes: 0, turns: [] });
          }
        }
        // Show what's found so far while any further search runs.
        setResults(
          [...found.values()].sort((a, b) => haversine(origin, a) - haversine(origin, b)).slice(0, 5),
        );
      }
      setStatus("done");
    })().catch(() => {
      if (!controller.signal.aborted) setStatus("error");
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <BottomSheet title={title} onDismiss={onClose}>
      <div className="nearby-list">
        {savedLabel && (
          <>
            <div className="nearby-heading">{savedLabel}</div>
            <ResultRow place={withDistance(saved, origin)} onClick={() => onPlace(saved)} />
          </>
        )}
        <div className="nearby-heading">
          {fromYou ? "CLOSEST TO YOU" : "CLOSEST TO DOWNTOWN SAN DIEGO"}
        </div>
        {status === "loading" && !results.length && (
          <div className="nearby-status">Finding nearby places…</div>
        )}
        {status === "error" && (
          <div className="nearby-status">
            Search isn't available right now.
            {!savedLabel && (
              <button onClick={() => onPlace(saved)}>Use the saved {fallbackName.toLowerCase()}</button>
            )}
          </div>
        )}
        {status === "done" && !results.length && (
          <div className="nearby-status">Nothing found nearby.</div>
        )}
        {results.map((place) => (
          <ResultRow key={place.id} place={withDistance(place, origin)} onClick={() => onPlace(place)} />
        ))}
      </div>
    </BottomSheet>
  );
}

function HomeScreen({
  onSearch,
  onPlace,
  onColors,
  onSettings,
  quick,
  onQuickEdit,
  showLogo,
  showSafety,
  loc,
  tone,
}: {
  onColors: () => void;
  onSettings: () => void;
  onSearch: () => void;
  onPlace: (place: Place) => void;
  quick: QuickPlace[];
  onQuickEdit: (quick: QuickPlace) => void;
  showLogo: boolean;
  showSafety: boolean;
  loc: Loc;
  tone: MapTone;
}) {
  const chips: {
    label: string;
    placeId: string;
    tone: "green" | "yellow" | "red";
    /** Offer nearby places of this kind to choose from (closest first). */
    nearby?: { searches: string[]; title: string; savedLabel?: string; fallbackName: string };
  }[] = [];

  // Most urgent first: red, then yellow, then green.
  if (FUEL_LEVEL < 25) {
    chips.push({
      label: "Low on gas?",
      placeId: "gas",
      tone: "red",
      nearby: { searches: ["gas station"], title: "Gas stations nearby", fallbackName: "Gas station" },
    });
  }
  chips.push({
    label: "Gym soon?",
    placeId: "gym",
    tone: "yellow",
    nearby: {
      searches: ["gym", "fitness center"],
      title: "Gyms nearby",
      savedLabel: "YOUR GYM",
      fallbackName: "Gym",
    },
  });
  const clock = appNow()
    .toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    .replace(/\s?[AP]M$/i, "");
  chips.push({ label: `It's ${clock} · Work?`, placeId: "work", tone: "green" });

  const [locationHelp, setLocationHelp] = useState(false);
  const [nearbyFor, setNearbyFor] = useState<(typeof chips)[number] | null>(null);
  const pick = (chip: (typeof chips)[number]) => {
    const saved = places.find((place) => place.id === chip.placeId)!;
    if (chip.nearby) setNearbyFor(chip);
    else onPlace(saved);
  };

  return (
    <main className="home-screen">
      <div className="home-map">
        <RealMap
          mode="explore"
          tone={tone}
          user={loc.position}
          label="Map around your location. Drag to move, pinch to zoom."
          recenterTop={196}
          onPlaceTap={(tapped) => onPlace(placeFromMap(tapped))}
        />
        <LocationButton
          status={loc.status}
          onClick={loc.request}
          onHelp={() => setLocationHelp(true)}
        />
      </div>
      {showLogo && (
        <div className="home-brand">
          <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>
          <div>
            <div className="brand-name">StopLight</div>
            <div className="brand-tagline">Get going. Keep going.</div>
          </div>
        </div>
      )}
      <button
        className={`colors-button ${showSafety ? "" : "is-top"}`}
        onClick={onColors}
        aria-label="Change colors"
      >
        <span aria-hidden="true" />
        Colors
      </button>
      <section className="home-actions" aria-label="Choose a destination">
        <div className="section-label">READY WHEN YOU ARE</div>
        <QuickPlaceRow quick={quick} onGo={onPlace} onEdit={onQuickEdit} />
        <div className="suggestion-list">
          {chips.map((chip) => (
            <SuggestionChip
              key={chip.placeId}
              label={chip.label}
              tone={chip.tone}
              onClick={() => pick(chip)}
            />
          ))}
        </div>
        <button className="search-launcher" onClick={onSearch}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4 4" />
          </svg>
          <span>Where are you going?</span>
        </button>
        <div className="home-footer">
          <button className="settings-button" onClick={onSettings} aria-label="Settings">
            <Icon name="gear" size={22} />
          </button>
          <div className="privacy-note">
            <span className="privacy-dot" />
            No account. Your trips stay on this phone.
          </div>
        </div>
      </section>
      {nearbyFor?.nearby && (
        <NearbySheet
          title={nearbyFor.nearby.title}
          searches={nearbyFor.nearby.searches}
          fallbackName={nearbyFor.nearby.fallbackName}
          saved={places.find((place) => place.id === nearbyFor.placeId)!}
          savedLabel={nearbyFor.nearby.savedLabel}
          origin={loc.position ?? FALLBACK_ORIGIN}
          fromYou={loc.position !== null}
          onPlace={(place) => {
            setNearbyFor(null);
            onPlace(place);
          }}
          onClose={() => setNearbyFor(null)}
        />
      )}
      {locationHelp && <LocationHelp onClose={() => setLocationHelp(false)} />}
    </main>
  );
}

/** A place tapped on the map, as a destination. */
function placeFromMap(tapped: MapPlace): Place {
  const kind = tapped.kind.replace(/_/g, " ");
  return {
    id: tapped.id,
    name: tapped.name,
    address: kind.charAt(0).toUpperCase() + kind.slice(1),
    category: kind,
    lat: tapped.lat,
    lng: tapped.lng,
    distance: "",
    minutes: 0,
    turns: [],
  };
}

/** A saved or searched place, with its distance from where you are. */
function withDistance(place: Place, origin: LatLng): Place {
  return { ...place, distance: formatMiles(haversine(origin, place)), minutes: 0 };
}

function SearchScreen({
  onBack,
  onPlace,
  onSave,
  loc,
}: {
  onBack: () => void;
  onPlace: (place: Place) => void;
  /** Holding a result saves it as a quick place. */
  onSave: (place: Place) => void;
  loc: Loc;
}) {
  const [query, setQuery] = useState("");
  const [online, setOnline] = useState<Place[]>([]);
  const [searching, setSearching] = useState<"idle" | "loading" | "done" | "error">("idle");
  const origin = loc.position ?? FALLBACK_ORIGIN;
  const recentIds = ["balboa", "work", "gas"];
  const text = query.trim();

  // Real address search, after a short pause in typing.
  useEffect(() => {
    if (text.length < 3) {
      setOnline([]);
      setSearching("idle");
      return;
    }
    const controller = new AbortController();
    setSearching("loading");
    const timer = window.setTimeout(() => {
      searchPlaces(text, origin, controller.signal)
        .then((results) => {
          setOnline(
            results.map((result) => ({
              ...result,
              distance: "",
              minutes: 0,
              turns: [],
            })),
          );
          setSearching("done");
        })
        .catch(() => {
          if (!controller.signal.aborted) setSearching("error");
        });
    }, 600);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const saved = text
    ? places.filter((place) =>
        `${place.name} ${place.address} ${place.category}`
          .toLowerCase()
          .includes(text.toLowerCase()),
      )
    : recentIds.map((id) => places.find((place) => place.id === id)!);
  const shownPlaces = [...saved, ...(text ? online : [])].map((place) =>
    withDistance(place, origin),
  );

  return (
    <main className="search-screen">
      <div className="page-heading">
        <BackButton label="Back to Home" onClick={onBack} />
        <div>
          <span className="section-label">FIND A PLACE</span>
          <strong>Search</strong>
        </div>
      </div>
      <SearchBar value={query} onChange={setQuery} autoFocus />
      <div className="results-heading">
        {!text
          ? "RECENT PLACES"
          : searching === "loading"
            ? "SEARCHING…"
            : `${shownPlaces.length} RESULTS`}
      </div>
      <div className="results-list">
        {shownPlaces.map((place) => (
          <ResultRow
            key={place.id}
            place={place}
            onClick={() => onPlace(place)}
            onLongPress={() => onSave(place)}
          />
        ))}
        {!shownPlaces.length && searching !== "loading" && (
          <div className="empty-results">
            <strong>{searching === "error" ? "Search isn't available" : "No places found"}</strong>
            <span>
              {searching === "error"
                ? "Check your connection, or pick a recent place."
                : text.length < 3
                  ? "Keep typing to search real addresses."
                  : "Try another name or address."}
            </span>
          </div>
        )}
        {shownPlaces.length > 0 && (
          <div className="search-hint">Tip: hold a place to save it as a quick button.</div>
        )}
        <div className="search-attribution">
          {loc.position ? "Distances from your location" : `Distances from ${FALLBACK_LABEL}`}
          {" · "}Search by OpenStreetMap
        </div>
      </div>
    </main>
  );
}

function RoutePreview({
  place,
  trip,
  loc,
  tone,
  backLabel,
  onBack,
  onGo,
  onPlace,
}: {
  onPlace: (place: Place) => void;
  place: Place;
  trip: Trip | null;
  loc: Loc;
  tone: MapTone;
  backLabel: string;
  onBack: () => void;
  onGo: () => void;
}) {
  const route = trip?.route ?? null;
  const usual = trip?.usual ?? null;
  const extraMinutes =
    route && usual ? Math.round((route.seconds - usual.seconds) / 60) : null;
  return (
    <main className="preview-screen">
      <div className="preview-map">
        <RealMap
          mode="fit"
          tone={tone}
          user={loc.position}
          route={route}
          otherRoute={usual}
          hazard={usual ? pointAlong(usual, usual.meters * 0.5).pos : null}
          destination={place}
          padTop={130}
          padBottom={40}
          label={`Map showing route to ${place.name}`}
          onPlaceTap={(tapped) => onPlace(placeFromMap(tapped))}
        />
      </div>
      <div className="preview-heading">
        <BackButton label={backLabel} onClick={onBack} />
        <div>
          <span className="section-label">ROUTE TO</span>
          <strong>{place.name}</strong>
        </div>
      </div>
      <section className="route-card">
        {trip?.detour && route && (
          <div className="route-note">
            <span aria-hidden="true">!</span>
            <div>
              <strong>Road work on your usual route</strong>
              <small>
                {usual
                  ? `Suggested detour${extraMinutes && extraMinutes > 0 ? ` · +${extraMinutes} min` : " · about the same time"}`
                  : "This route goes around it"}
              </small>
            </div>
          </div>
        )}
        <div className="route-quality">
          <span>{route?.real === false ? "ESTIMATE" : trip?.detour ? "DETOUR" : "BEST"}</span>
          {!route
            ? "Finding the fastest route…"
            : trip?.detour
              ? "Avoids road work"
            : route.real
              ? "Fastest driving route"
              : "Route service offline · straight-line estimate"}
        </div>
        <div className="route-stats">
          <div><strong>{route ? Math.max(1, Math.round(route.seconds / 60)) : "–"}</strong><span>min</span></div>
          <div><strong>{route ? toMiles(route.meters).toFixed(1) : "–"}</strong><span>mi</span></div>
        </div>
        <div className="route-origin">
          {trip?.from === "you" ? (
            "From your location"
          ) : (
            <>
              From {FALLBACK_LABEL}
              {loc.status !== "denied" && loc.status !== "unsupported" && (
                <>
                  {" · "}
                  <button onClick={loc.request} disabled={loc.status === "asking"}>
                    {loc.status === "asking" ? "Finding you…" : "Use my location"}
                  </button>
                </>
              )}
            </>
          )}
        </div>
        <PrimaryButton onClick={route ? onGo : undefined} disabled={!route}>
          {route ? "GO" : "Finding route…"}
        </PrimaryButton>
      </section>
    </main>
  );
}

function ThemePicker({
  theme,
  onTheme,
  onClose,
}: {
  theme: Theme;
  onTheme: (theme: Theme) => void;
  onClose: () => void;
}) {
  const options: { id: Theme; label: string; detail: string }[] = [
    { id: "true-black", label: "True black", detail: "Maximum contrast" },
    { id: "amber", label: "Amber", detail: "No blue light" },
    { id: "low-blue", label: "Low-blue", detail: "Warm and muted" },
  ];
  return (
    <BottomSheet title="Dark theme" onDismiss={onClose}>
      <div className="theme-list">
        {options.map((option) => (
          <button
            key={option.id}
            className={`theme-choice ${theme === option.id ? "is-selected" : ""}`}
            onClick={() => onTheme(option.id)}
          >
            <span className={`theme-preview theme-preview--${option.id}`}><i /><b /></span>
            <span><strong>{option.label}</strong><small>{option.detail}</small></span>
            <span className="theme-radio">{theme === option.id && <i />}</span>
          </button>
        ))}
      </div>
      <PrimaryButton onClick={onClose}>Use this theme</PrimaryButton>
    </BottomSheet>
  );
}

function SafetyOverlay({
  state,
  crashDetection,
  backLabel,
  onCancel,
  onTest,
  onBack,
}: {
  state: SafetyState;
  crashDetection: boolean;
  backLabel: string;
  onCancel: () => void;
  onTest: () => void;
  onBack: () => void;
}) {
  return (
    <div className="safety-overlay" role="dialog" aria-modal="true">
      <section className="safety-dialog">
        {state === "mode" ? (
          <>
            <div className="safety-large-mark">!</div>
            <span className="section-label safety-label">SAFETY MODE</span>
            <div className="safety-title">Safety Mode <small>(mock test)</small></div>
            <div className="pull-over-note">
              <strong>Please pull over before testing</strong>
              <span>This is only a prototype. It will never call, text, or contact anyone.</span>
            </div>
            <button className="emergency-button" onClick={onTest}>Test emergency alert</button>
            <button className="cancel-button" onClick={onCancel}>Cancel</button>
            <div className={`crash-status ${crashDetection ? "is-on" : ""}`}>
              <span aria-hidden="true" />
              Crash detection {crashDetection ? "on" : "off"} (mock) · change in Settings
            </div>
          </>
        ) : (
          <>
            <div className="confirmation-mark">✓</div>
            <span className="section-label">MOCK TEST COMPLETE</span>
            <div className="safety-title">Test alert sent</div>
            <div className="confirmation-copy">
              Test alert sent to your emergency contacts <strong>(mock)</strong>.
              No real message was sent.
            </div>
            <PrimaryButton onClick={onBack}>{backLabel}</PrimaryButton>
          </>
        )}
      </section>
    </div>
  );
}

/** The banner while a new route is being found. */
function rerouteBanner(rerouting: RerouteReason, place: Place): TurnStep {
  return {
    hazard: rerouting === "closed" ? "Road closed ahead" : undefined,
    distance:
      rerouting === "missed"
        ? "Missed turn"
        : rerouting === "closed"
          ? "Construction"
          : rerouting === "live"
            ? "Using live GPS"
            : "Off route",
    instruction: rerouting === "live" ? "Updating route…" : "Rerouting…",
    maneuver: "reroute",
    street:
      rerouting === "closed"
        ? `Finding a way around to ${place.name}`
        : rerouting === "live"
          ? "Finding the route from your location"
          : `Finding a new way to ${place.name}`,
  };
}

/** What the weak-signal card says, depending on the Offline maps setting. */
function offlineCopy(signalLost: boolean, offline: OfflineDownloads) {
  if (offline === "never") {
    return {
      title: signalLost ? "Signal lost" : "Weak signal ahead",
      message: "Offline maps are off in Settings, so directions may pause until the signal returns.",
    };
  }
  return {
    title: signalLost ? "Signal lost" : "Weak signal ahead",
    message: signalLost
      ? "Your route is saved. Keep following the directions."
      : offline === "wifi"
        ? "This route was saved on Wi-Fi before you left."
        : "We saved this route offline.",
  };
}

/** The next maneuver and how far away it is. */
function nextStep(
  place: Place,
  route: Route | null,
  traveled: number,
  progress: number,
  roadWorkStep: number | null,
): TurnStep {
  if (!route || !route.real) {
    // No real route: fall back to the sample directions.
    const turns = place.turns.length
      ? place.turns
      : [{ distance: "", instruction: "Head toward", street: place.name }];
    return turns[Math.min(Math.floor(progress * turns.length), turns.length - 1)];
  }
  const { next, toNext, index } = upcoming(route, traveled);
  return {
    // Flow 1: a Road Work Ahead alert on the way to one of the turns.
    hazard: index === roadWorkStep && toNext < 700 ? "Road work ahead" : undefined,
    distance: formatStepDistance(toNext),
    instruction: next.instruction,
    maneuver: next.maneuver,
    street: next.street,
    sign: next.sign,
    toward: next.toward,
    // Lane arrows once the turn is close (about a quarter mile), like Apple Maps.
    lanes: toNext < 450 ? next.lanes : undefined,
  };
}

/** The next maneuver on a real route, and how many meters away it is. */
function upcoming(route: Route, traveled: number) {
  const { steps } = route;
  let i = 0;
  while (i + 1 < steps.length && steps[i + 1].at <= traveled) i += 1;
  const index = Math.min(i + 1, steps.length - 1);
  const next = steps[index];
  return { next, index, toNext: Math.max(0, next.at - traveled) };
}

/** The next real turn ahead (not "continue"), far enough away to miss on purpose. */
function nextTurnAhead(route: Route | null, traveled: number) {
  if (!route?.real) return null;
  const index = route.steps.findIndex(
    (step, i) =>
      i > 0 &&
      i < route.steps.length - 1 &&
      step.at > traveled + 40 &&
      /^(Turn|Keep|Take|Make)/.test(step.instruction),
  );
  return index > 0 ? index : null;
}

/** A step a little way into the trip, for demo moments (road work, missed turn). */
function demoStep(route: Route | null, turnsOnly: boolean) {
  if (!route?.real) return null;
  const index = route.steps.findIndex(
    (step, i) =>
      i > 0 &&
      step.at > route.meters * 0.15 &&
      step.at < route.meters * 0.8 &&
      (!turnsOnly || /^(Turn|Keep|Take|Make)/.test(step.instruction)),
  );
  return index > 0 ? index : null;
}

function NavigationScreen({
  place,
  route,
  traveled,
  progress,
  car,
  tone,
  driveMode,
  loc,
  onDriveMode,
  prompt,
  signalLost,
  rerouting,
  roadWorkStep,
  closure,
  speedLimit,
  simRate,
  onSimRate,
  canMissTurn,
  demoBusy,
  onDemoReroute,
  onDemoSheet,
  onPromptDone,
  onTryTheme,
  onEnd,
  offline,
}: {
  offline: OfflineDownloads;
  onEnd: () => void;
  signalLost: boolean;
  rerouting: RerouteReason | null;
  roadWorkStep: number | null;
  closure: LatLng | null;
  speedLimit: number | null;
  simRate: number;
  onSimRate: () => void;
  canMissTurn: boolean;
  demoBusy: boolean;
  onDemoReroute: (reason: "missed" | "closed") => void;
  onDemoSheet: (open: boolean) => void;
  place: Place;
  route: Route | null;
  traveled: number;
  progress: number;
  car: { pos: LatLng; bearing: number } | null;
  tone: MapTone;
  driveMode: DriveMode;
  loc: Loc;
  onDriveMode: (mode: DriveMode) => void;
  prompt: DiscoveryPrompt;
  onPromptDone: () => void;
  onTryTheme: () => void;
}) {
  const totalMeters = route?.meters ?? 0;
  const totalSeconds = route?.seconds ?? place.minutes * 60;
  const remainingMiles = Math.max(0, toMiles(totalMeters) * (1 - progress));
  const remainingMinutes = Math.max(0, Math.ceil((totalSeconds / 60) * (1 - progress)));
  const arrival = useMemo(() => {
    const date = new Date(appNow().getTime() + remainingMinutes * 60_000);
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }, [remainingMinutes]);
  const locationBlocked = loc.status === "denied" || loc.status === "unsupported";
  const [demoSheet, setDemoSheetState] = useState(false);
  const setDemoSheet = (open: boolean) => {
    setDemoSheetState(open);
    onDemoSheet(open); // pause the simulated drive while choosing
  };
  // The street you're on now (the step you're driving along).
  // Move the camera in when a real turn is close (not for "continue straight").
  const turnAhead = route?.real ? upcoming(route, traveled) : null;
  const closeTurn =
    !rerouting &&
    !!turnAhead &&
    turnAhead.toNext < 180 &&
    !/^(Continue|Start driving)/.test(turnAhead.next.instruction);

  return (
    <main className="navigation-screen">
      <div className="navigation-map">
        <RealMap
          mode="follow"
          tone={tone}
          route={route}
          car={car}
          destination={place}
          hazard={closure}
          label={`Map showing route to ${place.name}`}
          recenterTop={196}
          closeTurn={closeTurn}
        />
      </div>
      <TurnBanner
        step={
          rerouting
            ? rerouteBanner(rerouting, place)
            : nextStep(place, route, traveled, progress, roadWorkStep)
        }
      />
      {speedLimit && <SpeedLimitSign mph={speedLimit} />}
      {prompt === "offline" && (
        <div className="navigation-prompt">
          <ContextPrompt
            title={offlineCopy(signalLost, offline).title}
            message={offlineCopy(signalLost, offline).message}
            actionLabel="OK"
            onAction={onPromptDone}
            onDismiss={onPromptDone}
          />
        </div>
      )}
      {prompt === "theme" && (
        <div className="navigation-prompt">
          <ContextPrompt
            title="Driving at night?"
            message="Try the Amber dark theme to reduce eye strain."
            actionLabel="Try it"
            tone="yellow"
            onAction={onTryTheme}
            onDismiss={onPromptDone}
          />
        </div>
      )}
      <div className="drive-progress-label">{Math.round(progress * 100)}% of trip</div>
      {driveMode === "sim" && (
        <button
          className="sim-rate-button"
          onClick={onSimRate}
          aria-label={`Simulation speed ${simRate} times. Tap to change.`}
        >
          {simRate}×
        </button>
      )}
      {driveMode === "sim" && !rerouting && !demoBusy && route?.real && (
        <button className="reroute-demo-button" onClick={() => setDemoSheet(true)}>
          <span aria-hidden="true">↻</span>
          Demo reroute
        </button>
      )}
      {demoSheet && (
        <BottomSheet title="Demo a reroute" onDismiss={() => setDemoSheet(false)}>
          <div className="reroute-choices">
            <button
              disabled={!canMissTurn}
              onClick={() => {
                setDemoSheet(false);
                onDemoReroute("missed");
              }}
            >
              <span className="reroute-icon reroute-icon--missed" aria-hidden="true">↱</span>
              <span>
                <strong>Missed a turn</strong>
                <small>
                  {canMissTurn
                    ? "At the next turn, the car keeps going straight, then a new route is found."
                    : "No turns left on this route to miss."}
                </small>
              </span>
            </button>
            <button
              onClick={() => {
                setDemoSheet(false);
                onDemoReroute("closed");
              }}
            >
              <span className="reroute-icon reroute-icon--closed" aria-hidden="true">!</span>
              <span>
                <strong>Road closed ahead</strong>
                <small>Construction blocks the route, so StopLight finds a way around it.</small>
              </span>
            </button>
          </div>
          <p className="reroute-note">Demo only: this simulates the event on the current trip.</p>
        </BottomSheet>
      )}
      <button
        className="drive-mode-toggle"
        disabled={driveMode === "sim" && locationBlocked}
        onClick={() => {
          if (driveMode === "sim") {
            loc.request();
            onDriveMode("live");
          } else {
            onDriveMode("sim");
          }
        }}
      >
        <span className={`drive-mode-dot ${driveMode === "live" ? "is-live" : ""}`} aria-hidden="true" />
        {driveMode === "live"
          ? loc.position
            ? "Live GPS · tap to simulate"
            : "Waiting for GPS…"
          : locationBlocked
            ? "Simulated · location off"
            : "Simulated · use live GPS"}
      </button>
      <button
        className="drive-progress-label"
        style={{
          left: "var(--space-4)",
          right: "auto",
          padding: "0 var(--space-5)",
          border: 0,
          background: "var(--color-safety)",
          color: "#fff",
          cursor: "pointer",
        }}
        onClick={onEnd}
      >
        End trip
      </button>
      <TripBar
        arrival={arrival}
        minutes={remainingMinutes}
        distance={`${remainingMiles.toFixed(1)} mi`}
        progress={progress * 100}
      />
    </main>
  );
}

function ArrivalScreen({
  place,
  route,
  tone,
  frequent,
  onDone,
}: {
  place: Place;
  route: Route | null;
  tone: MapTone;
  /** "You go here often": offer a quick button. */
  frequent: { visits: number; onAdd: () => void; onDismiss: () => void } | null;
  onDone: () => void;
}) {
  return (
    <main className="arrival-screen">
      {frequent && (
        <div className="arrival-prompt">
          <ContextPrompt
            title={`You've been here ${frequent.visits} times`}
            message={`Add ${place.name} to your quick places for one-tap directions?`}
            actionLabel="Add"
            onAction={frequent.onAdd}
            onDismiss={frequent.onDismiss}
          />
        </div>
      )}
      <div className="arrival-map">
        <RealMap
          mode="fit"
          tone={tone}
          route={route}
          destination={place}
          padTop={90}
          padBottom={30}
          label={`Map of your trip to ${place.name}`}
        />
      </div>
      <section className="arrival-card">
        <div className="arrival-mark">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 21s6-5.4 6-11a6 6 0 1 0-12 0c0 5.6 6 11 6 11Z" />
            <circle cx="12" cy="10" r="2" />
          </svg>
        </div>
        <span className="section-label">DESTINATION REACHED</span>
        <div className="arrival-title">You've arrived at <strong>{place.name}</strong></div>
        <div className="arrival-summary">
          <div>
            <strong>{route ? Math.max(1, Math.round(route.seconds / 60)) : place.minutes} min</strong>
            <span>Drive time</span>
          </div>
          <div><strong>{route ? formatMiles(route.meters) : place.distance}</strong><span>Distance</span></div>
        </div>
        <PrimaryButton onClick={onDone}>Done</PrimaryButton>
      </section>
    </main>
  );
}

/** Which map style matches the current theme (and Home colors on the Home Screen). */
function mapTone(theme: Theme, home: HomeColors, brightMyColors: boolean): MapTone {
  if (home.mode === "day") return "day";
  if (home.mode === "custom") return { hue: home.hue, light: brightMyColors };
  if (theme === "amber") return "amber";
  if (theme === "low-blue") return "low-blue";
  return "night";
}

function DemoMenu() {
  const go = (path: string) => window.location.assign(path);
  return (
    <div className="app-shell">
      <main className="demo-menu">
        <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>
        <span className="section-label">STOPLIGHT GPS PROTOTYPE</span>
        <div className="demo-title">Choose a demo flow</div>
        <div className="demo-actions">
          <button onClick={() => go("/")}>Flow 1 - Navigate somewhere new</button>
          <button onClick={() => go("/?flow=2")}>Flow 2 - Morning commute</button>
          <button onClick={() => go("/?flow=3")}>Flow 3 - Safety button</button>
          <button onClick={() => go("/?flow=reroute")}>Rerouting demo</button>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  if (/^\/demo\/?$/.test(window.location.pathname)) return <DemoMenu />;

  // Flow 3 and the rerouting demo start mid-drive on the Flow 1 route.
  const startsDriving = DEMO === "3" || DEMO === "reroute";
  const [screen, setScreen] = useState<Screen>(startsDriving ? "navigation" : "home");
  const [place, setPlace] = useState<Place>(places.find((item) => item.id === "balboa")!);
  const [previewFrom, setPreviewFrom] = useState<"home" | "search">("home");
  // Remembered on this phone, so the chosen look stays on every screen and after reloads.
  const [theme, setTheme] = useStored<Theme>("stoplight-theme", "true-black");
  // Simulated drive: how far along the route the car is (meters), and how fast it's going.
  const [simMeters, setSimMeters] = useState(0);
  const simSpeed = useRef(0);
  const [simRate, setSimRate] = useState<(typeof SIM_RATES)[number]>(1);
  const [prompt, setPrompt] = useState<DiscoveryPrompt>(null);
  const [themeSheet, setThemeSheet] = useState(false);
  const [homeColors, setHomeColors] = useHomeColors();
  const [colorSheet, setColorSheet] = useState(false);
  const [settings, setSettings] = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const systemLight = usePrefersLight();
  // Bright or dark version of My colors: Auto follows the phone's light/dark appearance.
  const brightMyColors =
    settings.colorBrightness === "auto" ? systemLight : settings.colorBrightness === "light";
  const [quick, setQuick] = useQuickPlaces();
  const [quickSheet, setQuickSheet] = useState<{ place: Place; existing?: QuickPlace } | null>(null);
  const visits = useVisits();
  const [frequent, setFrequent] = useState<Place | null>(null);
  const [carMode, setCarMode] = useState(
    () => new URLSearchParams(window.location.search).get("display") === "car",
  );
  const [safety, setSafety] = useState<SafetyState>("closed");
  // The weak-signal prompt shows up at a random point in each trip.
  // (Flow 3 starts 30% in, so its prompts come later; the rerouting demo has none.)
  const randomPrompts = () => {
    if (DEMO === "reroute") return { signalAt: 2, themeAt: 2 };
    const signalAt = (DEMO === "3" ? 0.45 : 0.2) + Math.random() * 0.3;
    return { signalAt, themeAt: Math.min(signalAt + 0.12, 0.85) };
  };
  const shown = useRef({ offline: false, theme: false, ...randomPrompts() });
  const [signalLost, setSignalLost] = useState(false);
  const [reroute, setReroute] = useState<Reroute | null>(null);
  const [closure, setClosure] = useState<LatLng | null>(null);
  const [rerouted, setRerouted] = useState(false);
  const [demoPaused, setDemoPaused] = useState(false);
  const [driftTick, setDriftTick] = useState(0);
  const driftClock = useRef(0); // simulated ms since the car missed the turn
  const missedTurnDone = useRef(false);
  const [plannedMiss, setPlannedMiss] = useState<PlannedMiss | null>(null);
  const offRouteCount = useRef(0);
  const loc = useLocation();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [driveMode, setDriveMode] = useState<DriveMode>("sim");
  const liveBest = useRef(0);

  const route = trip?.placeId === place.id ? trip.route : null;
  const originIsYou = loc.position !== null;

  // Get a real driving route whenever a destination is being previewed or driven to.
  const wantRoute = screen === "preview" || screen === "navigation";
  useEffect(() => {
    if (!wantRoute) return;
    const have = trip?.placeId === place.id;
    if (have && (screen === "navigation" || trip!.from === "you" || !originIsYou)) return;
    const controller = new AbortController();
    const from = loc.position ?? FALLBACK_ORIGIN;
    const to = { lat: place.lat, lng: place.lng };
    const source = originIsYou ? "you" : "fallback";
    // Flow 2: the usual way to work has road work, so suggest another way.
    const detour = DEMO === "2" && place.id === "work";
    getRoute(from, to, controller.signal, { alternatives: detour })
      .then((found) => {
        const { alternatives, ...fastest } = found;
        if (detour) {
          const other = alternatives?.[0];
          setTrip({
            placeId: place.id,
            route: other ?? fastest,
            usual: other ? fastest : null,
            detour: true,
            from: source,
          });
        } else {
          setTrip({ placeId: place.id, route: fastest, from: source });
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setTrip({ placeId: place.id, route: straightRoute(from, to), from: source });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantRoute, place.id, originIsYou]);

  // How far along the route you are: simulated by time, or from real GPS.
  let traveled = 0;
  if (route) {
    if (driveMode === "live" && loc.position) {
      // Only count progress while you're actually on the route (not off to the side).
      if (distanceFromRoute(route, loc.position) <= 50) {
        liveBest.current = Math.max(liveBest.current, metersAlong(route, loc.position));
      }
      traveled = liveBest.current;
    } else {
      traveled = Math.min(simMeters, route.meters);
    }
  }
  const progress = route
    ? Math.min(traveled / (route.meters || 1), 1)
    : 0;
  // Rerouting demo: after missing the turn, the car follows the real road it ended up on.
  const driftCar =
    reroute?.phase === "drift"
      ? pointAlong(
          reroute.path,
          Math.min(1, driftClock.current / reroute.duration) *
            Math.min(reroute.path.meters, MISSED_TURN_METERS),
        )
      : reroute?.phase === "fetch"
        ? { pos: reroute.pos, bearing: reroute.bearing }
        : null;
  void driftTick; // re-render the drifting car
  const car = driftCar
    ? driftCar
    : !route
    ? null
    : driveMode === "live" && loc.position
      ? {
          pos: loc.position,
          bearing: loc.heading ?? pointAlong(route, traveled).bearing,
        }
      : pointAlong(route, traveled);
  const nearEnd =
    (driveMode === "live" && loc.position !== null && haversine(loc.position, place) < 40) ||
    (driveMode === "sim" && route !== null && route.meters - traveled < 6);

  const tone = mapTone(theme, homeColors, brightMyColors);
  const colorStyle = homeStyle(homeColors, brightMyColors);

  const driving =
    screen === "navigation" &&
    safety === "closed" &&
    !themeSheet &&
    driveMode === "sim" &&
    reroute === null &&
    !demoPaused &&
    route !== null;

  // Flow 1 (and Flow 3, which drives the Flow 1 route): a Road Work Ahead alert.
  // (Once per trip: not again on a new route after rerouting.)
  const roadWorkStep = useMemo(
    () =>
      driveMode === "sim" && !rerouted && (DEMO === "1" || DEMO === "3")
        ? demoStep(route, false)
        : null,
    [route, driveMode, rerouted],
  );

  /**
   * Plan to miss the turn at `stepIndex`: work out the real road straight through
   * that intersection (the routing service follows actual streets), so the car
   * drives somewhere believable instead of off the road.
   */
  const planMissedTurn = (stepIndex: number) => {
    if (!route) return;
    const at = route.steps[stepIndex].at;
    const turnPoint = pointAlong(route, at).pos;
    const heading = pointAlong(route, Math.max(0, at - 20)).bearing;
    const ahead = moveAlong(turnPoint, heading, MISSED_TURN_METERS + 50);
    setPlannedMiss({ at, path: null });
    getRoute(turnPoint, ahead, undefined, { startBearing: heading })
      .then((found) => {
        const { alternatives: _skip, ...path } = found;
        // Only use it if it really heads on from the turn (not a long detour).
        return path.meters < MISSED_TURN_METERS * 3 ? path : straightRoute(turnPoint, ahead);
      })
      .catch(() => straightRoute(turnPoint, ahead))
      .then((path) => setPlannedMiss((current) => (current?.at === at ? { at, path } : current)));
  };

  // Rerouting demo page: start a short way before the first turn, and plan to miss it.
  const demoStarted = useRef(false);
  useEffect(() => {
    if (DEMO !== "reroute" || demoStarted.current || !route || screen !== "navigation") return;
    demoStarted.current = true;
    missedTurnDone.current = true;
    const step = nextTurnAhead(route, route.meters * 0.12) ?? nextTurnAhead(route, 0);
    if (step === null) return;
    // Start about 100 m before the turn, already driving at city speed.
    setSimMeters(Math.max(0, route.steps[step].at - 100));
    simSpeed.current = 12;
    planMissedTurn(step);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, screen]);

  // At the planned turn: wait for the wrong-way road if it's still loading, then take it.
  useEffect(() => {
    if (!plannedMiss || !route || screen !== "navigation" || driveMode !== "sim" || reroute) return;
    if (traveled < plannedMiss.at) return;
    if (!plannedMiss.path) {
      setDemoPaused(true); // hold at the turn for a moment
      return;
    }
    const path = plannedMiss.path;
    setPlannedMiss(null);
    setDemoPaused(false);
    const meters = Math.min(path.meters, MISSED_TURN_METERS);
    driftClock.current = 0;
    setReroute({
      phase: "drift",
      reason: "missed",
      path,
      start: Date.now(),
      // Same speed the car was going (a missed turn isn't taken at a crawl).
      duration: (meters / Math.max(simSpeed.current, 7)) * 1000,
    });
  }, [traveled, plannedMiss, route, screen, driveMode, reroute]);

  // Clear any tip card while rerouting, so the banner has the driver's attention.
  useEffect(() => {
    if (reroute) setPrompt(null);
  }, [reroute]);


  // Just switched to live GPS: use the route from where you really are.
  const liveSynced = useRef(false);
  useEffect(() => {
    if (screen !== "navigation" || driveMode !== "live" || liveSynced.current) return;
    if (!route || !loc.position || reroute) return;
    liveSynced.current = true;
    offRouteCount.current = 0;
    if (distanceFromRoute(route, loc.position) > 50) {
      // You're not on this route (it was planned for the simulated car): get a new one.
      setReroute({
        phase: "fetch",
        reason: "live",
        pos: loc.position,
        bearing: loc.heading ?? pointAlong(route, traveled).bearing,
      });
    } else {
      // You're on it: pick up the directions from your real spot.
      liveBest.current = metersAlong(route, loc.position);
    }
  }, [screen, driveMode, route, loc.position, reroute]);

  // Live GPS: if you're well off the route for a few updates, reroute from where you are.
  useEffect(() => {
    if (screen !== "navigation" || driveMode !== "live" || !route || reroute || !loc.position) return;
    const off = distanceFromRoute(route, loc.position);
    if (off > 60) offRouteCount.current += 1;
    else if (off < 40) offRouteCount.current = 0;
    if (offRouteCount.current >= 3) {
      offRouteCount.current = 0;
      setReroute({
        phase: "fetch",
        reason: "off-route",
        pos: loc.position,
        bearing: loc.heading ?? 0,
      });
    }
  }, [loc.position, screen, driveMode, route, reroute]);

  // Get the new route.
  useEffect(() => {
    if (reroute?.phase !== "fetch") return;
    const controller = new AbortController();
    const to = { lat: place.lat, lng: place.lng };
    // Keep "Rerouting…" up long enough to read.
    const minimum = new Promise((resolve) =>
      window.setTimeout(resolve, reroute.reason === "closed" ? 1800 : 900),
    );
    const avoid = reroute.avoid;
    const startBearing =
      (reroute.reason === "off-route" || reroute.reason === "live") && !loc.heading
        ? undefined
        : reroute.bearing;
    const strip = ({ alternatives: _alts, ...route }: Route): Route => route;
    const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

    /** A new route that really goes around the closure (not through it). */
    const findDetour = async (): Promise<Route> => {
      const CLEAR = 50; // meters the new route must stay away from the closure
      const first = await getRoute(reroute.pos, to, controller.signal, {
        alternatives: true,
        startBearing,
      });
      const options = [strip(first), ...(first.alternatives ?? [])];
      const clear = options.filter((option) => distanceFromRoute(option, avoid!) >= CLEAR);
      if (clear.length) return clear.reduce((a, b) => (b.seconds < a.seconds ? b : a));

      // No ready-made way around: go via a side street to the left or right of the closure.
      const roadBearing = reroute.avoidBearing ?? reroute.bearing;
      let fallback = options[0];
      for (const out of [350, 700]) {
        const detours: Route[] = [];
        for (const side of [-90, 90]) {
          await pause(400); // be gentle with the free routing server
          const via = moveAlong(avoid!, roadBearing + side, out);
          try {
            const detour = strip(
              await getRoute(reroute.pos, to, controller.signal, { via: [via], startBearing }),
            );
            if (distanceFromRoute(detour, avoid!) >= CLEAR) detours.push(detour);
            else if (distanceFromRoute(detour, avoid!) > distanceFromRoute(fallback, avoid!)) {
              fallback = detour;
            }
          } catch (error) {
            if (controller.signal.aborted) throw error;
          }
        }
        if (detours.length) return detours.reduce((a, b) => (b.seconds < a.seconds ? b : a));
      }
      return fallback;
    };

    Promise.all([
      (avoid
        ? findDetour()
        : getRoute(reroute.pos, to, controller.signal, { startBearing }).then(strip)
      ).catch(() => straightRoute(reroute.pos, to)),
      minimum,
    ]).then(([found]) => {
      if (controller.signal.aborted) return;
      const fresh = found as Route;
      setTrip({ placeId: place.id, route: fresh, from: trip?.from ?? "fallback" });
      setSimMeters(0);
      simSpeed.current = Math.min(simSpeed.current, 8); // pull away gently on the new route
      liveBest.current = 0;
      setRerouted(true);
      setReroute(null);
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reroute]);

  // A real "signal lost" message only when the phone actually goes offline.
  useEffect(() => {
    if (screen !== "navigation") return;
    const lost = () => {
      setSignalLost(true);
      setPrompt((current) => current ?? "offline");
    };
    window.addEventListener("offline", lost);
    return () => window.removeEventListener("offline", lost);
  }, [screen]);

  // Speed limit where the car is (shown on the sign, and the simulated car drives at it).
  const currentStreet = (() => {
    if (!route?.real) return "";
    let i = 0;
    while (i + 1 < route.steps.length && route.steps[i + 1].at <= traveled) i += 1;
    return route.steps[i].street;
  })();
  const speedLimit = useSpeedLimit(
    screen === "navigation" && !reroute ? route : null,
    traveled,
    currentStreet,
    driveMode === "sim",
  );

  // Flow 3 starts mid-drive: about 30% into the Flow 1 route, already moving.
  const flow3Started = useRef(false);
  useEffect(() => {
    if (DEMO !== "3" || flow3Started.current || !route || screen !== "navigation") return;
    flow3Started.current = true;
    setSimMeters(route.meters * 0.3);
    simSpeed.current = 12;
  }, [route, screen]);

  // Smooth simulated driving: move a little every screen frame.
  const live = useRef({ route, speedLimit, simRate, reroute, plannedMiss });
  live.current = { route, speedLimit, simRate, reroute, plannedMiss };
  const drifting = reroute?.phase === "drift";
  useEffect(() => {
    if (!driving && !drifting) return;
    let frame = 0;
    let last = performance.now();
    let lastDraw = 0;
    const step = (now: number) => {
      // Simulated seconds since the last frame (capped, e.g. after switching tabs).
      const dt = (Math.min(now - last, 100) / 1000) * live.current.simRate;
      last = now;
      const current = live.current;
      if (current.reroute?.phase === "drift") {
        driftClock.current += dt * 1000;
        if (driftClock.current >= current.reroute.duration) {
          const path = current.reroute.path;
          const end = pointAlong(path, Math.min(path.meters, MISSED_TURN_METERS));
          setReroute({ phase: "fetch", reason: current.reroute.reason, pos: end.pos, bearing: end.bearing });
          return;
        }
        if (now - lastDraw > 30) {
          lastDraw = now;
          setDriftTick((tick) => tick + 1);
        }
      } else if (current.route) {
        const r = current.route;
        setSimMeters((meters) => {
          const want = targetSpeed(r, meters, current.speedLimit, current.plannedMiss?.at);
          const speed = simSpeed.current;
          const change = want > speed ? Math.min(want - speed, ACCEL * dt) : -Math.min(speed - want, DECEL * dt);
          simSpeed.current = Math.max(0, speed + change);
          return Math.min(r.meters, meters + simSpeed.current * dt);
        });
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [driving, drifting]);

  useEffect(() => {
    if (screen !== "navigation" || reroute) return;
    // Simulated drives: a weak-signal moment at a random point in the trip.
    if (
      driveMode === "sim" &&
      progress >= shown.current.signalAt &&
      !shown.current.offline &&
      prompt === null
    ) {
      shown.current.offline = true;
      setSignalLost(false);
      setPrompt("offline");
      return;
    }
    if (
      progress >= shown.current.themeAt &&
      !shown.current.theme &&
      prompt === null
    ) {
      shown.current.theme = true;
      setPrompt("theme");
    }
    // Live GPS only "arrives" when you're really at the destination.
    if ((driveMode === "sim" && progress >= 0.995) || nearEnd) {
      setPrompt(null);
      setScreen("arrival");
    }
  }, [progress, nearEnd, prompt, screen, reroute, driveMode]);

  const counted = useRef<string | null>(null);
  useEffect(() => {
    if (screen !== "arrival") {
      counted.current = null;
      return;
    }
    if (counted.current === place.id) return;
    counted.current = place.id;
    const trips = visits.count(place) + 1;
    visits.record(place);
    const alreadyQuick = quick.some((item) => samePlace(item.place, place));
    setFrequent(trips >= FREQUENT_AFTER && !alreadyQuick && !visits.dismissed(place) ? place : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, place]);

  const choosePlace = (nextPlace: Place) => {
    setPlace(nextPlace);
    if (screen !== "preview") setPreviewFrom(screen === "search" ? "search" : "home");
    setScreen("preview");
  };

  const startDrive = () => {
    setSimMeters(0);
    simSpeed.current = 0;
    liveSynced.current = false;
    liveBest.current = 0;
    shown.current = { offline: false, theme: false, ...randomPrompts() };
    setSignalLost(false);
    setReroute(null);
    setClosure(null);
    setRerouted(false);
    setPlannedMiss(null);
    setDemoPaused(false);
    setPrompt(null);
    setScreen("navigation");
  };

  const returnHome = () => {
    setSimMeters(0);
    simSpeed.current = 0;
    setReroute(null);
    setPlannedMiss(null);
    setClosure(null);
    setPrompt(null);
    setSafety("closed");
    setScreen("home");
  };

  const onDriveMode = (mode: DriveMode) => {
    if (mode === "sim") {
      // Carry on simulating from wherever you were on the route.
      setSimMeters(traveled);
      simSpeed.current = 8;
    } else {
      // Live GPS: forget the simulated progress and demo-only events;
      // the route is checked against your real location below.
      liveBest.current = 0;
      liveSynced.current = false;
      setPlannedMiss(null);
      setClosure(null);
      setDemoPaused(false);
    }
    setReroute(null);
    setDriveMode(mode);
  };

  const onDemoReroute = (reason: "missed" | "closed") => {
    if (!route || !car) return;
    if (reason === "missed") {
      // Drive on to the next turn as normal, then miss it.
      const step = nextTurnAhead(route, traveled);
      if (step !== null) planMissedTurn(step);
    } else {
      // Construction a little way ahead on the route: stop and find a way around.
      const closedAt = pointAlong(route, Math.min(traveled + 250, route.meters * 0.95));
      setClosure(closedAt.pos);
      setReroute({
        phase: "fetch",
        reason,
        pos: car.pos,
        bearing: car.bearing,
        avoid: closedAt.pos,
        avoidBearing: closedAt.bearing,
      });
    }
  };

  const saveQuick = (next: QuickPlace[]) => {
    setQuick(next);
    if (quickSheet && frequent && samePlace(quickSheet.place, frequent)) setFrequent(null);
    setQuickSheet(null);
  };

  // Everything that pops up over the app, shared by the phone and the car display.
  const overlays = (
    <>
      {themeSheet && (
        <ThemePicker
          theme={theme}
          onTheme={(nextTheme) => {
            setTheme(nextTheme);
            // The dark themes only show in Dark mode, so picking one switches to Dark.
            setHomeColors((colors) => ({ ...colors, mode: "night" }));
          }}
          onClose={() => {
            setThemeSheet(false);
            setPrompt(null);
          }}
        />
      )}
      {colorSheet && (
        <HomeColorSheet
          colors={homeColors}
          brightMyColors={brightMyColors}
          brightnessLabel={
            settings.colorBrightness === "auto"
              ? `Showing the ${brightMyColors ? "bright" : "dark"} version: it follows your phone's light or dark appearance. Change this in Settings.`
              : `Always the ${brightMyColors ? "bright" : "dark"} version. Change this in Settings.`
          }
          onChange={setHomeColors}
          onClose={() => setColorSheet(false)}
        />
      )}
      {settingsOpen && (
        <SettingsSheet
          settings={settings}
          onChange={setSettings}
          systemLight={systemLight}
          inCarMode={carMode}
          onOpenColors={() => {
            setSettingsOpen(false);
            setColorSheet(true);
          }}
          onCarMode={() => {
            setSettingsOpen(false);
            setCarMode((on) => !on);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {quickSheet && (
        <SaveQuickSheet
          place={quickSheet.place}
          existing={quickSheet.existing}
          quick={quick}
          onSave={saveQuick}
          onRemove={
            quickSheet.existing
              ? () => saveQuick(quick.filter((item) => item !== quickSheet.existing))
              : undefined
          }
          onClose={() => setQuickSheet(null)}
        />
      )}
      {safety !== "closed" && (
        <SafetyOverlay
          state={safety}
          crashDetection={settings.crashDetection}
          backLabel={screen === "navigation" ? "Back to navigation" : "Done"}
          onCancel={() => setSafety("closed")}
          onTest={() => setSafety("sent")}
          onBack={() => setSafety("closed")}
        />
      )}
    </>
  );

  const frequentOffer = frequent
    ? {
        visits: visits.count(frequent),
        onAdd: () => setQuickSheet({ place: frequent }),
        onDismiss: () => {
          visits.dismiss(frequent);
          setFrequent(null);
        },
      }
    : null;

  if (carMode) {
    const totalSeconds = route?.seconds ?? place.minutes * 60;
    const minutesLeft = Math.max(0, Math.ceil((totalSeconds / 60) * (1 - progress)));
    const turnAhead = route?.real ? upcoming(route, traveled) : null;
    const offline = offlineCopy(signalLost, settings.offline);
    const carPrompt: CarPrompt | null =
      screen === "navigation" && prompt === "offline"
        ? { ...offline, actionLabel: "OK", tone: "green", onAction: () => setPrompt(null), onDismiss: () => setPrompt(null) }
        : screen === "navigation" && prompt === "theme"
          ? {
              title: "Driving at night?",
              message: "Try the Amber dark theme to reduce eye strain.",
              actionLabel: "Try it",
              tone: "yellow",
              onAction: () => setThemeSheet(true),
              onDismiss: () => setPrompt(null),
            }
          : screen === "arrival" && frequentOffer
            ? {
                title: `You've been here ${frequentOffer.visits} times`,
                message: `Add ${place.name} to your quick places?`,
                actionLabel: "Add",
                tone: "green",
                onAction: frequentOffer.onAdd,
                onDismiss: frequentOffer.onDismiss,
              }
            : null;
    return (
      <CarDisplay
        screen={screen}
        place={place}
        route={route}
        detourNote={trip?.detour && route ? "Road work on your usual route · suggested detour" : null}
        car={car}
        user={loc.position}
        step={reroute ? rerouteBanner(reroute.reason, place) : nextStep(place, route, traveled, progress, roadWorkStep)}
        progress={progress}
        stats={{
          arrival: new Date(appNow().getTime() + minutesLeft * 60_000).toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          }),
          minutes: minutesLeft,
          miles: Math.max(0, toMiles(route?.meters ?? 0) * (1 - progress)),
        }}
        speedLimit={speedLimit}
        closeTurn={
          !reroute && !!turnAhead && turnAhead.toNext < 180 && !/^(Continue|Start driving)/.test(turnAhead.next.instruction)
        }
        hazard={closure}
        prompt={carPrompt}
        quick={quick}
        tone={tone}
        themeClass={`theme-${theme}`}
        style={colorStyle}
        showLogo={settings.showLogo}
        showSafety={settings.showSafety}
        now={appNow}
        overlays={overlays}
        onPlace={choosePlace}
        onQuickEdit={(item) => setQuickSheet({ place: item.place, existing: item })}
        onBack={() => setScreen("home")}
        onGo={startDrive}
        onEnd={returnHome}
        onDone={returnHome}
        onSafety={() => setSafety("mode")}
        onSettings={() => setSettingsOpen(true)}
        onPhoneView={() => setCarMode(false)}
      />
    );
  }

  return (
    <div className="app-shell">
      <div className={`phone theme-${theme}`} style={colorStyle}>
        <StatusBar />
        {screen === "home" && (
          <HomeScreen
            onSearch={() => setScreen("search")}
            onPlace={choosePlace}
            onColors={() => setColorSheet(true)}
            onSettings={() => setSettingsOpen(true)}
            quick={quick}
            onQuickEdit={(item) => setQuickSheet({ place: item.place, existing: item })}
            showLogo={settings.showLogo}
            showSafety={settings.showSafety}
            loc={loc}
            tone={tone}
          />
        )}
        {screen === "search" && (
          <SearchScreen
            onBack={() => setScreen("home")}
            onPlace={choosePlace}
            onSave={(found) => setQuickSheet({ place: found })}
            loc={loc}
          />
        )}
        {screen === "preview" && (
          <RoutePreview
            place={place}
            trip={route ? trip : null}
            loc={loc}
            tone={tone}
            backLabel={previewFrom === "home" ? "Back to Home" : "Back to Search"}
            onBack={() => setScreen(previewFrom)}
            onGo={startDrive}
            onPlace={choosePlace}
          />
        )}
        {screen === "navigation" && (
          <NavigationScreen
            place={place}
            route={route}
            traveled={traveled}
            progress={progress}
            car={car}
            tone={tone}
            driveMode={driveMode}
            loc={loc}
            onDriveMode={onDriveMode}
            prompt={prompt}
            signalLost={signalLost}
            rerouting={reroute?.reason ?? null}
            roadWorkStep={roadWorkStep}
            closure={closure}
            speedLimit={speedLimit}
            simRate={simRate}
            onSimRate={() =>
              setSimRate((rate) => SIM_RATES[(SIM_RATES.indexOf(rate) + 1) % SIM_RATES.length])
            }
            canMissTurn={nextTurnAhead(route, traveled) !== null}
            demoBusy={plannedMiss !== null}
            onDemoSheet={setDemoPaused}
            onDemoReroute={onDemoReroute}
            onPromptDone={() => setPrompt(null)}
            onTryTheme={() => setThemeSheet(true)}
            onEnd={returnHome}
            offline={settings.offline}
          />
        )}
        {screen === "arrival" && (
          <ArrivalScreen
            place={place}
            route={route}
            tone={tone}
            frequent={frequentOffer}
            onDone={returnHome}
          />
        )}

        {settings.showSafety && <SafetyButton onClick={() => setSafety("mode")} />}
        {overlays}
        <div className="home-indicator" />
      </div>
    </div>
  );
}
