import { useRef, type FormEvent, type PointerEvent, type ReactNode } from "react";
import type { Place, TurnStep } from "./data";
import { maneuverFromText } from "./geo";

export type IconName = "search" | "close" | "pin" | "turn" | "gear" | "home" | "school" | "star" | "car" | "phone" | "work";

export function Icon({
  name,
  size = 24,
  mirrored = false,
}: {
  name: IconName;
  size?: number;
  mirrored?: boolean;
}) {
  const paths = {
    search: (
      <>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4 4" />
      </>
    ),
    close: (
      <>
        <path d="m7 7 10 10" />
        <path d="M17 7 7 17" />
      </>
    ),
    pin: (
      <>
        <path d="M12 21s6-5.4 6-11a6 6 0 1 0-12 0c0 5.6 6 11 6 11Z" />
        <circle cx="12" cy="10" r="2" />
      </>
    ),
    turn: (
      <>
        <path d="M5 17h7a5 5 0 0 0 5-5V5" />
        <path d="m13 9 4-4 4 4" />
      </>
    ),
    gear: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
      </>
    ),
    home: (
      <>
        <path d="m4 11 8-7 8 7" />
        <path d="M6 10v10h12V10" />
        <path d="M10 20v-5h4v5" />
      </>
    ),
    school: (
      <>
        <path d="m3 9 9-5 9 5-9 5Z" />
        <path d="M7 11.5V16c1.5 1.5 3 2 5 2s3.5-.5 5-2v-4.5" />
        <path d="M21 9v5" />
      </>
    ),
    star: <path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6Z" />,
    work: (
      <>
        <rect x="3.5" y="7.5" width="17" height="12" rx="2" />
        <path d="M9 7.5V5.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5.5v2" />
        <path d="M3.5 12.5h17" />
      </>
    ),
    car: (
      <>
        <path d="M5 16V11l2-5h10l2 5v5" />
        <path d="M3 16h18v3H3Z" />
        <path d="M7 11h10" />
      </>
    ),
    phone: (
      <>
        <rect x="7" y="3" width="10" height="18" rx="2" />
        <path d="M11 18h2" />
      </>
    ),
  };

  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={mirrored ? { transform: "scaleX(-1)" } : undefined}
    >
      {paths[name]}
    </svg>
  );
}

export function SafetyButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      className="safety-button"
      onClick={onClick}
      aria-label="Open Safety Mode"
    >
      <span className="safety-mark">!</span>
      <span>Safety</span>
    </button>
  );
}

export function PrimaryButton({
  children,
  onClick,
  type = "button",
  disabled = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
}) {
  return (
    <button className="primary-button" type={type} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  autoFocus = false,
  placeholder = "Where are you going?",
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit?.();
  };

  return (
    <form className="search-bar" onSubmit={submit}>
      <Icon name="search" />
      <input
        aria-label="Search destination"
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value && (
        <button
          className="search-clear"
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
        >
          <Icon name="close" size={20} />
        </button>
      )}
    </form>
  );
}

export function SuggestionChip({
  label,
  tone,
  onClick,
}: {
  label: string;
  tone: "green" | "yellow" | "red";
  onClick: () => void;
}) {
  return (
    <button
      className={`suggestion-chip suggestion-chip--${tone}`}
      onClick={onClick}
    >
      <span className="suggestion-dot" />
      {label}
    </button>
  );
}

const LANE_ANGLES: Record<string, number> = {
  straight: 0,
  none: 0,
  "slight right": 35,
  right: 80,
  "sharp right": 130,
  "slight left": -35,
  left: -80,
  "sharp left": -130,
};

/** One lane's arrow(s), like the lane pictures on highway signs. */
function LaneArrow({ dirs, use }: { dirs: string[]; use: boolean }) {
  const shown = dirs.length ? dirs : ["straight"];
  return (
    <svg className={`lane-arrow ${use ? "is-used" : ""}`} viewBox="0 0 24 28" aria-hidden="true">
      {shown.map((dir) => {
        if (dir === "uturn") {
          return (
            <g key={dir}>
              <path d="M15 26V11a4 4 0 0 0-8 0v6" />
              <path d="m4 14 3 4 3-4" />
            </g>
          );
        }
        const angle = LANE_ANGLES[dir] ?? 0;
        const rad = (angle * Math.PI) / 180;
        const ex = 12 + 10 * Math.sin(rad);
        const ey = 13 - 10 * Math.cos(rad);
        return (
          <g key={dir}>
            <path d={`M12 26V15Q12 13 ${ex.toFixed(1)} ${ey.toFixed(1)}`} />
            <path
              d="M-4 4 0 0 4 4"
              transform={`translate(${ex.toFixed(1)} ${ey.toFixed(1)}) rotate(${angle})`}
            />
          </g>
        );
      })}
    </svg>
  );
}

