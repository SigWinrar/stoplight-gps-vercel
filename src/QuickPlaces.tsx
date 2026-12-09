import { useState } from "react";
import { BottomSheet, Icon, PrimaryButton, useLongPress, type IconName } from "./components";
import type { Place } from "./data";
import { MAX_QUICK_PLACES, QUICK_COLORS, QUICK_TITLES, samePlace, type QuickPlace } from "./prefs";

function quickIcon(title: string): IconName {
  const t = title.toLowerCase();
  if (t === "home") return "home";
  if (t === "school") return "school";
  if (t === "work") return "work";
  return "star";
}

function QuickButton({
  quick,
  size,
  onGo,
  onEdit,
}: {
  quick: QuickPlace;
  size: "phone" | "car";
  onGo: () => void;
  onEdit: () => void;
}) {
  const press = useLongPress(onEdit, onGo);
  return (
    <button
      className={`quick-place quick-place--${size}`}
      aria-label={`${quick.title}: ${quick.place.name}. Hold to edit.`}
      {...press}
    >
      <span className="quick-place-icon" style={{ background: quick.color }}>
        <Icon name={quickIcon(quick.title)} size={size === "car" ? 26 : 18} />
      </span>
      <span className="quick-place-copy">
        <strong>{quick.title}</strong>
        {size === "car" && <small>{quick.place.address}</small>}
      </span>
    </button>
  );
}

/** One-tap buttons for saved places. Tap to route there; hold to rename, recolor or remove. */
export function QuickPlaceRow({
  quick,
  size = "phone",
  onGo,
  onEdit,
}: {
  quick: QuickPlace[];
  size?: "phone" | "car";
  onGo: (place: Place) => void;
  onEdit: (quick: QuickPlace) => void;
}) {
  if (!quick.length) return null;
  return (
    <div className={`quick-row quick-row--${size}`} aria-label="Quick places">
      {quick.map((item) => (
        <QuickButton
          key={`${item.title}-${item.place.id}`}
          quick={item}
          size={size}
          onGo={() => onGo(item.place)}
          onEdit={() => onEdit(item)}
        />
      ))}
    </div>
  );
}

/**
 * Save a place as a quick button: pick a title (Home, Work, School... or your own)
 * and a color. Editing an existing one also offers Remove.
 */
export function SaveQuickSheet({
  place,
  existing,
  quick,
  onSave,
  onRemove,
  onClose,
}: {
  place: Place;
  /** The quick place being edited, if it's already saved. */
  existing?: QuickPlace;
  quick: QuickPlace[];
  onSave: (next: QuickPlace[]) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(existing?.title ?? (QUICK_TITLES.find((t) => !quick.some((q) => q.title === t)) ?? place.name));
  const [color, setColor] = useState(existing?.color ?? QUICK_COLORS[quick.length % QUICK_COLORS.length].value);
  const clean = title.trim().slice(0, 18);
  // Saving with a title that's taken (another "Home") replaces that one.
  const replacing = quick.find((q) => q !== existing && q.title.toLowerCase() === clean.toLowerCase());
  const others = quick.filter((q) => q !== existing && q !== replacing && !samePlace(q.place, place));
  const full = !existing && !replacing && others.length >= MAX_QUICK_PLACES;

  const save = () => {
    if (!clean || full) return;
    const saved: QuickPlace = { title: clean, color, place: { ...place, name: place.name } };
    const at = existing ? quick.indexOf(existing) : replacing ? quick.indexOf(replacing) : quick.length;
    const next = [...others];
    next.splice(Math.min(at, next.length), 0, saved);
    onSave(next);
  };

  return (
    <BottomSheet title={existing ? "Edit quick place" : "Save to quick places"} onDismiss={onClose}>
      <div className="quick-sheet">
        <div className="quick-sheet-place">
          <span className="quick-place-icon" style={{ background: color }}>
            <Icon name={quickIcon(clean)} size={20} />
          </span>
          <span>
            <strong>{place.name}</strong>
            <small>{place.address}</small>
          </span>
        </div>

        <label className="quick-sheet-label" htmlFor="quick-title">Title</label>
        <div className="quick-title-presets">
          {QUICK_TITLES.map((preset) => (
            <button
              key={preset}
              aria-pressed={clean.toLowerCase() === preset.toLowerCase()}
              onClick={() => setTitle(preset)}
            >
              {preset}
            </button>
          ))}
        </div>
        <input
          id="quick-title"
          className="quick-title-input"
          value={title}
          maxLength={18}
          placeholder="Name this place"
          onChange={(event) => setTitle(event.target.value)}
        />

        <span className="quick-sheet-label">Color</span>
        <div className="quick-colors" role="radiogroup" aria-label="Button color">
          {QUICK_COLORS.map((option) => (
            <button
              key={option.value}
              role="radio"
              aria-checked={color === option.value}
              aria-label={option.name}
              style={{ background: option.value }}
              onClick={() => setColor(option.value)}
            />
          ))}
        </div>

        {replacing && <p className="quick-sheet-note">This replaces your current {replacing.title} ({replacing.place.name}).</p>}
        {full && <p className="quick-sheet-note">You have {MAX_QUICK_PLACES} quick places. Hold one on the Home Screen to remove it first.</p>}
      </div>
      <PrimaryButton onClick={save} disabled={!clean || full}>
        {existing ? "Save changes" : `Save as ${clean || "quick place"}`}
      </PrimaryButton>
      {existing && onRemove && (
        <button className="quick-remove" onClick={onRemove}>Remove from quick places</button>
      )}
    </BottomSheet>
  );
}
