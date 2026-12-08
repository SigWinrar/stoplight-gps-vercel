import { useCallback, useEffect, useRef, useState } from "react";

// Real-world map helpers: your location, address search, and driving routes.
// Uses free public services (no account or API key needed):
// - Address search: OpenStreetMap Nominatim
// - Driving routes: OSRM demo server
// They're fine for a class prototype, not for heavy real-world use.

export type LatLng = { lat: number; lng: number };

/** Used until (or unless) the phone shares its location. */
export const FALLBACK_ORIGIN: LatLng = { lat: 32.7157, lng: -117.1611 };
export const FALLBACK_LABEL = "downtown San Diego";

const METERS_PER_MILE = 1609.344;

export const toMiles = (meters: number) => meters / METERS_PER_MILE;

export function formatMiles(meters: number) {
  const miles = toMiles(meters);
  return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
}

/** Distance to the next turn, the way car navigation says it. */
export function formatStepDistance(meters: number) {
  const feet = meters * 3.28084;
  if (feet < 1000) return `${Math.max(50, Math.round(feet / 50) * 50)} ft`;
  return `${toMiles(meters).toFixed(1)} mi`;
}

/** Straight-line distance in meters. */
export function haversine(a: LatLng, b: LatLng) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ---------------------------------------------------------------------------
// Location

export type LocationStatus =
  | "off"
  | "asking"
  | "live"
  | "denied"
  | "unavailable"
  | "unsupported";

/**
 * The phone's live position. Only asks for permission when `request()` is
 * called, or straight away if the person already allowed it before.
 */
export function useLocation() {
  const [position, setPosition] = useState<LatLng | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [status, setStatus] = useState<LocationStatus>(
    "geolocation" in navigator ? "off" : "unsupported",
  );
  const watchId = useRef<number | null>(null);

  const request = useCallback(() => {
    if (!("geolocation" in navigator) || watchId.current !== null) return;
    setStatus("asking");
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        if (pos.coords.heading !== null && !Number.isNaN(pos.coords.heading)) {
          setHeading(pos.coords.heading);
        }
        setStatus("live");
      },
      (error) => {
        const stop = () => {
          if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
          watchId.current = null;
        };
        if (error.code === error.PERMISSION_DENIED) {
          setStatus("denied");
          stop();
        } else {
          // No GPS fix (indoors, timed out...). Keep the last known spot if there is one;
          // otherwise let the person try again.
          setStatus((current) => {
            if (current === "live") return current;
            stop();
            return "unavailable";
          });
        }
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
  }, []);

  // Start on its own only if permission was already given earlier.
  useEffect(() => {
    navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((result) => {
        if (result.state === "granted") request();
      })
      .catch(() => {});
    return () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    };
  }, [request]);

  return { position, heading, status, request };
}

// ---------------------------------------------------------------------------
// Address search (OpenStreetMap Nominatim)

export type SearchResult = {
  id: string;
  name: string;
  address: string;
  category: string;
  lat: number;
  lng: number;
};

type NominatimRow = {
  place_id: number;
  name?: string;
  display_name: string;
  type?: string;
  lat: string;
  lon: string;
};

/** One search request limited to a box `box` degrees around `near`. */
async function searchBox(
  query: string,
  near: LatLng,
  box: number,
  bounded: boolean,
  signal?: AbortSignal,
): Promise<NominatimRow[]> {
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: "20",
    viewbox: [near.lng - box, near.lat + box, near.lng + box, near.lat - box].join(","),
    bounded: bounded ? "1" : "0",
  });
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    signal,
    headers: { "Accept-Language": "en" },
  });
  if (!response.ok) throw new Error(`Search failed (${response.status})`);
  return response.json();
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

/**
 * Searches close to you first (about 15 miles around). Only if there are
 * hardly any matches nearby does it search everywhere, so a city or
 * landmark name still works. Closest results always come first.
 */
