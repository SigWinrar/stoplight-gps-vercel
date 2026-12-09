import { useEffect, useState, type CSSProperties } from "react";
import { BottomSheet, PrimaryButton } from "./components";

/** Saved ids stay "night" and "day" so earlier choices still load; they show as Dark and Light. */
export type HomeMode = "night" | "day" | "custom";
export type HomeColors = { mode: HomeMode; hue: number };

const KEY = "stoplight-home-colors";
const DEFAULT: HomeColors = { mode: "night", hue: 220 };

/** The chosen colors, remembered on this device when possible. They apply on every screen. */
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

const light = {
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

/** My colors, dark version: deep tinted surfaces with light text. */
const tintDark = (h: number) => ({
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

/**
 * My colors, bright version: tinted surfaces with dark text, for sunlight.
 * Nothing is plain white: the search bar, cards and buttons all carry the tone.
 */
const tintLight = (h: number) => ({
  "--theme-background": `hsl(${h} 50% 88%)`,
  "--theme-surface": `hsl(${h} 58% 92%)`,
  "--theme-raised": `hsl(${h} 62% 84%)`,
  "--theme-bubble": `hsl(${h} 62% 84%)`,
  "--theme-text": `hsl(${h} 45% 11%)`,
  "--theme-text-secondary": `hsl(${h} 25% 25%)`,
  "--theme-text-muted": `hsl(${h} 18% 33%)`,
  "--theme-map": `hsl(${h} 38% 85%)`,
  "--theme-road": `hsl(${h} 55% 94%)`,
  "--theme-route": `hsl(${h} 75% 28%)`,
  "--theme-border": `hsl(${h} 38% 64%)`,
  "--color-map-fade": `hsl(${h} 50% 88% / 0.45)`,
  "--color-shadow": `hsl(${h} 40% 20% / 0.16)`,
});

/** True when the colors on screen are light (Light, or the bright version of My colors). */
export function isLightColors({ mode }: HomeColors, brightMyColors: boolean) {
  return mode === "day" || (mode === "custom" && brightMyColors);
}

/** Dark returns nothing, so the app's own dark theme (True black, Amber, Low-blue) applies. */
export function homeStyle(colors: HomeColors, brightMyColors: boolean): CSSProperties | undefined {
  if (colors.mode === "night") return undefined;
  const vars =
    colors.mode === "day" ? light : brightMyColors ? tintLight(colors.hue) : tintDark(colors.hue);
  return { ...vars, color: "var(--theme-text)" } as CSSProperties;
}

const options: { id: HomeMode; label: string; detail: string }[] = [
  { id: "night", label: "Dark", detail: "Easy on the eyes at night" },
  { id: "day", label: "Light", detail: "Clear in bright sun" },
  { id: "custom", label: "My colors", detail: "Your own tone, bright or dark" },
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
  brightMyColors,
  brightnessLabel,
  onChange,
  onClose,
}: {
  colors: HomeColors;
  brightMyColors: boolean;
  /** How the bright or dark version is chosen, shown under the color picker. */
  brightnessLabel: string;
  onChange: (colors: HomeColors) => void;
  onClose: () => void;
}) {
  const swatch = (hue: number) => (brightMyColors ? `hsl(${hue} 70% 62%)` : `hsl(${hue} 65% 45%)`);
  return (
    <BottomSheet title="Colors" onDismiss={onClose}>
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
              style={option.id === "custom" ? { background: swatch(colors.hue) } : undefined}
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
                style={{ background: swatch(preset.hue) }}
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
          <p className="tone-note">{brightnessLabel}</p>
        </div>
      )}
      <PrimaryButton onClick={onClose}>Done</PrimaryButton>
    </BottomSheet>
  );
}
