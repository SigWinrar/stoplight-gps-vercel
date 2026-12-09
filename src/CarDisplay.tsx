import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  ContextPrompt,
  Icon,
  PrimaryButton,
  ResultRow,
  SafetyButton,
  SearchBar,
  SpeedLimitSign,
  TripBar,
  TurnBanner,
} from "./components";
import { places, type Place, type TurnStep } from "./data";
import { formatMiles, haversine, toMiles, FALLBACK_ORIGIN, type LatLng, type Route } from "./geo";
import { QuickPlaceRow } from "./QuickPlaces";
import { RealMap, type MapTone } from "./RealMap";
import type { QuickPlace } from "./prefs";

/** The car screen this layout is drawn for (a common 16:9 infotainment size), scaled to fit. */
const CAR_W = 1280;
const CAR_H = 720;

function useCarScale() {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(1, (window.innerWidth - 24) / CAR_W, (window.innerHeight - 24) / CAR_H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return scale;
}

function Clock({ now }: { now: () => Date }) {
  const [time, setTime] = useState(now());
  useEffect(() => {
    const timer = window.setInterval(() => setTime(now()), 1000);
    return () => window.clearInterval(timer);
  }, [now]);
  return <span className="car-clock">{time.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>;
}

export type CarPrompt = { title: string; message: string; actionLabel: string; tone: "green" | "yellow"; onAction: () => void; onDismiss: () => void };

type Props = {
  screen: "home" | "search" | "preview" | "navigation" | "arrival";
  place: Place;
  route: Route | null;
  detourNote: string | null;
  car: { pos: LatLng; bearing: number } | null;
  user: LatLng | null;
  step: TurnStep;
  progress: number;
  stats: { arrival: string; minutes: number; miles: number };
  speedLimit: number | null;
  closeTurn: boolean;
  hazard: LatLng | null;
  prompt: CarPrompt | null;
  quick: QuickPlace[];
  tone: MapTone;
  themeClass: string;
  style: CSSProperties | undefined;
  showLogo: boolean;
  showSafety: boolean;
  now: () => Date;
  overlays: ReactNode;
  onPlace: (place: Place) => void;
  onQuickEdit: (quick: QuickPlace) => void;
  onBack: () => void;
  onGo: () => void;
  onEnd: () => void;
  onDone: () => void;
  onSafety: () => void;
  onSettings: () => void;
  onPhoneView: () => void;
};

/**
 * StopLight on a car's infotainment screen. Same rules as the phone, sized for a car:
 * everything you touch sits in the panel on the driver's side (left, for US cars),
 * with large targets; the turn banner and trip bar are always complete; Safety keeps
 * one fixed spot at the top of that panel; the map stays minimal. Typing is only
 * offered while parked, never during a drive.
 */
export function CarDisplay(props: Props) {
  const scale = useCarScale();
  const { screen, place, route } = props;
  const [query, setQuery] = useState("");
  const origin = props.user ?? FALLBACK_ORIGIN;

  const mapMode = screen === "navigation" ? "follow" : screen === "home" || screen === "search" ? "explore" : "fit";
  const text = query.trim().toLowerCase();
  const found = text
    ? [...props.quick.map((q) => q.place), ...places].filter(
        (p, i, all) =>
          `${p.name} ${p.address} ${p.category}`.toLowerCase().includes(text) &&
          all.findIndex((other) => other.id === p.id) === i,
      )
    : ["balboa", "zoo", "seaport"].map((id) => places.find((p) => p.id === id)!);

  return (
    <div className="app-shell car-shell">
      <div
        className={`car-display ${props.themeClass}`}
        style={{ ...props.style, width: CAR_W, height: CAR_H, ["--car-scale" as string]: scale }}
        aria-label="StopLight car display"
      >
        <aside className="car-rail">
          <div className="car-rail-top">
            <div className="car-rail-brand">
              {props.showLogo && (
                <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>
              )}
              <Clock now={props.now} />
            </div>
            {props.showSafety && <SafetyButton onClick={props.onSafety} />}
          </div>

          <div className="car-rail-body">
            {(screen === "home" || screen === "search") && (
              <>
                <h2 className="car-heading">Where to?</h2>
                <QuickPlaceRow quick={props.quick} size="car" onGo={props.onPlace} onEdit={props.onQuickEdit} />
                <SearchBar value={query} onChange={setQuery} placeholder="Search (while parked)" />
                <div className="section-label car-label">{text ? "RESULTS" : "RECENT"}</div>
                <div className="car-results">
                  {found.slice(0, 4).map((p) => (
                    <ResultRow
                      key={p.id}
                      place={{ ...p, distance: formatMiles(haversine(origin, p)), minutes: 0 }}
                      onClick={() => props.onPlace(p)}
                    />
                  ))}
                  {!found.length && <div className="car-empty">No saved place matches. Search more on your phone.</div>}
                </div>
              </>
            )}

            {screen === "preview" && (
              <div className="car-preview">
                <button className="car-back" onClick={props.onBack}>‹ Back</button>
                <span className="section-label">ROUTE TO</span>
                <h2 className="car-heading">{place.name}</h2>
                <small className="car-sub">{place.address}</small>
                {props.detourNote && <div className="car-note"><span>!</span>{props.detourNote}</div>}
                <div className="car-stats">
                  <div><strong>{route ? Math.max(1, Math.round(route.seconds / 60)) : "–"}</strong><span>min</span></div>
                  <div><strong>{route ? toMiles(route.meters).toFixed(1) : "–"}</strong><span>mi</span></div>
                  <div><strong>{route ? props.stats.arrival : "–"}</strong><span>arrival</span></div>
                </div>
                <PrimaryButton onClick={route ? props.onGo : undefined} disabled={!route}>
                  {route ? "GO" : "Finding route…"}
                </PrimaryButton>
              </div>
            )}

            {screen === "navigation" && (
              <div className="car-nav">
                <TurnBanner step={props.step} />
                {props.prompt && (
                  <ContextPrompt
                    title={props.prompt.title}
                    message={props.prompt.message}
                    actionLabel={props.prompt.actionLabel}
                    tone={props.prompt.tone}
                    onAction={props.prompt.onAction}
                    onDismiss={props.prompt.onDismiss}
                  />
                )}
                <div className="car-nav-bottom">
                  <TripBar
                    arrival={props.stats.arrival}
                    minutes={props.stats.minutes}
                    distance={`${props.stats.miles.toFixed(1)} mi`}
                    progress={props.progress * 100}
                  />
                  <button className="car-end" onClick={props.onEnd}>End trip</button>
                </div>
              </div>
            )}

            {screen === "arrival" && (
              <div className="car-preview">
                <span className="section-label">DESTINATION REACHED</span>
                <h2 className="car-heading">You've arrived at {place.name}</h2>
                <div className="car-stats">
                  <div><strong>{route ? Math.max(1, Math.round(route.seconds / 60)) : place.minutes}</strong><span>min drive</span></div>
                  <div><strong>{route ? toMiles(route.meters).toFixed(1) : "–"}</strong><span>mi</span></div>
                </div>
                <PrimaryButton onClick={props.onDone}>Done</PrimaryButton>
              </div>
            )}
          </div>

          {screen !== "navigation" && (
            <div className="car-rail-bottom">
              <button className="car-tool" onClick={props.onSettings} aria-label="Settings">
                <Icon name="gear" size={24} />
                <span>Settings</span>
              </button>
              <button className="car-tool" onClick={props.onPhoneView} aria-label="Back to phone view">
                <Icon name="phone" size={24} />
                <span>Phone view</span>
              </button>
            </div>
          )}
        </aside>

        <section className="car-map">
          <RealMap
            key={mapMode}
            mode={mapMode}
            tone={props.tone}
            user={props.user}
            car={screen === "navigation" ? props.car : null}
            route={screen === "home" || screen === "search" ? null : route}
            destination={screen === "home" || screen === "search" ? null : place}
            hazard={props.hazard}
            padTop={60}
            padBottom={60}
            recenterTop={24}
            closeTurn={props.closeTurn}
            label={screen === "navigation" ? `Map showing route to ${place.name}` : "Map around your location"}
            onPlaceTap={screen === "navigation" ? undefined : (tapped) =>
              props.onPlace({
                id: tapped.id,
                name: tapped.name,
                address: tapped.kind.replace(/_/g, " "),
                category: tapped.kind,
                lat: tapped.lat,
                lng: tapped.lng,
                distance: "",
                minutes: 0,
                turns: [],
              })
            }
          />
          {screen === "navigation" && props.speedLimit && <SpeedLimitSign mph={props.speedLimit} />}
        </section>

        {props.overlays}
      </div>
    </div>
  );
}