export async function searchPlaces(
  query: string,
  near: LatLng,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  let rows = await searchBox(query, near, 0.22, true, signal);
  if (rows.length < 3) {
    // OpenStreetMap asks for at most one search per second.
    await wait(1100, signal);
    const wider = await searchBox(query, near, 1.5, false, signal);
    const seen = new Set(rows.map((row) => row.place_id));
    rows = [...rows, ...wider.filter((row) => !seen.has(row.place_id))];
  }

  return rows
    .map((row) => {
      const parts = row.display_name.split(", ");
      const name = row.name || parts[0];
      const rest = parts.filter((part) => part !== name);
      return {
        id: `osm-${row.place_id}`,
        name,
        address: rest.slice(0, 3).join(", "),
        category: (row.type ?? "place").replace(/_/g, " "),
        lat: Number(row.lat),
        lng: Number(row.lon),
      };
    })
    .sort((a, b) => haversine(near, a) - haversine(near, b))
    .slice(0, 8);
}

// ---------------------------------------------------------------------------
// Driving routes (OSRM)

/** One lane at a turn: which ways it goes, and whether it's a lane to be in. */
export type Lane = { dirs: string[]; use: boolean };

/** Which arrow to draw for a step. */
export type Maneuver =
  | "straight"
  | "slight-left"
  | "left"
  | "sharp-left"
  | "slight-right"
  | "right"
  | "sharp-right"
  | "uturn"
  | "exit-left"
  | "exit-right"
  | "merge"
  | "roundabout"
  | "arrive"
  | "reroute";

/** Arrow for a step, from the routing service's maneuver type and direction. */
export function maneuverFor(type: string, modifier = ""): Maneuver {
  if (type === "arrive") return "arrive";
  if (type === "roundabout" || type === "rotary" || type === "roundabout turn") return "roundabout";
  if (type === "off ramp") return modifier.includes("left") ? "exit-left" : "exit-right";
  if (type === "on ramp" || type === "merge") return "merge";
  if (modifier === "uturn") return "uturn";
  if (type === "fork") return modifier.includes("left") ? "slight-left" : "slight-right";
  const byModifier: Record<string, Maneuver> = {
    "sharp left": "sharp-left",
    left: "left",
    "slight left": "slight-left",
    straight: "straight",
    "slight right": "slight-right",
    right: "right",
    "sharp right": "sharp-right",
  };
  return byModifier[modifier] ?? "straight";
}

/** Arrow from written directions (for the built-in sample directions). */
export function maneuverFromText(instruction: string): Maneuver {
  const text = instruction.toLowerCase();
  if (text.includes("u-turn")) return "uturn";
  if (text.includes("destination")) return "arrive";
  if (text.includes("roundabout")) return "roundabout";
  if (text.includes("merge")) return "merge";
  if (text.includes("exit") || text.includes("ramp")) return text.includes("left") ? "exit-left" : "exit-right";
  const side = text.includes("left") ? "left" : text.includes("right") ? "right" : null;
  if (!side) return "straight";
  if (text.includes("sharp")) return `sharp-${side}`;
  if (text.includes("slight") || text.includes("keep")) return `slight-${side}`;
  return side;
}

export type RouteStep = {
  instruction: string;
  maneuver: Maneuver;
  street: string;
  /** Meters from the start of the route to where this maneuver happens. */
  at: number;
  /** Lanes at this maneuver, when OpenStreetMap has lane data for it. */
  lanes?: Lane[];
  /** Highway sign text, e.g. "Exit 28B" or "I-5 North". */
  sign?: string;
  /** Where the road or exit leads, from the highway signs. */
  toward?: string;
};

export type Route = {
  /** [lat, lng] points along the road. */
  line: [number, number][];
  /** Meters from the start to each point in `line`. */
  along: number[];
  meters: number;
  seconds: number;
  steps: RouteStep[];
  /** Speed limit (mph) for each piece of `line`, or null where unknown. */
  speeds?: (number | null)[];
  /** Other ways to get there (Flow 2's "usual route" vs. detour). */
  alternatives?: Route[];
  /** False when the routing service couldn't be reached and this is a guess. */
  real: boolean;
};

function cumulative(line: [number, number][]) {
  const along = [0];
  for (let i = 1; i < line.length; i += 1) {
    const [aLat, aLng] = line[i - 1];
    const [bLat, bLng] = line[i];
    along.push(along[i - 1] + haversine({ lat: aLat, lng: aLng }, { lat: bLat, lng: bLng }));
  }
  return along;
}

