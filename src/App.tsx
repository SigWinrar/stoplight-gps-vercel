import { useEffect, useMemo, useRef, useState } from "react";
import {
  BottomSheet,
  ContextPrompt,
  MinimalMap,
  PrimaryButton,
  ResultRow,
  SafetyButton,
  SearchBar,
  SuggestionChip,
  TripBar,
  TurnBanner,
} from "./components";
import { places, type Place } from "./data";

type Screen = "home" | "search" | "preview" | "navigation" | "arrival";
type Theme = "true-black" | "amber" | "low-blue";
type DiscoveryPrompt = "offline" | "theme" | null;
type SafetyState = "closed" | "mode" | "sent";

const SIMULATION_MS = 60_000;
const FUEL_LEVEL = 18;
const DEFAULT_RECENTS = ["balboa", "work", "gas"];
const THEMES: Theme[] = ["true-black", "amber", "low-blue"];

/** localStorage can be missing or blocked (private mode, embedded previews), so every access is guarded. */
const storage = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = window.localStorage.getItem(`stoplight:${key}`);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      window.localStorage.setItem(`stoplight:${key}`, JSON.stringify(value));
    } catch {
      /* storage unavailable: the app still works, it just won't remember */
    }
  },
};

function formatClock(date: Date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

type Route = { demo: boolean; forcedTime: string | null; safetyDemo: boolean };

/**
 * Demo routes work as plain hashes (#demo, #flow-1, #flow-2, #flow-3), which every host supports,
 * and as query strings or a /demo path (?demo, ?time=17:00, ?flow=3) on hosts like Vercel.
 */
function readRoute(): Route {
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash.slice(1);
  const onDemoPath = /\/demo\/?$/.test(window.location.pathname) || params.has("demo");
  return {
    demo: hash === "demo" || (!hash && onDemoPath),
    forcedTime: hash === "flow-2" ? "17:00" : hash ? null : params.get("time"),
    safetyDemo: hash === "flow-3" || (!hash && params.get("flow") === "3"),
  };
}

function LiveClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <span>
      {formatClock(now)}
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

function HomeScreen({
  forcedTime,
  onSearch,
  onPlace,
}: {
  forcedTime: string | null;
  onSearch: () => void;
  onPlace: (place: Place) => void;
}) {
  const hour = forcedTime
    ? Number(forcedTime.split(":")[0])
    : new Date().getHours();
  const isFiveOverride = forcedTime === "17:00";
  const chips: { label: string; placeId: string; tone: "green" | "yellow" | "red" }[] = [];

  if ((hour >= 6 && hour < 11) || isFiveOverride) {
    chips.push({
      label: isFiveOverride ? "It's 5:00 - Work" : "Morning drive · Work",
      placeId: "work",
      tone: "green",
    });
  }
  if (hour >= 15 && hour < 19 && !isFiveOverride) {
    chips.push({ label: "Gym soon?", placeId: "gym", tone: "yellow" });
  }
  if (FUEL_LEVEL < 25) {
    chips.push({ label: "Low on gas?", placeId: "gas", tone: "red" });
  }
  if (!chips.some((chip) => chip.placeId === "work") && chips.length < 2) {
    chips.unshift({ label: "Work", placeId: "work", tone: "green" });
  }

  return (
    <main className="home-screen">
      <div className="home-map"><MinimalMap /></div>
      <div className="home-brand">
        <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>
        <div>
          <div className="brand-name">StopLight</div>
          <div className="brand-tagline">Get going. Keep going.</div>
        </div>
      </div>
      <section className="home-actions" aria-label="Choose a destination">
        <div className="section-label">READY WHEN YOU ARE</div>
        <div className="suggestion-list">
          {chips.map((chip) => (
            <SuggestionChip
              key={chip.placeId}
              label={chip.label}
              tone={chip.tone}
              onClick={() => onPlace(places.find((place) => place.id === chip.placeId)!)}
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
    </main>
  );
}

function SearchScreen({
  recentIds,
  onBack,
  onPlace,
}: {
  recentIds: string[];
  onBack: () => void;
  onPlace: (place: Place) => void;
}) {
  const [query, setQuery] = useState("");
  const shownPlaces = query.trim()
    ? places.filter((place) =>
        `${place.name} ${place.address} ${place.category}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      )
    : recentIds
        .map((id) => places.find((place) => place.id === id))
        .filter((place): place is Place => Boolean(place));

  return (
    <main className="search-screen">
      <div className="page-heading">
        <BackButton label="Back to Home" onClick={onBack} />
        <div>
          <span className="section-label">FIND A PLACE</span>
          <strong>Search</strong>
        </div>
      </div>
      <SearchBar
        value={query}
        onChange={setQuery}
        onSubmit={() => shownPlaces[0] && onPlace(shownPlaces[0])}
        autoFocus
      />
      <div className="results-heading">
        {query.trim()
          ? `${shownPlaces.length} ${shownPlaces.length === 1 ? "RESULT" : "RESULTS"}`
          : "RECENT PLACES"}
      </div>
      <div className="results-list">
        {shownPlaces.map((place) => (
          <ResultRow key={place.id} place={place} onClick={() => onPlace(place)} />
        ))}
        {!shownPlaces.length && (
          <div className="empty-results">
            <strong>No places found</strong>
            <span>Try another name or San Diego address.</span>
          </div>
        )}
      </div>
    </main>
  );
}

function RoutePreview({
  place,
  backLabel,
  onBack,
  onGo,
}: {
  place: Place;
  backLabel: string;
  onBack: () => void;
  onGo: () => void;
}) {
  const arrival = formatClock(new Date(Date.now() + place.minutes * 60_000));
  return (
    <main className="preview-screen">
      <div className="preview-map"><MinimalMap route destination={place.name} /></div>
      <div className="preview-heading">
        <BackButton label={backLabel} onClick={onBack} />
        <div>
          <span className="section-label">ROUTE TO</span>
          <strong>{place.name}</strong>
        </div>
      </div>
      <section className="route-card">
        <div className="route-quality">
          <span>BEST</span>
          Fastest route · No tolls
        </div>
        <div className="route-stats">
          <div><strong>{arrival}</strong><span>arrival</span></div>
          <div><strong>{place.minutes}</strong><span>min</span></div>
          <div><strong>{place.distance.replace(" mi", "")}</strong><span>mi</span></div>
        </div>
        <PrimaryButton onClick={onGo}>GO</PrimaryButton>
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
  backLabel,
  onCancel,
  onTest,
  onBack,
}: {
  state: SafetyState;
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

function NavigationScreen({
  place,
  elapsed,
  prompt,
  onPromptDone,
  onTryTheme,
}: {
  place: Place;
  elapsed: number;
  prompt: DiscoveryPrompt;
  onPromptDone: () => void;
  onTryTheme: () => void;
}) {
  const progress = Math.min(elapsed / SIMULATION_MS, 1);
  const turnIndex = Math.min(
    Math.floor(progress * place.turns.length),
    place.turns.length - 1,
  );
  const miles = Number(place.distance.replace(" mi", ""));
  const remainingMiles = Math.max(0, miles * (1 - progress));
  const remainingMinutes = Math.max(0, Math.ceil(place.minutes * (1 - progress)));
  const arrival = useMemo(() => {
    return formatClock(new Date(Date.now() + place.minutes * 60_000));
  }, [place]);

  return (
    <main className="navigation-screen">
      <div className="navigation-map"><MinimalMap route destination={place.name} /></div>
      <TurnBanner step={place.turns[turnIndex]} />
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
      <TripBar
        arrival={arrival}
        minutes={remainingMinutes}
        distance={`${remainingMiles.toFixed(1)} mi`}
        progress={progress * 100}
      />
    </main>
  );
}

function ArrivalScreen({ place, onDone }: { place: Place; onDone: () => void }) {
  return (
    <main className="arrival-screen">
      <div className="arrival-map"><MinimalMap route destination={place.name} /></div>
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
          <div><strong>{place.minutes} min</strong><span>Drive time</span></div>
          <div><strong>{place.distance}</strong><span>Distance</span></div>
        </div>
        <PrimaryButton onClick={onDone}>Done</PrimaryButton>
      </section>
    </main>
  );
}

function DemoMenu() {
  const go = (flow: string) => {
    window.location.hash = flow;
  };
  return (
    <div className="app-shell">
      <main className="demo-menu">
        <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>
        <span className="section-label">STOPLIGHT GPS PROTOTYPE</span>
        <div className="demo-title">Choose a demo flow</div>
        <div className="demo-actions">
          <button onClick={() => go("flow-1")}>Flow 1 - Long drive</button>
          <button onClick={() => go("flow-2")}>Flow 2 - Routine</button>
          <button onClick={() => go("flow-3")}>Flow 3 - Safety</button>
        </div>
      </main>
    </div>
  );
}

/** Scales the desktop phone frame to fit short laptop and projector screens. */
function usePhoneScale() {
  useEffect(() => {
    const fit = () => {
      const scale =
        window.innerWidth < 480
          ? 1
          : Math.min(1, (window.innerHeight - 32) / 852, (window.innerWidth - 32) / 393);
      document.documentElement.style.setProperty("--phone-scale", String(scale));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
}

export default function App() {
  usePhoneScale();
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  if (route.demo) return <DemoMenu />;
  // A new demo route starts the app fresh, as if the page had just opened.
  return <StopLightApp key={window.location.hash || "start"} route={route} />;
}

function StopLightApp({ route }: { route: Route }) {
  const { safetyDemo, forcedTime } = route;
  const [screen, setScreen] = useState<Screen>(safetyDemo ? "navigation" : "home");
  const [place, setPlace] = useState<Place>(
    places.find((item) => item.id === (safetyDemo ? "work" : "balboa"))!,
  );
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = storage.get<string>("theme", "true-black");
    return THEMES.includes(saved as Theme) ? (saved as Theme) : "true-black";
  });
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    storage.get<string[]>("recents", DEFAULT_RECENTS),
  );
  const [previewFrom, setPreviewFrom] = useState<"home" | "search">("home");
  const [elapsed, setElapsed] = useState(safetyDemo ? 18_000 : 0);
  const [prompt, setPrompt] = useState<DiscoveryPrompt>(null);
  const [themeSheet, setThemeSheet] = useState(false);
  const [safety, setSafety] = useState<SafetyState>("closed");
  const shown = useRef({ offline: false, theme: false });

  const driving =
    screen === "navigation" && safety === "closed" && !themeSheet;

  useEffect(() => storage.set("theme", theme), [theme]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setSafety("closed");
      setThemeSheet(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!driving) return;
    const timer = window.setInterval(() => {
      setElapsed((current) => Math.min(current + 250, SIMULATION_MS));
    }, 250);
    return () => window.clearInterval(timer);
  }, [driving]);

  useEffect(() => {
    if (screen !== "navigation") return;
    const progress = elapsed / SIMULATION_MS;
    if (progress >= 0.4 && !shown.current.offline && prompt === null) {
      shown.current.offline = true;
      setPrompt("offline");
      return;
    }
    if (
      progress >= 0.5 &&
      shown.current.offline &&
      !shown.current.theme &&
      theme === "true-black" &&
      prompt === null
    ) {
      shown.current.theme = true;
      setPrompt("theme");
    }
    if (elapsed >= SIMULATION_MS) {
      setPrompt(null);
      setScreen("arrival");
    }
  }, [elapsed, prompt, screen, theme]);

  const choosePlace = (nextPlace: Place, from: "home" | "search") => {
    setPlace(nextPlace);
    setPreviewFrom(from);
    if (from === "search") {
      const next = [nextPlace.id, ...recentIds.filter((id) => id !== nextPlace.id)].slice(0, 3);
      setRecentIds(next);
      storage.set("recents", next);
    }
    setScreen("preview");
  };

  // Discovery prompts are shown at most once per visit, so they never nag.
  const startDrive = () => {
    setElapsed(0);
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
      <div className={`phone theme-${theme}`}>
        <StatusBar />
        {screen === "home" && (
          <HomeScreen
            forcedTime={forcedTime}
            onSearch={() => setScreen("search")}
            onPlace={(nextPlace) => choosePlace(nextPlace, "home")}
          />
        )}
        {screen === "search" && (
          <SearchScreen
            recentIds={recentIds}
            onBack={() => setScreen("home")}
            onPlace={(nextPlace) => choosePlace(nextPlace, "search")}
          />
        )}
        {screen === "preview" && (
          <RoutePreview
            place={place}
            backLabel={previewFrom === "search" ? "Back to Search" : "Back to Home"}
            onBack={() => setScreen(previewFrom)}
            onGo={startDrive}
          />
        )}
        {screen === "navigation" && (
          <NavigationScreen
            place={place}
            elapsed={elapsed}
            prompt={prompt}
            onPromptDone={() => setPrompt(null)}
            onTryTheme={() => setThemeSheet(true)}
          />
        )}
        {screen === "arrival" && <ArrivalScreen place={place} onDone={returnHome} />}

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
        {safety !== "closed" && (
          <SafetyOverlay
            state={safety}
            backLabel={screen === "navigation" ? "Back to navigation" : "Done"}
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