/** US-style speed limit sign. */
export function SpeedLimitSign({ mph }: { mph: number }) {
  return (
    <div className="speed-limit" aria-label={`Speed limit ${mph} miles per hour`}>
      <span>SPEED</span>
      <span>LIMIT</span>
      <strong>{mph}</strong>
    </div>
  );
}

/** Turn arrows drawn for each kind of move (left versions are mirrored right ones). */
const MANEUVER_PATHS: Record<string, { paths: string[]; faint?: string[] }> = {
  straight: { paths: ["M12 21V5", "M6.5 10.5 12 5l5.5 5.5"] },
  "slight-right": { paths: ["M8 21v-7.5L16.5 5", "M10.5 5h6v6"] },
  right: { paths: ["M7 21v-8a4 4 0 0 1 4-4h9", "M15 4l5 5-5 5"] },
  "sharp-right": { paths: ["M7 3v8l9 9", "M10 20h6v-6"] },
  uturn: { paths: ["M16 21V9.5a4 4 0 0 0-8 0V16", "M4.5 12.5 8 16l3.5-3.5"] },
  "exit-right": { paths: ["M9 21v-6.5L16.5 7", "M11 7h5.5v5.5"], faint: ["M9 14.5V4"] },
  merge: { paths: ["M7 21l5-7V4", "M6.5 9.5 12 4l5.5 5.5"], faint: ["M17 21l-5-7"] },
  roundabout: { paths: ["M12 21v-4", "M12 17a5 5 0 1 1 5-5h4", "M18.5 9.5 21 12l-2.5 2.5"] },
  reroute: { paths: ["M19 12a7 7 0 1 1-2.1-5", "M18.5 3.5v4h-4"] },
};

