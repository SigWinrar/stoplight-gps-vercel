import type { FormEvent, ReactNode } from "react";
import type { Place, TurnStep } from "./data";

type IconName = "search" | "close" | "pin" | "turn" | "straight" | "arrive";

function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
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
    straight: (
      <>
        <path d="M12 20V5" />
        <path d="m7 10 5-5 5 5" />
      </>
    ),
    arrive: (
      <>
        <path d="M12 21s6-5.4 6-11a6 6 0 1 0-12 0c0 5.6 6 11 6 11Z" />
        <circle cx="12" cy="10" r="2" />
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
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  return (
    <button className="primary-button" type={type} onClick={onClick}>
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

/** Picks the maneuver arrow from the wording of the instruction. */
function maneuver(instruction: string): { icon: IconName; left: boolean } {
  const text = instruction.toLowerCase();
  if (text.includes("destination")) return { icon: "arrive", left: false };
  if (/continue|head|straight|follow|merge|take the ramp/.test(text)) return { icon: "straight", left: false };
  return { icon: "turn", left: /left/.test(text) };
}

export function TurnBanner({ step }: { step: TurnStep }) {
  const arrow = maneuver(step.instruction);
  return (
    <div className="turn-banner">
      {step.hazard && (
        <div className="turn-hazard">
          <span>!</span>
          {step.hazard}
        </div>
      )}
      <div className="turn-guidance">
        <div className={`turn-icon ${arrow.left ? "turn-icon--left" : ""}`}>
          <Icon name={arrow.icon} size={38} />
        </div>
        <div className="turn-copy">
          <span>{step.distance}</span>
          <strong>{step.instruction}</strong>
          <small>{step.street}</small>
        </div>
      </div>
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

export function ResultRow({
  place,
  onClick,
}: {
  place: Place;
  onClick: () => void;
}) {
  return (
    <button className="result-row" onClick={onClick}>
      <span className="result-icon">
        <Icon name="pin" size={21} />
      </span>
      <span className="result-copy">
        <strong>{place.name}</strong>
        <small>{place.address}</small>
      </span>
      <span className="result-meta">
        <strong>{place.minutes} min</strong>
        <small>{place.distance}</small>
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
