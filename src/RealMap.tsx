import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { FALLBACK_ORIGIN, type LatLng, type Route } from "./geo";

// MapLibre draws the map itself (vector map), so labels stay sharp, zooming
// is smooth, and while driving the map can tilt in 3D and turn with you.
maplibregl.setWorkerUrl(workerUrl);

/**
 * A real street map that can show your location, a route, a destination pin
 * and the moving car arrow.
 *
 * mode:
 * - "explore": starts on your location; drag and pinch freely.
 * - "fit":     zooms to show the whole route.
 * - "follow":  driving view: tilted 3D map that turns with the car.
 */
/** Map look. A custom hue can be light (bright My colors) or dark. */
export type MapTone = "night" | "day" | "amber" | "low-blue" | { hue: number; light?: boolean };

type Props = {
  mode: "explore" | "fit" | "follow";
  tone?: MapTone;
  user?: LatLng | null;
  car?: { pos: LatLng; bearing: number } | null;
  route?: Route | null;
  /** A second route drawn faded underneath (Flow 2: the usual route with road work). */
  otherRoute?: Route | null;
  /** A road work marker. */
  hazard?: LatLng | null;
  destination?: LatLng | null;
  /** Space (px) covered by cards at the top and bottom, kept clear when fitting the route. */
  padTop?: number;
  padBottom?: number;
  label: string;
  /** Where the Recenter button sits. */
  recenterTop?: number;
  /** While driving: a turn is coming up, so move the camera in closer. */
  closeTurn?: boolean;
  /** Tapping a place icon on the map (not while driving). */
  onPlaceTap?: (place: MapPlace) => void;
};

/** A place tapped on the map. */
export type MapPlace = { id: string; name: string; kind: string; lat: number; lng: number };

/**
 * Free CARTO basemaps key (carto.com/basemaps/apikey) for the Dark Matter
 * (night) and Voyager (day) styles. Leave it empty to use OpenFreeMap,
 * which needs no key at all.
 */
const CARTO_KEY = "cb1_5muy_1_474ded64c8efe82e5edb42da";

const STYLES = {
  carto: {
    night: `https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json?key=${CARTO_KEY}`,
    day: `https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json?key=${CARTO_KEY}`,
  },
  free: {
    night: "https://tiles.openfreemap.org/styles/dark",
    day: "https://tiles.openfreemap.org/styles/liberty",
  },
};
type Provider = keyof typeof STYLES;

// If CARTO refuses (bad key, or the key is limited to other websites), every
// map switches to OpenFreeMap for the rest of the visit.
let cartoRefused = false;

/** Extra tint for the Amber, Low-blue and custom-color themes. */
function toneFilter(tone: MapTone): string {
  if (tone === "amber") return "sepia(1) saturate(2.2) hue-rotate(-12deg) brightness(0.8)";
  if (tone === "low-blue") return "sepia(0.55) saturate(0.9) brightness(0.9)";
  if (typeof tone === "object") {
    return tone.light
      ? `sepia(0.45) saturate(1.6) hue-rotate(${tone.hue - 40}deg)`
      : `sepia(1) saturate(2.5) hue-rotate(${tone.hue - 40}deg) brightness(0.75)`;
  }
  return "none";
}

const lngLat = (p: LatLng): [number, number] => [p.lng, p.lat];

/** Turns smoothly from one compass direction to another (the short way round). */
function easeAngle(from: number, to: number, amount: number) {
  const diff = ((to - from + 540) % 360) - 180;
  return (from + diff * amount + 360) % 360;
}

function makeMarker(className: string, html: string) {
  const element = document.createElement("div");
  element.className = className;
  element.innerHTML = html;
  return element;
}

const ROUTE_SOURCE = "sl-route";
const ROUTE_LAYERS = ["sl-route-casing", "sl-route-line"];
const BUILDINGS_LAYER = "sl-3d-buildings";
const POI_LAYER = "sl-poi";
const OTHER_SOURCE = "sl-other-route";
const OTHER_LAYER = "sl-other-route-line";
const BUILDINGS_SOURCE = "sl-buildings";
const HILLS_SOURCE = "sl-hills";
const HILLS_LAYER = "sl-hillshade";