function describe(maneuver: { type: string; modifier?: string; exit?: number }, street: string) {
  const { type, modifier = "", exit } = maneuver;
  const way = modifier;
  switch (type) {
    case "depart":
      return "Start driving";
    case "arrive":
      return "Destination is ahead";
    case "merge":
      return "Merge onto";
    case "on ramp":
      return "Take the ramp";
    case "off ramp":
      // The exit number shows on the green sign next to this.
      return way.includes("left") ? "Take the exit on the left" : "Take the exit";
    case "fork":
      return way.includes("left") ? "Keep left" : "Keep right";
    case "roundabout":
    case "rotary":
      return exit ? `At the roundabout, take exit ${exit}` : "Enter the roundabout";
    case "end of road":
      return way ? `Turn ${way}` : "Turn";
    case "continue":
    case "new name":
      return way === "straight" || !way ? "Continue straight" : `Keep ${way.replace("slight ", "")}`;
    default:
      if (way === "uturn") return "Make a U-turn";
      if (way === "straight") return street ? "Continue straight" : "Continue";
      return way ? `Turn ${way}` : "Continue";
  }
}

type OsrmStep = {
  name?: string;
  ref?: string;
  exits?: string;
  destinations?: string;
  distance: number;
  maneuver: { type: string; modifier?: string; exit?: number };
  intersections?: { lanes?: { indications: string[]; valid: boolean }[] }[];
};

type MaxSpeed = { speed?: number; unit?: string; unknown?: boolean; none?: boolean };

/** Speed limit in mph, rounded to the nearest 5 like real signs. */
function toMph(limit: MaxSpeed): number | null {
  if (!limit || limit.unknown || limit.none || !limit.speed) return null;
  const mph = limit.unit === "mph" ? limit.speed : limit.speed / 1.609344;
  return Math.round(mph / 5) * 5;
}

/** "I 5 North: La Jolla, Del Mar" -> "La Jolla, Del Mar" */
function cleanToward(destinations?: string) {
  if (!destinations) return undefined;
  const afterColon = destinations.split(":").slice(1).join(":").trim();
  return (afterColon || destinations).split(",").slice(0, 2).join(",").trim() || undefined;
}

async function fetchRoute(
  from: LatLng,
  to: LatLng,
  withSpeeds: boolean,
  alternatives: boolean,
  signal?: AbortSignal,
  startBearing?: number,
  via: LatLng[] = [],
) {
  const points = [from, ...via, to];
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    points.map((p) => `${p.lng},${p.lat}`).join(";") +
    `?overview=full&geometries=geojson&steps=true` +
    (withSpeeds ? "&annotations=maxspeed" : "") +
    (alternatives && !via.length ? "&alternatives=true" : "") +
    // Through a via point: no U-turns there (a detour should keep moving forward).
    (via.length ? "&continue_straight=true" : "") +
    // Start off in the direction you're already heading (no instant U-turn).
    (startBearing !== undefined
      ? `&bearings=${Math.round((startBearing + 360) % 360)},60${";".repeat(points.length - 1)}`
      : "");
  return fetch(url, { signal });
}

