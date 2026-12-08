import { useEffect, useMemo, useRef, useState } from "react";
import {
  BottomSheet,
  ContextPrompt,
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
import { HomeColorSheet, homeStyle, useHomeColors } from "./homeColors";
import {
  FALLBACK_LABEL,
  FALLBACK_ORIGIN,
  formatMiles,
  formatStepDistance,
  getRoute,
  haversine,
  metersAlong,
  pointAlong,
  searchPlaces,
  speedLimitAt,
  straightRoute,
  toMiles,
  useLocation,
  type LatLng,
  type LocationStatus,
  type Route,
} from "./geo";
import { RealMap, type MapTone } from "./RealMap";

type Screen = "home" | "search" | "preview" | "navigation" | "arrival";
type Theme = "true-black" | "amber" | "low-blue";
type DiscoveryPrompt = "offline" | "theme" | null;
type SafetyState = "closed" | "mode" | "sent";
type DriveMode = "sim" | "live";
type Trip = { placeId: string; route: Route; from: "you" | "fallback" };
type Loc = ReturnType<typeof useLocation>;

const SIMULATION_MS = 60_000;
const FUEL_LEVEL = 18;

function LiveClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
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

function HomeScreen({
  onSearch,
  onPlace,
  onColors,
  loc,
  tone,
}: {
  onColors: () => void;
  onSearch: () => void;
  onPlace: (place: Place) => void;
  loc: Loc;
  tone: MapTone;
}) {
  const chips: {
    label: string;
    placeId: string;
    tone: "green" | "yellow" | "red";
    /** Search for the closest place of this kind instead of a saved address. */
    nearest?: string;
  }[] = [
    { label: "Head home?", placeId: "work", tone: "green" },
    { label: "Pickup at 3:30", placeId: "gym", tone: "yellow" },
  ];

  if (FUEL_LEVEL < 25) {
    chips.push({
      label: "Gas low · 15 mi left",
      placeId: "gas",
      tone: "red",
      nearest: "gas station",
    });
  }

  const [finding, setFinding] = useState<string | null>(null);
  const [locationHelp, setLocationHelp] = useState(false);
  const pick = async (chip: (typeof chips)[number]) => {
    const saved = places.find((place) => place.id === chip.placeId)!;
    if (!chip.nearest) return onPlace(saved);
    if (finding) return;
    setFinding(chip.placeId);
    try {
      // Closest one to where you are (results come back nearest first).
      const [closest] = await searchPlaces(chip.nearest, loc.position ?? FALLBACK_ORIGIN);
      onPlace(
        closest
          ? { ...closest, name: closest.name || "Gas station", distance: "", minutes: 0, turns: [] }
          : saved,
      );
    } catch {
      onPlace(saved); // Search unavailable: use the saved station.
    } finally {
      setFinding(null);
    }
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
        />
        <LocationButton
          status={loc.status}
          onClick={loc.request}
          onHelp={() => setLocationHelp(true)}
        />
      </div>
      <div className="home-brand">
        <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>
        <div>
          <div className="brand-name">StopLight</div>
          <div className="brand-tagline">Get going. Keep going.</div>
        </div>
      </div>
      <button className="colors-button" onClick={onColors} aria-label="Change Home Screen colors">
        <span aria-hidden="true" />
        Colors
      </button>
      <section className="home-actions" aria-label="Choose a destination">
        <div className="section-label">READY WHEN YOU ARE</div>
        <div className="suggestion-list">
          {chips.map((chip) => (
            <SuggestionChip
              key={chip.placeId}
              label={finding === chip.placeId ? "Finding the closest…" : chip.label}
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
        <div className="privacy-note">
          <span className="privacy-dot" />
          No account. Your trips stay on this phone.
        </div>
      </section>
      {locationHelp && <LocationHelp onClose={() => setLocationHelp(false)} />}
    </main>
  );
}

/** A saved or searched place, with its distance from where you are. */
function withDistance(place: Place, origin: LatLng): Place {
  return { ...place, distance: formatMiles(haversine(origin, place)), minutes: 0 };
}

function SearchScreen({
  onBack,
  onPlace,
  loc,
}: {
  onBack: () => void;
  onPlace: (place: Place) => void;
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
          <ResultRow key={place.id} place={place} onClick={() => onPlace(place)} />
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
}: {
  place: Place;
  trip: Trip | null;
  loc: Loc;
  tone: MapTone;
  backLabel: string;
  onBack: () => void;
  onGo: () => void;
}) {
  const route = trip?.route ?? null;
  return (
    <main className="preview-screen">
      <div className="preview-map">
        <RealMap
          mode="fit"
          tone={tone}
          user={loc.position}
          route={route}
          destination={place}
          padTop={130}
          padBottom={40}
          label={`Map showing route to ${place.name}`}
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
        <div className="route-quality">
          <span>{route?.real === false ? "ESTIMATE" : "BEST"}</span>
          {!route
            ? "Finding the fastest route…"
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
    <BottomSheet title="Night theme" onDismiss={onClose}>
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
  onCancel,
  onTest,
  onBack,
}: {
  state: SafetyState;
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
            <PrimaryButton onClick={onBack}>Back to navigation</PrimaryButton>
          </>
        )}
      </section>
    </div>
  );
}

/** The next maneuver and how far away it is. */
function nextStep(place: Place, route: Route | null, traveled: number, progress: number): TurnStep {
  if (!route || !route.real) {
    // No real route: fall back to the sample directions.
    const turns = place.turns.length
      ? place.turns
      : [{ distance: "", instruction: "Head toward", street: place.name }];
    return turns[Math.min(Math.floor(progress * turns.length), turns.length - 1)];
  }
  const { next, toNext } = upcoming(route, traveled);
  return {
    distance: formatStepDistance(toNext),
    instruction: next.instruction,
    street: next.street,
    sign: next.sign,
    toward: next.toward,
    // Lane arrows only once the turn is within about a mile.
    lanes: toNext < 1600 ? next.lanes : undefined,
  };
}

/** The next maneuver on a real route, and how many meters away it is. */
function upcoming(route: Route, traveled: number) {
  const { steps } = route;
  let i = 0;
  while (i + 1 < steps.length && steps[i + 1].at <= traveled) i += 1;
  const next = steps[Math.min(i + 1, steps.length - 1)];
  return { next, toNext: Math.max(0, next.at - traveled) };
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
  onPromptDone,
  onTryTheme,
  onEnd,
}: {
  onEnd: () => void;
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
    const date = new Date(Date.now() + remainingMinutes * 60_000);
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }, [remainingMinutes]);
  const locationBlocked = loc.status === "denied" || loc.status === "unsupported";
  const speedLimit = route ? speedLimitAt(route, traveled) : null;
  // Move the camera in when a real turn is close (not for "continue straight").
  const turnAhead = route?.real ? upcoming(route, traveled) : null;
  const closeTurn =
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
          label={`Map showing route to ${place.name}`}
          recenterTop={196}
          closeTurn={closeTurn}
        />
      </div>
      <TurnBanner step={nextStep(place, route, traveled, progress)} />
      {speedLimit && <SpeedLimitSign mph={speedLimit} />}
      {prompt === "offline" && (
        <div className="navigation-prompt">
          <ContextPrompt
            title="Weak signal ahead"
            message="We saved this route offline."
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
            message="Try the Amber night theme to reduce eye strain."
            actionLabel="Try it"
            tone="yellow"
            onAction={onTryTheme}
            onDismiss={onPromptDone}
          />
        </div>
      )}
      <div className="drive-progress-label">{Math.round(progress * 100)}% of trip</div>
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
  onDone,
}: {
  place: Place;
  route: Route | null;
  tone: MapTone;
  onDone: () => void;
}) {
  return (
    <main className="arrival-screen">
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
function mapTone(
  theme: Theme,
  home: { mode: "night" | "day" | "custom"; hue: number } | null,
): MapTone {
  if (home?.mode === "day") return "day";
  if (home?.mode === "custom") return { hue: home.hue };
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
          <button onClick={() => go("/")}>Flow 1 - Long drive</button>
          <button onClick={() => go("/?time=17:00")}>Flow 2 - Routine</button>
          <button onClick={() => go("/?flow=3")}>Flow 3 - Safety</button>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  if (window.location.pathname === "/demo") return <DemoMenu />;

  const params = new URLSearchParams(window.location.search);
  const safetyDemo = params.get("flow") === "3";
  const [screen, setScreen] = useState<Screen>(safetyDemo ? "navigation" : "home");
  const [place, setPlace] = useState<Place>(
    places.find((item) => item.id === (safetyDemo ? "work" : "balboa"))!,
  );
  const [previewFrom, setPreviewFrom] = useState<"home" | "search">("home");
  const [theme, setTheme] = useState<Theme>("true-black");
  const [elapsed, setElapsed] = useState(safetyDemo ? 18_000 : 0);
  const [prompt, setPrompt] = useState<DiscoveryPrompt>(null);
  const [themeSheet, setThemeSheet] = useState(false);
  const [homeColors, setHomeColors] = useHomeColors();
  const [colorSheet, setColorSheet] = useState(false);
  const [safety, setSafety] = useState<SafetyState>("closed");
  const shown = useRef({ offline: false, theme: false });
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
    getRoute(from, to, controller.signal)
      .then((found) => setTrip({ placeId: place.id, route: found, from: source }))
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
      liveBest.current = Math.max(liveBest.current, metersAlong(route, loc.position));
      traveled = liveBest.current;
    } else {
      traveled = (elapsed / SIMULATION_MS) * route.meters;
    }
  }
  const progress = route
    ? Math.min(traveled / (route.meters || 1), 1)
    : Math.min(elapsed / SIMULATION_MS, 1);
  const car = !route
    ? null
    : driveMode === "live" && loc.position
      ? {
          pos: loc.position,
          bearing: loc.heading ?? pointAlong(route, traveled).bearing,
        }
      : pointAlong(route, traveled);
  const nearEnd =
    driveMode === "live" &&
    loc.position !== null &&
    haversine(loc.position, place) < 40;

  const tone = mapTone(theme, screen === "home" ? homeColors : null);

  const driving =
    screen === "navigation" &&
    safety === "closed" &&
    !themeSheet &&
    driveMode === "sim" &&
    route !== null;

  useEffect(() => {
    if (!driving) return;
    const timer = window.setInterval(() => {
      setElapsed((current) => Math.min(current + 250, SIMULATION_MS));
    }, 250);
    return () => window.clearInterval(timer);
  }, [driving]);

  useEffect(() => {
    if (screen !== "navigation") return;
    if (progress >= 0.4 && !shown.current.offline && prompt === null) {
      shown.current.offline = true;
      setPrompt("offline");
      return;
    }
    if (
      progress >= 0.5 &&
      shown.current.offline &&
      !shown.current.theme &&
      prompt === null
    ) {
      shown.current.theme = true;
      setPrompt("theme");
    }
    if (progress >= 0.995 || nearEnd) {
      setPrompt(null);
      setScreen("arrival");
    }
  }, [progress, nearEnd, prompt, screen]);

  const choosePlace = (nextPlace: Place) => {
    setPlace(nextPlace);
    setPreviewFrom(screen === "search" ? "search" : "home");
    setScreen("preview");
  };

  const startDrive = () => {
    setElapsed(0);
    liveBest.current = 0;
    shown.current = { offline: false, theme: false };
    setPrompt(null);
    setScreen("navigation");
  };

  const returnHome = () => {
    setElapsed(0);
    setPrompt(null);
    setSafety("closed");
    setScreen("home");
  };

  return (
    <div className="app-shell">
      <div
        className={`phone theme-${theme}`}
        style={screen === "home" ? homeStyle(homeColors) : undefined}
      >
        <StatusBar />
        {screen === "home" && (
          <HomeScreen
            onSearch={() => setScreen("search")}
            onPlace={choosePlace}
            onColors={() => setColorSheet(true)}
            loc={loc}
            tone={tone}
          />
        )}
        {screen === "search" && (
          <SearchScreen onBack={() => setScreen("home")} onPlace={choosePlace} loc={loc} />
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
            onDriveMode={(mode) => {
              liveBest.current = traveled;
              if (mode === "sim" && route) setElapsed((traveled / route.meters) * SIMULATION_MS);
              setDriveMode(mode);
            }}
            prompt={prompt}
            onPromptDone={() => setPrompt(null)}
            onTryTheme={() => setThemeSheet(true)}
            onEnd={returnHome}
          />
        )}
        {screen === "arrival" && (
          <ArrivalScreen place={place} route={route} tone={tone} onDone={returnHome} />
        )}

        <SafetyButton onClick={() => setSafety("mode")} />

        {themeSheet && (
          <ThemePicker
            theme={theme}
            onTheme={(nextTheme) => setTheme(nextTheme)}
            onClose={() => {
              setThemeSheet(false);
              setPrompt(null);
            }}
          />
        )}
        {colorSheet && (
          <HomeColorSheet
            colors={homeColors}
            onChange={setHomeColors}
            onClose={() => setColorSheet(false)}
          />
        )}
        {safety !== "closed" && (
          <SafetyOverlay
            state={safety}
            onCancel={() => setSafety("closed")}
            onTest={() => setSafety("sent")}
            onBack={() => setSafety("closed")}
          />
        )}
        <div className="home-indicator" />
      </div>
    </div>
  );
}
