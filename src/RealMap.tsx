import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { FALLBACK_ORIGIN, type LatLng, type Route } from "./geo";

/**
 * A real street map (OpenStreetMap data, CARTO map style) that can show your
 * location, a route, a destination pin and the moving car arrow.
 *
 * mode:
 * - "explore": starts on your location; drag and pinch freely.
 * - "fit":     zooms to show the whole route.
 * - "follow":  keeps the car arrow centered while driving.
 */
export type MapTone = "night" | "day" | "amber" | "low-blue" | { hue: number };

type Props = {
  mode: "explore" | "fit" | "follow";
  tone?: MapTone;
  user?: LatLng | null;
  car?: { pos: LatLng; bearing: number } | null;
  route?: Route | null;
  destination?: LatLng | null;
  /** Space (px) covered by cards at the top and bottom, kept clear when fitting the route. */
  padTop?: number;
  padBottom?: number;
  label: string;
  /** Where the Recenter button sits. */
  recenterTop?: number;
};

/**
 * Optional: a free CARTO basemaps key (carto.com/basemaps/apikey) gives a
 * nicer dark map style. Leave it empty to use OpenStreetMap's own map tiles,
 * which need no key and are darkened here with a CSS filter at night.
 */
const CARTO_KEY = "cb1_5muy_1_474ded64c8efe82e5edb42da";

const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const CARTO_TILES = {
  dark: `https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=${CARTO_KEY}`,
  light: `https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${CARTO_KEY}`,
};

// Turns the light OpenStreetMap map into a dark one: invert, then turn the
// colors back around so water stays blue and parks stay green.
const DARKEN = "invert(1) hue-rotate(180deg) brightness(0.95) contrast(0.85) saturate(0.45)";

function toneFilter(tone: MapTone): string {
  const base = CARTO_KEY ? "" : DARKEN;
  if (tone === "day") return "none";
  if (tone === "amber") return `${base} sepia(1) saturate(2.2) hue-rotate(-12deg) brightness(0.8)`;
  if (tone === "low-blue") return `${base} sepia(0.55) saturate(0.9) brightness(0.9)`;
  if (typeof tone === "object") {
    return `${base} sepia(1) saturate(2.5) hue-rotate(${tone.hue - 40}deg) brightness(0.75)`;
  }
  return base || "none";
}

const ll = (p: LatLng): L.LatLngExpression => [p.lat, p.lng];

