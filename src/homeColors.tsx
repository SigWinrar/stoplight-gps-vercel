import { useEffect, useState, type CSSProperties } from "react";
import { BottomSheet, PrimaryButton } from "./components";

export type HomeMode = "night" | "day" | "custom";
type HomeColors = { mode: HomeMode; hue: number };

const KEY = "stoplight-home-colors";
const DEFAULT: HomeColors = { mode: "night", hue: 220 };

/** The chosen Home Screen colors, remembered on this device when possible. */
export function useHomeColors() {
  const [colors, setColors] = useState<HomeColors>(() => {
    try {
      return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    } catch {
      return DEFAULT;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(colors));
    } catch {
      // Storage blocked: the choice lasts until the page closes.
    }
  }, [colors]);
  return [colors, setColors] as const;
}

const day = {
  "--theme-background": "#f6f7f9",
  "--theme-surface": "#ffffff",
  "--theme-raised": "#ffffff",
  "--theme-text": "#16181d",
  "--theme-text-secondary": "#434955",
  "--theme-text-muted": "#626977",
  "--theme-map": "#e7eaee",
  "--theme-road": "#ffffff",
  "--theme-route": "#0b7a43",
  "--theme-border": "#d3d7de",
  "--color-map-fade": "rgba(255, 255, 255, 0.4)",
  "--color-shadow": "rgba(20, 30, 50, 0.14)",
};

const tint = (h: number) => ({
  "--theme-background": `hsl(${h} 45% 8%)`,
  "--theme-surface": `hsl(${h} 38% 14%)`,
  "--theme-raised": `hsl(${h} 34% 19%)`,
  "--theme-text": `hsl(${h} 40% 96%)`,
  "--theme-text-secondary": `hsl(${h} 30% 82%)`,
  "--theme-text-muted": `hsl(${h} 20% 66%)`,
  "--theme-map": `hsl(${h} 45% 11%)`,
  "--theme-road": `hsl(${h} 36% 26%)`,
  "--theme-route": `hsl(${h} 75% 66%)`,
  "--theme-border": `hsl(${h} 30% 30%)`,
});

/** Night returns nothing, so the app's own night theme applies. */
export function homeStyle({ mode, hue }: HomeColors): CSSProperties | undefined {
  if (mode === "night") return undefined;
  const vars = mode === "day" ? day : tint(hue);
  return { ...vars, color: "var(--theme-text)" } as CSSProperties;
}

const options: { id: HomeMode; label: string; detail: string }[] = [
  { id: "night", label: "Night mode", detail: "Dark, easy on the eyes" },
  { id: "day", label: "Day mode", detail: "Light, for bright sun" },
  { id: "custom", label: "My color", detail: "Pick your own tone" },
];

const presets = [
  { name: "Blue", hue: 220 },
  { name: "Teal", hue: 175 },
  { name: "Green", hue: 130 },
  { name: "Amber", hue: 36 },
  { name: "Rose", hue: 345 },
  { name: "Purple", hue: 270 },
];

export function HomeColorSheet({
  colors,
  onChange,
  onClose,
}: {
  colors: HomeColors;
  onChange: (colors: HomeColors) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet title="Home colors" onDismiss={onClose}>
      <div className="theme-list">
        {options.map((option) => (
          <button
            key={option.id}
            className={`theme-choice ${colors.mode === option.id ? "is-selected" : ""}`}
            aria-pressed={colors.mode === option.id}
            onClick={() => onChange({ ...colors, mode: option.id })}
          >
            <span
              className={`tone-swatch tone-swatch--${option.id}`}
              style={option.id === "custom" ? { background: `hsl(${colors.hue} 65% 45%)` } : undefined}
            />
            <span><strong>{option.label}</strong><small>{option.detail}</small></span>
            <span className="theme-radio">{colors.mode === option.id && <i />}</span>
          </button>
        ))}
      </div>
      {colors.mode === "custom" && (
        <div className="tone-picker">
          <div className="tone-presets">
            {presets.map((preset) => (
              <button
                key={preset.name}
                aria-label={preset.name}
                aria-pressed={colors.hue === preset.hue}
                style={{ background: `hsl(${preset.hue} 65% 45%)` }}
                onClick={() => onChange({ mode: "custom", hue: preset.hue })}
              />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={359}
            value={colors.hue}
            aria-label="Color tone"
            onChange={(event) => onChange({ mode: "custom", hue: Number(event.target.value) })}
          />
        </div>
      )}
      <PrimaryButton onClick={onClose}>Done</PrimaryButton>
    </BottomSheet>
  );
}
