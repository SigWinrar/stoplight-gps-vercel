import { useEffect, useState } from "react";
import { places, type Place } from "./data";

/**
 * Small preferences saved on this phone (localStorage). Storage can be blocked
 * (private browsing, some in-app browsers), so every read and write is guarded:
 * the app still works, it just forgets on reload.
 */
function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
}

/** useState that is remembered on this phone. */
export function useStored<T>(key: string, fallback: T, merge = false) {
  const [value, setValue] = useState<T>(() => {
    const saved = read<T>(key, fallback);
    return merge && saved && typeof saved === "object" ? { ...fallback, ...saved } : saved;
  });
  useEffect(() => write(key, value), [key, value]);
  return [value, setValue] as const;
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export type OfflineDownloads = "wifi" | "cellular" | "never";
/** Which version of My Colors to use. Auto follows the phone's light or dark appearance. */
export type ColorBrightness = "auto" | "light" | "dark";

export type Settings = {
  showSafety: boolean;
  crashDetection: boolean;
  offline: OfflineDownloads;
  showLogo: boolean;
  colorBrightness: ColorBrightness;
};

export const DEFAULT_SETTINGS: Settings = {
  showSafety: true,
  crashDetection: true,
  offline: "wifi",
  showLogo: true,
  colorBrightness: "auto",
};

export function useSettings() {
  return useStored<Settings>("stoplight-settings", DEFAULT_SETTINGS, true);
}

/** True when the phone is in light appearance (iPhone and Android can switch this automatically at sunset). */
export function usePrefersLight() {
  const query = "(prefers-color-scheme: light)";
  const [light, setLight] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return;
    const update = () => setLight(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return light;
}

// ---------------------------------------------------------------------------
// Quick places (Home, School, and places you save)
// ---------------------------------------------------------------------------

export type QuickPlace = { title: string; color: string; place: Place };

/** Quick place colors are the stoplight's own: green, yellow and red. */
export const QUICK_COLORS = [
  { name: "Green", value: "#0f9d58" },
  { name: "Yellow", value: "#f4b400" },
  { name: "Red", value: "#db4437" },
];

export const QUICK_TITLES = ["Home", "Work", "School", "Gym"];
export const MAX_QUICK_PLACES = 6;

const samplePlace = (place: Omit<Place, "distance" | "minutes" | "turns">): Place => ({
  ...place,
  distance: "",
  minutes: 0,
  turns: [],
});

/** Sample Home, Work and School so the quick buttons work right away. Hold one to change it. */
export const DEFAULT_QUICK: QuickPlace[] = [
  {
    title: "Home",
    color: "#0f9d58",
    place: samplePlace({
      id: "quick-home",
      name: "Home",
      address: "North Park, San Diego (sample)",
      category: "Home",
      lat: 32.7477,
      lng: -117.1296,
    }),
  },
  // The same Work place as the Flow 2 commute demo, so its road-work detour still shows.
  { title: "Work", color: "#f4b400", place: places.find((place) => place.id === "work")! },
  {
    title: "School",
    color: "#db4437",
    place: samplePlace({
      id: "quick-school",
      name: "University of San Diego",
      address: "5998 Alcalá Park, San Diego",
      category: "School",
      lat: 32.7719,
      lng: -117.1878,
    }),
  },
];

export function useQuickPlaces() {
  // v2: stoplight colors and Work (earlier saves used other colors).
  return useStored<QuickPlace[]>("stoplight-quick-places-v2", DEFAULT_QUICK);
}

/** Same place? Search results and saved copies can have different ids, so compare position too. */
export function samePlace(a: Place, b: Place) {
  return a.id === b.id || (Math.abs(a.lat - b.lat) < 0.0003 && Math.abs(a.lng - b.lng) < 0.0003);
}

// ---------------------------------------------------------------------------
// Frequent places (counted on arrival, to offer a quick button)
// ---------------------------------------------------------------------------

export const FREQUENT_AFTER = 3; // trips before offering a quick button

type Visits = { counts: Record<string, number>; dismissed: string[] };

const visitKey = (place: Place) => `${place.lat.toFixed(4)},${place.lng.toFixed(4)}`;

export function useVisits() {
  const [visits, setVisits] = useStored<Visits>("stoplight-visits", { counts: {}, dismissed: [] }, true);
  return {
    count: (place: Place) => visits.counts[visitKey(place)] ?? 0,
    dismissed: (place: Place) => visits.dismissed.includes(visitKey(place)),
    record: (place: Place) =>
      setVisits((v) => ({ ...v, counts: { ...v.counts, [visitKey(place)]: (v.counts[visitKey(place)] ?? 0) + 1 } })),
    dismiss: (place: Place) =>
      setVisits((v) => ({ ...v, dismissed: [...new Set([...v.dismissed, visitKey(place)])] })),
  };
}