/** The fastest route. With `alternatives`, also other ways to get there (if any). */
export async function getRoute(
  from: LatLng,
  to: LatLng,
  signal?: AbortSignal,
  options: { alternatives?: boolean; startBearing?: number; via?: LatLng[] } = {},
): Promise<Route> {
  const alternatives = Boolean(options.alternatives);
  // (The free OSRM server has no speed limits; those come from useSpeedLimit below.)
  let response = await fetchRoute(from, to, false, alternatives, signal, options.startBearing, options.via);
  // If no road leaves in that direction, ask again without it.
  if (!response.ok && options.startBearing !== undefined) {
    response = await fetchRoute(from, to, false, alternatives, signal, undefined, options.via);
  }
  if (!response.ok) throw new Error(`Routing failed (${response.status})`);
  const data = await response.json();
  if (!data.routes?.length) throw new Error("No route found");
  const [first, ...others] = data.routes.map(parseRoute);
  return others.length ? { ...first, alternatives: others } : first;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseRoute(best: any): Route {
  const line: [number, number][] = best.geometry.coordinates.map(
    ([lng, lat]: [number, number]) => [lat, lng],
  );
  const along = cumulative(line);

  const steps: RouteStep[] = [];
  let distanceSoFar = 0;
  // A route through a via point comes in several legs: join them, without the
  // "arrive" / "depart" at the via point in between.
  const legs = best.legs as { steps: OsrmStep[] }[];
  const allSteps = legs.flatMap((leg, legIndex) =>
    leg.steps.filter(
      (step) =>
        !(step.maneuver.type === "arrive" && legIndex < legs.length - 1) &&
        !(step.maneuver.type === "depart" && legIndex > 0),
    ),
  );
  for (const step of allSteps) {
    const exitNumber = step.exits?.split(";")[0];
    const ramp = step.maneuver.type === "off ramp" || step.maneuver.type === "on ramp";
    const toward = cleanToward(step.destinations);
    const name = step.name || step.ref || "";
    const lanes = step.intersections?.[0]?.lanes?.map((lane) => ({
      dirs: lane.indications,
      use: lane.valid,
    }));
    steps.push({
      instruction: describe(step.maneuver, name),
      maneuver: maneuverFor(step.maneuver.type, step.maneuver.modifier),
      street:
        (ramp && toward) ||
        name ||
        (step.maneuver.type === "arrive" ? "Destination" : "Unnamed road"),
      at: distanceSoFar,
      lanes: lanes && lanes.length > 1 ? lanes : undefined,
      sign: exitNumber
        ? `EXIT ${exitNumber}`
        : step.ref && /^(I|US|CA|SR)[- ]?\d/i.test(step.ref)
          ? step.ref.split(";")[0].replace(/^(I|US|CA|SR)[- ]?/i, (_m, road: string) => `${road.toUpperCase()}-`)
          : undefined,
      toward: ramp ? undefined : toward,
    });
    distanceSoFar += step.distance;
  }

  const rawSpeeds: MaxSpeed[] | undefined = best.legs[0].annotation?.maxspeed;
  const speeds =
    rawSpeeds && rawSpeeds.length === line.length - 1 ? rawSpeeds.map(toMph) : undefined;

  return { line, along, meters: best.distance, seconds: best.duration, steps, speeds, real: true };
}

/** Meters between a position and the closest point on the route line. */
export function distanceFromRoute(route: Route, pos: LatLng) {
  let best = Infinity;
  const cosLat = Math.cos((pos.lat * Math.PI) / 180);
  for (let i = 1; i < route.line.length; i += 1) {
    const [aLat, aLng] = route.line[i - 1];
    const [bLat, bLng] = route.line[i];
    const ax = aLng * cosLat, ay = aLat;
    const dx = bLng * cosLat - ax, dy = bLat - ay;
    const px = pos.lng * cosLat, py = pos.lat;
    const len2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(((px - ax) * dx + (py - ay) * dy) / len2, 1));
    const closest = { lat: ay + dy * t, lng: (ax + dx * t) / cosLat };
    best = Math.min(best, haversine(pos, closest));
  }
  return best;
}

/** The spot `meters` away from `from`, heading in compass direction `bearingDeg`. */
export function moveAlong(from: LatLng, bearingDeg: number, meters: number): LatLng {
  const R = 6371000;
  const rad = Math.PI / 180;
  const b = bearingDeg * rad;
  const d = meters / R;
  const lat1 = from.lat * rad;
  const lng1 = from.lng * rad;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lng2 =
    lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: lat2 / rad, lng: lng2 / rad };
}

/** The posted speed limit at `meters` along the route, if known. */
export function speedLimitAt(route: Route, meters: number): number | null {
  if (!route.speeds) return null;
  const total = route.along[route.along.length - 1] || 0;
  const d = meters * (total / (route.meters || total || 1));
  let i = 0;
  while (i < route.along.length - 2 && route.along[i + 1] < d) i += 1;
  return route.speeds[i] ?? null;
}

/** A straight line, used only when the routing service can't be reached. */
export function straightRoute(from: LatLng, to: LatLng): Route {
  const line: [number, number][] = [
    [from.lat, from.lng],
    [to.lat, to.lng],
  ];
  const meters = haversine(from, to) * 1.3;
  return {
    line,
    along: [0, meters],
    meters,
    seconds: (meters / 11) * 1, // about 25 mph
    steps: [
      { instruction: "Start driving", maneuver: "straight", street: "Toward destination", at: 0 },
      { instruction: "Destination is ahead", maneuver: "arrive", street: "Destination", at: meters },
    ],
    real: false,
  };
}