// Free building shapes with real heights (OpenStreetMap data via OpenFreeMap).
const BUILDINGS_TILES = "https://tiles.openfreemap.org/planet";
// Free elevation data (AWS Open Data "Terrain Tiles"), used to shade hills.
const ELEVATION_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

const SKY = {
  night: {
    "sky-color": "#0a0f1c",
    "horizon-color": "#1b2233",
    "fog-color": "#0e121b",
    "sky-horizon-blend": 0.6,
    "horizon-fog-blend": 0.4,
    "fog-ground-blend": 0.75,
  },
  day: {
    "sky-color": "#7fb8f0",
    "horizon-color": "#dcebf8",
    "fog-color": "#eef3f8",
    "sky-horizon-blend": 0.6,
    "horizon-fog-blend": 0.4,
    "fog-ground-blend": 0.75,
  },
};

/**
 * Apple Maps-style place icons: a colored circle with a white symbol, by kind of
 * place. Data: OpenStreetMap places (OpenFreeMap). They appear from street zoom.
 */
const POI_KINDS: { id: string; color: string; glyph: string; classes: string[] }[] = [
  { id: "food", color: "#f2802f", glyph: "🍴", classes: ["restaurant", "fast_food", "food_court"] },
  { id: "cafe", color: "#c87a3c", glyph: "☕", classes: ["cafe", "bakery", "ice_cream"] },
  { id: "bar", color: "#e0693a", glyph: "🍸", classes: ["bar", "pub", "beer", "biergarten"] },
  {
    id: "shop",
    color: "#e5a50a",
    glyph: "🛍",
    classes: ["shop", "grocery", "clothing_store", "department_store", "mall", "convenience", "supermarket", "alcohol_shop", "furniture", "hardware", "jewelry", "shoes"],
  },
  { id: "fuel", color: "#3478f6", glyph: "⛽", classes: ["fuel", "charging_station"] },
  { id: "parking", color: "#3478f6", glyph: "P", classes: ["parking", "bicycle_parking"] },
  { id: "park", color: "#34a853", glyph: "🌳", classes: ["park", "garden", "playground", "campsite", "dog_park"] },
  { id: "hotel", color: "#9b59d0", glyph: "🛏", classes: ["lodging", "hotel", "motel", "hostel"] },
  { id: "health", color: "#e5484d", glyph: "✚", classes: ["hospital", "doctors", "pharmacy", "dentist", "clinic"] },
  { id: "school", color: "#8d6e63", glyph: "🎓", classes: ["school", "college", "university", "library", "kindergarten"] },
  { id: "money", color: "#4f8f6c", glyph: "$", classes: ["bank", "atm"] },
  { id: "transit", color: "#3478f6", glyph: "🚌", classes: ["bus", "railway", "station", "ferry_terminal", "airport", "aerialway"] },
  { id: "fun", color: "#e0457b", glyph: "★", classes: ["museum", "theatre", "cinema", "attraction", "art_gallery", "zoo", "stadium", "music"] },
  { id: "sport", color: "#18a7b5", glyph: "●", classes: ["fitness_centre", "sports_centre", "swimming", "golf", "pitch"] },
];
const POI_OTHER = { id: "other", color: "#7a8494", glyph: "●" };

/** Draws one icon: colored circle, white edge, white symbol (64px, shown at 32px). */
function drawPoiIcon(color: string, glyph: string) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.beginPath();
  ctx.arc(32, 32, 27, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.stroke();
  // Draw the symbol, then paint it white so emoji become clean white shapes.
  const symbol = document.createElement("canvas");
  symbol.width = symbol.height = size;
  const sctx = symbol.getContext("2d")!;
  sctx.font = '700 28px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
  sctx.textAlign = "center";
  sctx.textBaseline = "middle";
  sctx.fillText(glyph, 32, 34);
  sctx.globalCompositeOperation = "source-in";
  sctx.fillStyle = "#ffffff";
  sctx.fillRect(0, 0, size, size);
  ctx.drawImage(symbol, 0, 0);
  return ctx.getImageData(0, 0, size, size);
}