export function RealMap({
  mode,
  tone = "night",
  user = null,
  car = null,
  route = null,
  destination = null,
  padTop = 120,
  padBottom = 40,
  label,
  recenterTop = 140,
}: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  const layers = useRef<{
    user?: L.Marker;
    car?: L.Marker;
    dest?: L.Marker;
    glow?: L.Polyline;
    line?: L.Polyline;
  }>({});
  const centeredOnUser = useRef(false);
  const [paused, setPaused] = useState(false);

  // Create the map once.
  useEffect(() => {
    const m = L.map(holder.current!, {
      zoomControl: false,
      attributionControl: true,
      center: ll(user ?? FALLBACK_ORIGIN),
      zoom: 14,
    });
    m.attributionControl.setPrefix(false);
    m.on("dragstart", () => setPaused(true));
    map.current = m;

    // The map's box can change size after layout; keep tiles filling it.
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(holder.current!);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = null;
      layers.current = {};
      tiles.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Map style: dark at night, light in Day mode, tinted for the other themes.
  const light = tone === "day";
  useEffect(() => {
    const m = map.current!;
    tiles.current?.remove();
    tiles.current = CARTO_KEY
      ? L.tileLayer(light ? CARTO_TILES.light : CARTO_TILES.dark, {
          maxZoom: 19,
          attribution: `${OSM_ATTRIBUTION} © <a href="https://carto.com/attributions">CARTO</a>`,
        }).addTo(m)
      : L.tileLayer(OSM_TILES, { maxZoom: 19, attribution: OSM_ATTRIBUTION }).addTo(m);
  }, [light]);

  // Your location (blue dot). Hidden while driving: the car arrow shows it.
  useEffect(() => {
    const m = map.current!;
    const show = user && mode !== "follow";
    if (!show) {
      layers.current.user?.remove();
      layers.current.user = undefined;
      return;
    }
    if (!layers.current.user) {
      layers.current.user = L.marker(ll(user), {
        icon: L.divIcon({ className: "sl-user", html: "<i></i>", iconSize: [22, 22] }),
        interactive: false,
        keyboard: false,
      }).addTo(m);
    } else {
      layers.current.user.setLatLng(ll(user));
    }
    if (mode === "explore" && !centeredOnUser.current && !paused) {
      centeredOnUser.current = true;
      m.setView(ll(user), 15, { animate: true });
    }
  }, [user, mode, paused]);

  // Route line.
  useEffect(() => {
    const m = map.current!;
    layers.current.glow?.remove();
    layers.current.line?.remove();
    layers.current.glow = layers.current.line = undefined;
    if (!route) return;
    layers.current.glow = L.polyline(route.line, {
      className: "sl-route-glow",
      weight: 14,
      interactive: false,
    }).addTo(m);
    layers.current.line = L.polyline(route.line, {
      className: route.real ? "sl-route" : "sl-route sl-route--guess",
      weight: 6,
      interactive: false,
    }).addTo(m);
  }, [route]);

  // Destination pin.
  useEffect(() => {
    const m = map.current!;
    layers.current.dest?.remove();
    layers.current.dest = undefined;
    if (!destination) return;
    layers.current.dest = L.marker(ll(destination), {
      icon: L.divIcon({ className: "sl-dest", html: "<i></i>", iconSize: [26, 34], iconAnchor: [13, 32] }),
      interactive: false,
      keyboard: false,
    }).addTo(m);
  }, [destination?.lat, destination?.lng]);

  // Car arrow while driving.
  useEffect(() => {
    const m = map.current!;
    if (!car) {
      layers.current.car?.remove();
      layers.current.car = undefined;
      return;
    }
    if (!layers.current.car) {
      layers.current.car = L.marker(ll(car.pos), {
        icon: L.divIcon({ className: "sl-car", html: "<i><b></b></i>", iconSize: [34, 34] }),
        interactive: false,
        keyboard: false,
        zIndexOffset: 1000,
      }).addTo(m);
    } else {
      layers.current.car.setLatLng(ll(car.pos));
    }
    const arrow = layers.current.car.getElement()?.querySelector("b") as HTMLElement | null;
    if (arrow) arrow.style.transform = `rotate(${car.bearing}deg)`;
    if (mode === "follow" && !paused) {
      m.setView(ll(car.pos), Math.max(m.getZoom(), 16), { animate: true, duration: 0.25 });
    }
  }, [car?.pos.lat, car?.pos.lng, car?.bearing, mode, paused]);

  // Show the whole route.
  const fitRoute = () => {
    const m = map.current;
    if (!m || !layers.current.line) return;
    m.fitBounds(layers.current.line.getBounds(), {
      paddingTopLeft: [36, padTop],
      paddingBottomRight: [36, padBottom],
      maxZoom: 16,
    });
  };

  useEffect(() => {
    if (mode === "fit") fitRoute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, mode]);

  const recenter = () => {
    const m = map.current!;
    setPaused(false);
    if (mode === "fit") fitRoute();
    else if (mode === "follow" && car) m.setView(ll(car.pos), 16);
    else m.setView(ll(user ?? FALLBACK_ORIGIN), 15);
  };

  return (
    <>
      <div className="real-map" aria-label={label} role="region">
        <div
          ref={holder}
          className={`real-map-canvas ${light ? "is-light" : ""}`}
          style={{ ["--map-filter" as string]: toneFilter(tone) }}
        />
        <div className="map-fade" />
      </div>
      {paused && (
        <button className="recenter-button" style={{ top: recenterTop }} onClick={recenter}>
          Recenter
        </button>
      )}
    </>
  );
}