// ---------------------------------------------------------------------------
// Positions along a route

/** The point `meters` into the route, plus the direction of travel there. */
export function pointAlong(route: Route, meters: number): { pos: LatLng; bearing: number } {
  const { line, along } = route;
  const total = along[along.length - 1] || 0;
  const d = Math.max(0, Math.min(meters * (total / (route.meters || total || 1)), total));
  let i = 1;
  while (i < along.length - 1 && along[i] < d) i += 1;
  const [aLat, aLng] = line[i - 1];
  const [bLat, bLng] = line[Math.min(i, line.length - 1)];
  const span = along[i] - along[i - 1] || 1;
  const t = Math.max(0, Math.min((d - along[i - 1]) / span, 1));
  return {
    pos: { lat: aLat + (bLat - aLat) * t, lng: aLng + (bLng - aLng) * t },
    bearing: bearing({ lat: aLat, lng: aLng }, { lat: bLat, lng: bLng }),
  };
}

/** How far along the route (in route meters) a real position is. */
export function metersAlong(route: Route, pos: LatLng) {
  const { line, along } = route;
  const cosLat = Math.cos((pos.lat * Math.PI) / 180);
  let best = { dist: Infinity, at: 0 };
  for (let i = 1; i < line.length; i += 1) {
    const ax = line[i - 1][1] * cosLat, ay = line[i - 1][0];
    const bx = line[i][1] * cosLat, by = line[i][0];
    const px = pos.lng * cosLat, py = pos.lat;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(((px - ax) * dx + (py - ay) * dy) / len2, 1));
    const qx = ax + dx * t, qy = ay + dy * t;
    const dist = Math.hypot(px - qx, py - qy);
    if (dist < best.dist) best = { dist, at: along[i - 1] + (along[i] - along[i - 1]) * t };
  }
  const total = along[along.length - 1] || 1;
  return (best.at / total) * route.meters;
}

export function bearing(a: LatLng, b: LatLng) {
  const rad = Math.PI / 180;
  const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
  const x =
    Math.cos(a.lat * rad) * Math.sin(b.lat * rad) -
    Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

// ---------------------------------------------------------------------------
// Speed limits (OpenStreetMap, through the free Overpass service)

/** Typical US limits by kind of road, used only in simulated drives when a road has no tag. */
const TYPICAL_MPH: Record<string, number> = {
  motorway: 65,
  motorway_link: 35,
  trunk: 55,
  trunk_link: 35,
  primary: 45,
  primary_link: 30,
  secondary: 40,
  secondary_link: 30,
  tertiary: 35,
  tertiary_link: 25,
  unclassified: 30,
  residential: 25,
  living_street: 15,
  service: 15,
};

/** "35 mph" -> 35, "50" (km/h) -> 30, anything odd -> null. */
function parseMaxspeed(tag?: string): number | null {
  if (!tag) return null;
  const match = /^(\d+(?:\.\d+)?)\s*(mph)?/i.exec(tag.trim());
  if (!match) return null;
  const value = Number(match[1]);
  const mph = match[2] ? value : value / 1.609344;
  return Math.round(mph / 5) * 5 || null;
}

/** A guess from the street name alone, for simulated drives when nothing better is known. */
function guessFromName(street: string): number {
  if (/(^|\b)(I|US|CA|SR)-?\d|Interstate|Freeway|Fwy|Highway|Hwy/i.test(street)) return 65;
  if (/Boulevard|Blvd|Parkway|Pkwy|Expressway/i.test(street)) return 45;
  if (/\b(Road|Rd|Avenue|Ave|Drive|Dr)\b/i.test(street)) return 35;
  return 25;
}

const ABBREVIATIONS: Record<string, string> = {
  st: "street",
  ave: "avenue",
  blvd: "boulevard",
  rd: "road",
  dr: "drive",
  ln: "lane",
  pkwy: "parkway",
  hwy: "highway",
  fwy: "freeway",
  ct: "court",
  pl: "place",
  n: "north",
  s: "south",
  e: "east",
  w: "west",
};
const normalizeName = (name = "") =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ABBREVIATIONS[word] ?? word)
    .join(" ");

type OverpassWay = { tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] };

const ROAD_TYPES =
  "motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|unclassified|residential|living_street|service";

const OVERPASS_SERVERS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