function addPoiIcons(m: maplibregl.Map) {
  for (const kind of [...POI_KINDS, POI_OTHER]) {
    const id = `sl-poi-${kind.id}`;
    if (!m.hasImage(id)) m.addImage(id, drawPoiIcon(kind.color, kind.glyph), { pixelRatio: 2 });
  }
}

/** A style expression picking a value per kind of place. */
function byKind(pick: (kind: { id: string; color: string }) => string) {
  const expression: unknown[] = ["match", ["get", "class"]];
  for (const kind of POI_KINDS) expression.push(kind.classes, pick(kind));
  expression.push(pick(POI_OTHER));
  return expression as maplibregl.ExpressionSpecification;
}

// Driving camera: farther out and more tilted on straight roads, closer before turns.
const CRUISE = { zoom: 16.4, pitch: 62 };
const TURN = { zoom: 17.6, pitch: 50 };

export function RealMap({
  mode,
  tone = "night",
  user = null,
  car = null,
  route = null,
  otherRoute = null,
  hazard = null,
  destination = null,
  padTop = 120,
  padBottom = 40,
  label,
  recenterTop = 140,
  closeTurn = false,
  onPlaceTap,
}: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<{
    user?: maplibregl.Marker;
    car?: maplibregl.Marker;
    dest?: maplibregl.Marker;
    hazard?: maplibregl.Marker;
  }>({});
  const centeredOnUser = useRef(false);
  const heading = useRef<number | null>(null);
  const camera = useRef({ ...CRUISE });
  const lastCarUpdate = useRef(0);
  // True once the map style has loaded (MapLibre's own check also waits for our route data).
  const styleReady = useRef(false);
  const [paused, setPaused] = useState(false);
  const [bearing, setBearing] = useState(0);
  const [failed, setFailed] = useState(false);
  const [provider, setProvider] = useState<Provider>(
    CARTO_KEY && !cartoRefused ? "carto" : "free",
  );

  const light = tone === "day" || (typeof tone === "object" && tone.light === true);
  const styleUrl = STYLES[provider][light ? "day" : "night"];

  // Latest props, for code that runs later (after a style finishes loading).
  const latest = useRef({ route, otherRoute, light, mode, onPlaceTap });
  latest.current = { route, otherRoute, light, mode, onPlaceTap };

  /** Draws the route line under the street names, and adds 3D buildings. */
  const drawOverlays = () => {
    const m = map.current;
    if (!m || !styleReady.current) return;
    const { route: r, otherRoute: other, light: isLight } = latest.current;
    const color =
      getComputedStyle(holder.current!).getPropertyValue("--theme-route").trim() || "#22c875";
    const firstLabel = m.getStyle().layers.find((layer) => layer.type === "symbol")?.id;

    const layers = m.getStyle().layers;
    const firstLine = layers.find((layer) => layer.type === "line")?.id;

    // Hill shading, under the roads.
    if (!m.getSource(HILLS_SOURCE)) {
      try {
        m.addSource(HILLS_SOURCE, {
          type: "raster-dem",
          tiles: [ELEVATION_TILES],
          encoding: "terrarium",
          tileSize: 256,
          maxzoom: 14,
          attribution: "Elevation: AWS Terrain Tiles",
        });
        m.addLayer(
          {
            id: HILLS_LAYER,
            type: "hillshade",
            source: HILLS_SOURCE,
            paint: isLight
              ? {
                  "hillshade-shadow-color": "#8d97a3",
                  "hillshade-highlight-color": "#ffffff",
                  "hillshade-accent-color": "#b9c1ca",
                  "hillshade-exaggeration": 0.3,
                }
              : {
                  "hillshade-shadow-color": "#000000",
                  "hillshade-highlight-color": "#2c3444",
                  "hillshade-accent-color": "#11151e",
                  "hillshade-exaggeration": 0.45,
                },
          },
          firstLine,
        );
      } catch {
        // Shading is a nice extra; the map works without it.
      }
    }

    // 3D buildings with real heights, unless this map style already has its own.
    const has3d = layers.some((layer) => layer.type === "fill-extrusion");
    if (!has3d && !m.getLayer(BUILDINGS_LAYER)) {
      try {
        if (!m.getSource(BUILDINGS_SOURCE)) {
          m.addSource(BUILDINGS_SOURCE, { type: "vector", url: BUILDINGS_TILES });
        }
        m.addLayer(
          {
            id: BUILDINGS_LAYER,
            type: "fill-extrusion",
            source: BUILDINGS_SOURCE,
            "source-layer": "building",
            minzoom: 14,
            paint: {
              "fill-extrusion-color": isLight ? "#e2e0dc" : "#262b37",
              "fill-extrusion-height": [
                "interpolate",
                ["linear"],
                ["zoom"],
                14,
                0,
                15,
                ["coalesce", ["get", "render_height"], 6],
              ],
              "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
              "fill-extrusion-opacity": 0.85,
            },
          },
          firstLabel,
        );
      } catch {
        // No building data available: the map works without 3D buildings.
      }
    }

    // Sky and haze on the horizon, seen when the driving view tilts.
    try {
      m.setSky(isLight ? SKY.day : SKY.night);
    } catch {
      // Older browsers: no sky, still fine.
    }

    // The other route, faded and dashed, under the main one.
    const otherData: maplibregl.GeoJSONSourceSpecification["data"] = {
      type: "Feature",
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: other ? other.line.map(([lat, lng]) => [lng, lat]) : [],
      },
    };
    const otherSource = m.getSource(OTHER_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (otherSource) {
      otherSource.setData(otherData);
    } else {
      m.addSource(OTHER_SOURCE, { type: "geojson", data: otherData });
      m.addLayer(
        {
          id: OTHER_LAYER,
          type: "line",
          source: OTHER_SOURCE,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": isLight ? "#8a919c" : "#7b8494",
            "line-width": 6,
            "line-opacity": 0.75,
            "line-dasharray": ["literal", [1.2, 1.6]],
          },
        },
        firstLabel,
      );
    }

    // Route line.
    const data: maplibregl.GeoJSONSourceSpecification["data"] = {
      type: "Feature",
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: r ? r.line.map(([lat, lng]) => [lng, lat]) : [],
      },
    };
    const source = m.getSource(ROUTE_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(data);
    } else {
      m.addSource(ROUTE_SOURCE, { type: "geojson", data });
      m.addLayer(
        {
          id: "sl-route-casing",
          type: "line",
          source: ROUTE_SOURCE,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": color, "line-opacity": 0.3, "line-width": 16 },
        },
        firstLabel,
      );
      m.addLayer(
        {
          id: "sl-route-line",
          type: "line",
          source: ROUTE_SOURCE,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": color, "line-width": 7 },
        },
        firstLabel,
      );
    }
    // Place icons (restaurants, gas, parks...) that appear as you zoom in.
    const ownIcons = layers.some(
      (layer) =>
        layer.type === "symbol" &&
        "source-layer" in layer &&
        layer["source-layer"] === "poi" &&
        layer.layout?.["icon-image"],
    );
    if (!ownIcons && !m.getLayer(POI_LAYER)) {
      try {
        if (!m.getSource(BUILDINGS_SOURCE)) {
          m.addSource(BUILDINGS_SOURCE, { type: "vector", url: BUILDINGS_TILES });
        }
        addPoiIcons(m);
        // Hide the style's own text-only place names so they don't double up.
        for (const layer of layers) {
          if (layer.type === "symbol" && "source-layer" in layer && layer["source-layer"] === "poi") {
            m.setLayoutProperty(layer.id, "visibility", "none");
          }
        }
        // Use a font this map style already provides, so labels can draw.
        const fontOf = (layer: (typeof layers)[number]) =>
          (layer.layout as Record<string, unknown> | undefined)?.["text-font"];
        const fontLayer = layers.find(
          (layer) =>
            layer.type === "symbol" &&
            Array.isArray(fontOf(layer)) &&
            typeof (fontOf(layer) as unknown[])[0] === "string",
        );
        const font = fontLayer ? (fontOf(fontLayer) as string[]) : undefined;
        m.addLayer({
          id: POI_LAYER,
          type: "symbol",
          source: BUILDINGS_SOURCE,
          "source-layer": "poi",
          minzoom: 15,
          filter: ["has", "name"],
          layout: {
            "icon-image": byKind((kind) => `sl-poi-${kind.id}`),
            "icon-size": ["interpolate", ["linear"], ["zoom"], 15, 0.75, 18, 1],
            "symbol-sort-key": ["coalesce", ["get", "rank"], 99],
            ...(font
              ? {
                  "text-field": ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name"]],
                  "text-font": font,
                  "text-size": 11,
                  "text-anchor": "top" as const,
                  "text-offset": [0, 1.1] as [number, number],
                  "text-max-width": 8,
                  "text-optional": true,
                }
              : {}),
          },
          paint: {
            "text-color": byKind((kind) => kind.color),
            "text-halo-color": isLight ? "#ffffff" : "#0b0d12",
            "text-halo-width": 1.4,
          },
        });
      } catch {
        // No place data available: the map works without icons.
      }
    }

    for (const id of ROUTE_LAYERS) m.setPaintProperty(id, "line-color", color);
    m.setPaintProperty(
      "sl-route-line",
      "line-dasharray",
      r && !r.real ? ["literal", [1.5, 2]] : ["literal", [1, 0]],
    );
  };

  // Create the map once.
  useEffect(() => {
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({
        container: holder.current!,
        style: styleUrl,
        center: lngLat(user ?? FALLBACK_ORIGIN),
        zoom: 14,
        // Credits are listed in Settings > Credits instead of an (i) button on the map.
        attributionControl: false,
        // Turn the map: two fingers on a phone, right-click or Ctrl + drag on a computer.
        pitchWithRotate: false,
        dragRotate: true,
        touchPitch: false,
        maxPitch: 70,
        fadeDuration: 150,
      });
    } catch {
      setFailed(true); // e.g. the browser has no WebGL
      return;
    }
    m.on("rotate", () => setBearing(m.getBearing()));
    map.current = m;

    m.on("dragstart", () => setPaused(true));

    // Place icons are tappable (a little extra room around them for fingers).
    const placeAt = (point: maplibregl.Point) => {
      if (latest.current.mode === "follow" || !latest.current.onPlaceTap) return null;
      const box: [maplibregl.PointLike, maplibregl.PointLike] = [
        [point.x - 12, point.y - 12],
        [point.x + 12, point.y + 12],
      ];
      return (
        m
          .queryRenderedFeatures(box)
          .find((feature) => feature.sourceLayer === "poi" && feature.properties?.name) ?? null
      );
    };
    m.on("click", (event) => {
      const feature = placeAt(event.point);
      if (!feature || feature.geometry.type !== "Point") return;
      const [lng, lat] = feature.geometry.coordinates as [number, number];
      const props = feature.properties ?? {};
      latest.current.onPlaceTap?.({
        id: `map-${feature.id ?? `${lat.toFixed(5)},${lng.toFixed(5)}`}`,
        name: String(props["name:en"] ?? props.name_en ?? props.name),
        kind: String(props.subclass ?? props.class ?? "place"),
        lat,
        lng,
      });
    });
    m.on("mousemove", (event) => {
      m.getCanvas().style.cursor = placeAt(event.point) ? "pointer" : "";
    });
    m.on("style.load", () => {
      styleReady.current = true;
      drawOverlays();
    });

    // If CARTO refuses the key, switch every map to OpenFreeMap.
    let styleLoaded = false;
    m.on("style.load", () => {
      styleLoaded = true;
    });
    const giveUpOnCarto = () => {
      if (cartoRefused) return;
      cartoRefused = true;
      console.warn(
        "CARTO refused the map (check the key and its allowed websites). Using OpenFreeMap instead.",
      );
      setProvider("free");
    };
    m.on("error", (event) => {
      const err = event.error as (Error & { status?: number; url?: string }) | undefined;
      const fromCarto = (err?.url ?? "").includes("cartocdn") || !styleLoaded;
      if (
        CARTO_KEY &&
        fromCarto &&
        (err?.status === 401 || err?.status === 403 || (!styleLoaded && !err?.status))
      ) {
        giveUpOnCarto();
      }
    });
    const timer = window.setTimeout(() => {
      if (!styleLoaded && styleUrl.includes("cartocdn")) giveUpOnCarto();
    }, 8000);

    const resize = new ResizeObserver(() => m.resize());
    resize.observe(holder.current!);
    return () => {
      window.clearTimeout(timer);
      resize.disconnect();
      m.remove();
      map.current = null;
      markers.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // You can turn the map while looking around; while driving it turns with the car.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (mode === "follow") {
      m.dragRotate.disable();
      m.touchZoomRotate.disableRotation();
      m.keyboard.disableRotation();
    } else {
      m.dragRotate.enable();
      m.touchZoomRotate.enableRotation();
      m.keyboard.enableRotation();
    }
  }, [mode]);

  // Switch between the night and day map styles (or to the backup provider).
  const firstStyle = useRef(styleUrl);
  useEffect(() => {
    if (!map.current || styleUrl === firstStyle.current) return;
    firstStyle.current = styleUrl;
    styleReady.current = false;
    map.current.setStyle(styleUrl);
  }, [styleUrl]);

  // Route lines (and their color, which follows the theme).
  useEffect(() => {
    drawOverlays();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, otherRoute, tone]);

  // Road work marker.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.hazard?.remove();
    markers.current.hazard = undefined;
    if (!hazard) return;
    markers.current.hazard = new maplibregl.Marker({
      element: makeMarker("sl-hazard", "<i>!</i>"),
    })
      .setLngLat(lngLat(hazard))
      .addTo(m);
  }, [hazard?.lat, hazard?.lng]);

  // Your location (blue dot). Hidden while driving: the car arrow shows it.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const show = user && mode !== "follow";
    if (!show) {
      markers.current.user?.remove();
      markers.current.user = undefined;
      return;
    }
    if (!markers.current.user) {
      markers.current.user = new maplibregl.Marker({
        element: makeMarker("sl-user", "<i></i>"),
      })
        .setLngLat(lngLat(user))
        .addTo(m);
    } else {
      markers.current.user.setLngLat(lngLat(user));
    }
    if (mode === "explore" && !centeredOnUser.current && !paused) {
      centeredOnUser.current = true;
      m.easeTo({ center: lngLat(user), zoom: 15, duration: 800 });
    }
  }, [user?.lat, user?.lng, mode, paused]);

  // Destination pin.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.dest?.remove();
    markers.current.dest = undefined;
    if (!destination) return;
    markers.current.dest = new maplibregl.Marker({
      element: makeMarker("sl-dest", "<i></i>"),
      anchor: "bottom",
    })
      .setLngLat(lngLat(destination))
      .addTo(m);
  }, [destination?.lat, destination?.lng]);

  // Car arrow, and the driving camera: tilted, turning with the car.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!car) {
      markers.current.car?.remove();
      markers.current.car = undefined;
      heading.current = null;
      return;
    }
    // Smooth out sudden direction changes at corners of the route line.
    // How long since the last position: every frame (simulated) or ~1 s (real GPS).
    const now = performance.now();
    const gap = Math.min(now - lastCarUpdate.current, 1500);
    lastCarUpdate.current = now;
    // Turn smoothly (time-based, so it feels the same at any update rate).
    const turnAmount = 1 - Math.exp(-gap / 250);
    heading.current =
      heading.current === null ? car.bearing : easeAngle(heading.current, car.bearing, turnAmount);
    if (!markers.current.car) {
      markers.current.car = new maplibregl.Marker({
        element: makeMarker("sl-car", "<i><b></b></i>"),
        rotationAlignment: "map",
        pitchAlignment: "map",
      })
        .setLngLat(lngLat(car.pos))
        .addTo(m);
    } else {
      markers.current.car.setLngLat(lngLat(car.pos));
    }
    markers.current.car.setRotation(heading.current);

    if (mode === "follow" && !paused) {
      const height = holder.current?.clientHeight ?? 600;
      // Glide between the cruising and close-to-a-turn camera.
      const target = closeTurn ? TURN : CRUISE;
      const blend = 1 - Math.exp(-gap / 700);
      camera.current = {
        zoom: camera.current.zoom + (target.zoom - camera.current.zoom) * blend,
        pitch: camera.current.pitch + (target.pitch - camera.current.pitch) * blend,
      };
      const view = {
        center: lngLat(car.pos),
        bearing: heading.current,
        pitch: camera.current.pitch,
        zoom: camera.current.zoom,
        padding: { top: height * 0.4, bottom: 0, left: 0, right: 0 },
      };
      // Frequent updates (simulated drive): place the camera exactly every frame.
      // Occasional updates (real GPS): glide to the new spot.
      if (gap < 120) m.jumpTo(view);
      else m.easeTo({ ...view, duration: Math.min(gap, 1000), easing: (t) => t });
    }
  }, [car?.pos.lat, car?.pos.lng, car?.bearing, mode, paused, closeTurn]);

  // Show the whole route.
  const fitRoute = (animate: boolean) => {
    const m = map.current;
    if (!m || !route || route.line.length < 2) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const [lat, lng] of [...route.line, ...(otherRoute?.line ?? [])]) bounds.extend([lng, lat]);
    m.fitBounds(bounds, {
      padding: { top: padTop, bottom: padBottom, left: 36, right: 36 },
      maxZoom: 16,
      bearing: 0,
      pitch: 0,
      duration: animate ? 600 : 0,
    });
  };

  useEffect(() => {
    if (mode === "fit") fitRoute(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, otherRoute, mode]);

  const recenter = () => {
    const m = map.current;
    if (!m) return;
    setPaused(false);
    if (mode === "fit") fitRoute(true);
    else if (mode === "explore") {
      m.easeTo({ center: lngLat(user ?? FALLBACK_ORIGIN), zoom: 15, bearing: 0, pitch: 0 });
    }
    // "follow" picks up again on the next car update.
  };

  return (
    <>
      <div className="real-map" aria-label={label} role="region">
        <div
          ref={holder}
          className={`real-map-canvas ${light ? "is-light" : ""}`}
          style={{ ["--map-filter" as string]: toneFilter(tone) }}
        />
        {failed && (
          <div className="real-map-failed">This browser can't show the map (WebGL is off).</div>
        )}
        <div className="map-fade" />
      </div>
      {paused && (
        <button className="recenter-button" style={{ top: recenterTop }} onClick={recenter}>
          Recenter
        </button>
      )}
      {mode !== "follow" && Math.abs(bearing) > 1 && (
        <button
          className="compass-button"
          style={{ top: recenterTop }}
          aria-label="Turn the map back to north"
          onClick={() => map.current?.easeTo({ bearing: 0, duration: 400 })}
        >
          <svg viewBox="0 0 32 32" aria-hidden="true" style={{ transform: `rotate(${-bearing}deg)` }}>
            <text x="16" y="7.5" textAnchor="middle" className="compass-letter">N</text>
            <path className="compass-north" d="M16 9 19 17h-6Z" />
            <path className="compass-south" d="M16 25 13 17h6Z" />
          </svg>
        </button>
      )}
    </>
  );
}
