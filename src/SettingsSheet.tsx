import { BottomSheet, Icon, PrimaryButton, Segmented, Toggle } from "./components";
import type { ColorBrightness, OfflineDownloads, Settings } from "./prefs";

const CREDITS = [
  { what: "Map data", who: "© OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" },
  { what: "Map style", who: "CARTO basemaps (OpenFreeMap as backup)", url: "https://carto.com/attributions" },
  { what: "3D buildings", who: "OpenFreeMap · OpenMapTiles", url: "https://openfreemap.org" },
  { what: "Map engine", who: "MapLibre GL JS", url: "https://maplibre.org" },
  { what: "Hills", who: "AWS Terrain Tiles (Mapzen)", url: "https://registry.opendata.aws/terrain-tiles/" },
  { what: "Place search", who: "Nominatim (OpenStreetMap)", url: "https://nominatim.org" },
  { what: "Driving routes", who: "OSRM", url: "https://project-osrm.org" },
  { what: "Speed limits", who: "Overpass API (OpenStreetMap)", url: "https://overpass-api.de" },
];

const OFFLINE: { id: OfflineDownloads; label: string; detail: string }[] = [
  { id: "wifi", label: "On Wi-Fi only", detail: "Saves routes before you leave. Uses no cellular data." },
  { id: "cellular", label: "Wi-Fi and cellular", detail: "Saves routes any time, even mid-drive." },
  { id: "never", label: "Don't download", detail: "Directions may pause where the signal drops." },
];

export function SettingsSheet({
  settings,
  onChange,
  systemLight,
  onOpenColors,
  onCarMode,
  inCarMode,
  onClose,
}: {
  settings: Settings;
  onChange: (settings: Settings) => void;
  /** Whether the phone is in light appearance right now (what Auto follows). */
  systemLight: boolean;
  onOpenColors: () => void;
  onCarMode: () => void;
  inCarMode: boolean;
  onClose: () => void;
}) {
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...settings, [key]: value });

  return (
    <BottomSheet title="Settings" onDismiss={onClose}>
      <div className="settings">
        <section className="settings-group" aria-label="Display">
          <h3>Display</h3>
          <button className="setting-row" onClick={onOpenColors}>
            <span className="setting-copy">
              <strong>Colors</strong>
              <small>Dark, Light, or My colors</small>
            </span>
            <span className="setting-chevron" aria-hidden="true">›</span>
          </button>
          <div className="setting-block">
            <span className="setting-copy">
              <strong>My colors brightness</strong>
              <small>
                {settings.colorBrightness === "auto"
                  ? `Auto follows your phone's light or dark appearance (now ${systemLight ? "light" : "dark"}). Browsers can't read screen brightness directly.`
                  : `Always the ${settings.colorBrightness === "light" ? "bright" : "dark"} version of My colors.`}
              </small>
            </span>
            <Segmented<ColorBrightness>
              label="My colors brightness"
              value={settings.colorBrightness}
              options={[
                { id: "auto", label: "Auto" },
                { id: "light", label: "Light" },
                { id: "dark", label: "Dark" },
              ]}
              onChange={(value) => set("colorBrightness", value)}
            />
          </div>
          <Toggle
            label="Show StopLight logo"
            detail="The logo and tagline on the Home Screen"
            checked={settings.showLogo}
            onChange={(value) => set("showLogo", value)}
          />
          <button className="setting-row setting-row--action" onClick={onCarMode}>
            <span className="setting-icon" aria-hidden="true"><Icon name={inCarMode ? "phone" : "car"} size={20} /></span>
            <span className="setting-copy">
              <strong>{inCarMode ? "Back to phone view" : "Car display mode"}</strong>
              <small>{inCarMode ? "Leave the car screen layout" : "Preview StopLight on a car's infotainment screen"}</small>
            </span>
            <span className="setting-chevron" aria-hidden="true">›</span>
          </button>
        </section>

        <section className="settings-group" aria-label="Safety">
          <h3>Safety</h3>
          <Toggle
            label="Show Safety button"
            detail="Keeps the Safety button in the top corner of every screen"
            checked={settings.showSafety}
            onChange={(value) => set("showSafety", value)}
          />
          <Toggle
            label="Crash detection"
            detail="Prototype only: no sensors are used and no one is contacted"
            checked={settings.crashDetection}
            onChange={(value) => set("crashDetection", value)}
          />
        </section>

        <section className="settings-group" aria-label="Offline maps">
          <h3>Offline maps</h3>
          <p className="settings-note">When a weak signal is ahead, StopLight saves your route so directions keep working.</p>
          <div className="theme-list" role="radiogroup" aria-label="Download routes for offline use">
            {OFFLINE.map((option) => (
              <button
                key={option.id}
                role="radio"
                aria-checked={settings.offline === option.id}
                className={`theme-choice ${settings.offline === option.id ? "is-selected" : ""}`}
                onClick={() => set("offline", option.id)}
              >
                <span><strong>{option.label}</strong><small>{option.detail}</small></span>
                <span className="theme-radio">{settings.offline === option.id && <i />}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="settings-group" aria-label="Credits">
          <h3>Credits</h3>
          <ul className="credits">
            {CREDITS.map((credit) => (
              <li key={credit.what}>
                <span>{credit.what}</span>
                <a href={credit.url} target="_blank" rel="noopener noreferrer">{credit.who}</a>
              </li>
            ))}
          </ul>
          <p className="settings-note">
            StopLight GPS is a COMP 331 prototype by Alyssa Dsouza, Ryan Hyun, Jack Simmons and Gabriel Wissa.
            No account. Your trips and settings stay on this phone.
          </p>
        </section>
      </div>
      <PrimaryButton onClick={onClose}>Done</PrimaryButton>
    </BottomSheet>
  );
}