/** Speed limits along a whole route: one value per `every` meters. */
export type SpeedProfile = { every: number; posted: (number | null)[]; typical: (number | null)[] };

/** Meters from `p` to the nearest point of a road's shape. */
function distanceToWay(p: LatLng, way: OverpassWay) {
  const points = way.geometry ?? [];
  let best = Infinity;
  const cosLat = Math.cos((p.lat * Math.PI) / 180);
  for (let i = 1; i < points.length; i += 1) {
    const ax = points[i - 1].lon * cosLat, ay = points[i - 1].lat;
    const dx = points[i].lon * cosLat - ax, dy = points[i].lat - ay;
    const px = p.lng * cosLat, py = p.lat;
    const len2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(((px - ax) * dx + (py - ay) * dy) / len2, 1));
    best = Math.min(best, Math.hypot(px - (ax + dx * t), py - (ay + dy * t)) * 111_320);
  }
  return best;
}

/**
 * One lookup for the whole route (OpenStreetMap roads along it, through the free
 * Overpass service), then each stretch of the route gets the limit of the road it's on.
 */
export async function speedProfileForRoute(route: Route, signal: AbortSignal): Promise<SpeedProfile> {
  // The route's shape, thinned out to keep the request small.
  const stride = Math.max(1, Math.ceil(route.line.length / 120));
  const shape = route.line
    .filter((_, i) => i % stride === 0 || i === route.line.length - 1)
    .map(([lat, lng]) => `${lat.toFixed(5)},${lng.toFixed(5)}`)
    .join(",");
  const query = `[out:json][timeout:25];way(around:20,${shape})[highway~"^(${ROAD_TYPES})$"];out tags geom;`;

  let ways: OverpassWay[] | null = null;
  for (const server of OVERPASS_SERVERS) {
    try {
      const response = await fetch(server, {
        method: "POST",
        body: new URLSearchParams({ data: query }),
        signal,
      });
      if (response.ok) {
        ways = (await response.json()).elements ?? [];
        break;
      }
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  if (!ways) throw new Error("Speed limit lookup unavailable");

  const every = Math.max(40, route.meters / 400);
  const posted: (number | null)[] = [];
  const typical: (number | null)[] = [];
  for (let at = 0; at <= route.meters; at += every) {
    const { pos } = pointAlong(route, at);
    let i = 0;
    while (i + 1 < route.steps.length && route.steps[i + 1].at <= at) i += 1;
    const street = normalizeName(route.steps[i]?.street);
    const near = ways
      .map((way) => ({ way, d: distanceToWay(pos, way) }))
      .filter((item) => item.d < 30)
      .sort((a, b) => a.d - b.d);
    // Prefer the road with the name of the street we're on.
    const named = near.find(({ way }) => {
      const names = [way.tags?.name, way.tags?.ref].map(normalizeName).filter(Boolean);
      return street && names.some((name) => name.includes(street) || street.includes(name));
    });
    const road = (named ?? near[0])?.way;
    posted.push(parseMaxspeed(road?.tags?.maxspeed));
    typical.push(TYPICAL_MPH[road?.tags?.highway ?? ""] ?? null);
  }
  return { every, posted, typical };
}

/**
 * The speed limit at `traveled` meters along the route. Real posted limits always
 * come first. In simulated drives (`demo`), roads without a posted limit show the
 * usual limit for that kind of road, so the demo always has a sign.
 */
export function useSpeedLimit(route: Route | null, traveled: number, street: string, demo: boolean) {
  const [profile, setProfile] = useState<{ route: Route; data: SpeedProfile | null } | null>(null);

  useEffect(() => {
    if (!route?.real) return;
    const controller = new AbortController();
    speedProfileForRoute(route, controller.signal)
      .then((data) => setProfile({ route, data }))
      .catch(() => {
        if (!controller.signal.aborted) setProfile({ route, data: null });
      });
    return () => controller.abort();
  }, [route]);

  if (!route?.real) return null;
  const data = profile?.route === route ? profile.data : null;
  if (data) {
    const index = Math.min(Math.floor(traveled / data.every), data.posted.length - 1);
    const posted = data.posted[index];
    if (posted) return posted;
    if (demo) return data.typical[index] ?? guessFromName(street);
    return null;
  }
  return demo && street ? guessFromName(street) : null;
}