function ManeuverIcon({ maneuver }: { maneuver: string }) {
  if (maneuver === "arrive") return <Icon name="pin" size={38} />;
  // Left-hand moves are the right-hand arrows flipped.
  const mirrored = maneuver === "left" || maneuver.endsWith("-left");
  const key = maneuver === "left" ? "right" : maneuver.replace("-left", "-right");
  const shape = MANEUVER_PATHS[key] ?? MANEUVER_PATHS.straight;
  return (
    <svg
      className="icon maneuver-icon"
      width={40}
      height={40}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={mirrored ? { transform: "scaleX(-1)" } : undefined}
    >
      {shape.faint?.map((d) => <path key={d} d={d} className="maneuver-faint" />)}
      {shape.paths.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

export function TurnBanner({ step }: { step: TurnStep }) {
  return (
    <div className="turn-banner">
      {step.hazard && (
        <div className="turn-hazard">
          <span>!</span>
          {step.hazard}
        </div>
      )}
      <div className="turn-guidance">
        <div className="turn-icon">
          <ManeuverIcon maneuver={step.maneuver ?? maneuverFromText(step.instruction)} />
        </div>
        <div className="turn-copy">
          <span>
            {step.sign && <em className="road-sign">{step.sign}</em>}
            {step.distance}
          </span>
          <strong>{step.instruction}</strong>
          <small>
            {step.street}
            {step.toward && <> · toward {step.toward}</>}
          </small>
        </div>
      </div>
      {step.lanes && (
        <div className="turn-lanes" aria-label="Lane guidance">
          {step.lanes.map((lane, index) => (
            <LaneArrow key={index} dirs={lane.dirs} use={lane.use} />
          ))}
        </div>
      )}
    </div>
  );
}

export function TripBar({
  arrival,
  minutes,
  distance,
  progress,
}: {
  arrival: string;
  minutes: number;
  distance: string;
  progress: number;
}) {
  return (
    <div className="trip-bar">
      <div className="trip-stat">
        <strong>{arrival}</strong>
        <span>arrival</span>
      </div>
      <div className="trip-stat">
        <strong>{minutes}</strong>
        <span>min</span>
      </div>
      <div className="trip-stat">
        <strong>{distance.replace(" mi", "")}</strong>
        <span>mi</span>
      </div>
      <div className="trip-progress">
        <span style={{ width: `${Math.max(0, Math.min(progress, 100))}%` }} />
      </div>
    </div>
  );
}

/**
 * Press and hold (about half a second) for a second action, like saving a place.
 * Right-click works too on a computer. A hold doesn't also count as a tap.
 */
export function useLongPress(onLongPress: (() => void) | undefined, onClick: () => void) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };
  if (!onLongPress) return { onClick };
  return {
    onPointerDown: (event: PointerEvent) => {
      held.current = false;
      start.current = { x: event.clientX, y: event.clientY };
      timer.current = window.setTimeout(() => {
        held.current = true;
        timer.current = null;
        navigator.vibrate?.(15);
        onLongPress();
      }, 500);
    },
    onPointerMove: (event: PointerEvent) => {
      // Scrolling the list isn't a hold.
      if (start.current && Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (event: { preventDefault: () => void }) => {
      event.preventDefault();
      cancel();
      held.current = true;
      onLongPress();
    },
    onClick: () => {
      if (held.current) {
        held.current = false;
        return;
      }
      onClick();
    },
  };
}

export function ResultRow({
  place,
  onClick,
  onLongPress,
}: {
  place: Place;
  onClick: () => void;
  /** Hold the row to do something else with the place (save it to quick places). */
  onLongPress?: () => void;
}) {
  const press = useLongPress(onLongPress, onClick);
  return (
    <button className="result-row" {...press}>
      <span className="result-icon">
        <Icon name="pin" size={21} />
      </span>
      <span className="result-copy">
        <strong>{place.name}</strong>
        <small>{place.address}</small>
      </span>
      <span className="result-meta">
        {place.minutes > 0 ? (
          <>
            <strong>{place.minutes} min</strong>
            <small>{place.distance}</small>
          </>
        ) : (
          <>
            <strong>{place.distance}</strong>
            <small>away</small>
          </>
        )}
      </span>
    </button>
  );
}

export function ContextPrompt({
  title,
  message,
  actionLabel,
  tone = "green",
  onAction,
  onDismiss,
}: {
  title: string;
  message: string;
  actionLabel: string;
  tone?: "green" | "yellow";
  onAction: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className={`context-prompt context-prompt--${tone}`}>
      <div className="context-symbol">{tone === "yellow" ? "Aa" : "✓"}</div>
      <div className="context-copy">
        <strong>{title}</strong>
        <span>{message}</span>
      </div>
      <button className="context-action" onClick={onAction}>
        {actionLabel}
      </button>
      <button
        className="context-dismiss"
        onClick={onDismiss}
        aria-label="Dismiss prompt"
      >
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}

export function BottomSheet({
  title,
  children,
  onDismiss,
}: {
  title: string;
  children: ReactNode;
  onDismiss: () => void;
}) {
  return (
    <div className="sheet-backdrop" onClick={onDismiss}>
      <section
        className="bottom-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-handle" />
        <div className="sheet-header">
          <strong>{title}</strong>
          <button onClick={onDismiss} aria-label="Close sheet">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function MinimalMap({
  route = false,
  destination = "Downtown",
}: {
  route?: boolean;
  destination?: string;
}) {
  return (
    <div
      className="minimal-map"
      aria-label={
        route ? `Map showing route to ${destination}` : "Map of central San Diego"
      }
    >
      <svg
        viewBox="0 0 393 500"
        preserveAspectRatio="xMidYMid slice"
        role="img"
      >
        <path
          className="map-road map-road--wide"
          d="M-30 100 C70 125 98 195 180 226 S312 244 430 350"
        />
        <path
          className="map-road"
          d="M35-20 C52 80 80 174 126 260 S212 390 230 530"
        />
        <path
          className="map-road"
          d="M185-20 C176 90 214 156 282 210 S351 323 420 380"
        />
        <path
          className="map-road"
          d="M-20 322 C88 290 140 300 222 340 S344 410 420 398"
        />
        <path
          className="map-road map-road--small"
          d="M-20 205 C50 188 95 169 154 119 S258 55 430 70"
        />
        <path
          className="map-road map-road--small"
          d="M88-20 C109 69 116 140 95 214 S48 354 72 520"
        />
        <path
          className="map-road map-road--small"
          d="M306-20 C286 95 300 141 340 188 S387 250 395 318"
        />
        {route && (
          <>
            <path
              className="map-route-glow"
              d="M76 450 C104 384 146 350 205 329 S292 298 277 220 C264 151 217 124 227 55"
            />
            <path
              className="map-route"
              d="M76 450 C104 384 146 350 205 329 S292 298 277 220 C264 151 217 124 227 55"
            />
            <text x="243" y="184" className="map-street">
              Park Blvd
            </text>
            <text x="127" y="355" className="map-street">
              6th Ave
            </text>
          </>
        )}
        <circle className="map-park" cx="120" cy="110" r="46" />
        <g className="map-position">
          <circle cx="77" cy="450" r="15" />
          <path d="M77 436 67 460l10-5 10 5Z" />
        </g>
      </svg>
      <div className="map-fade" />
    </div>
  );
}

/** An on/off switch row for Settings. */
export function Toggle({
  label,
  detail,
  checked,
  onChange,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      className="setting-row"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span className="setting-copy">
        <strong>{label}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <span className={`toggle ${checked ? "is-on" : ""}`} aria-hidden="true">
        <i />
      </span>
    </button>
  );
}

/** A one-of-several choice (segmented control) for Settings. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          role="radio"
          aria-checked={value === option.id}
          className={value === option.id ? "is-selected" : ""}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
