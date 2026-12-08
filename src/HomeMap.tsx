import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

// The map artwork is 393 x 500. It is mirrored into a 3 x 3 grid so there is
// somewhere to move to, and roads still join up at the tile edges.
const W = 393;
const H = 500;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 3;
const START = { k: 1, x: 0, y: 0 };

type View = typeof START;
type Point = { x: number; y: number };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Keeps the zoom in range and stops the view leaving the drawn area. */
function limit({ k, x, y }: View): View {
  return { k, x: clamp(x, W - 2 * W * k, W * k), y: clamp(y, H - 2 * H * k, H * k) };
}

/** Zooms so the map spot under `from` ends up under `to`. */
function zoom(view: View, factor: number, from: Point, to: Point = from): View {
  const k = clamp(view.k * factor, MIN_ZOOM, MAX_ZOOM);
  const ratio = k / view.k;
  return limit({ k, x: to.x - (from.x - view.x) * ratio, y: to.y - (from.y - view.y) * ratio });
}

const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function Tile() {
  return (
    <>
      <path className="map-road map-road--wide" d="M-30 100 C70 125 98 195 180 226 S312 244 430 350" />
      <path className="map-road" d="M35-20 C52 80 80 174 126 260 S212 390 230 530" />
      <path className="map-road" d="M185-20 C176 90 214 156 282 210 S351 323 420 380" />
      <path className="map-road" d="M-20 322 C88 290 140 300 222 340 S344 410 420 398" />
      <path className="map-road map-road--small" d="M-20 205 C50 188 95 169 154 119 S258 55 430 70" />
      <path className="map-road map-road--small" d="M88-20 C109 69 116 140 95 214 S48 354 72 520" />
      <path className="map-road map-road--small" d="M306-20 C286 95 300 141 340 188 S387 250 395 318" />
      <circle className="map-park" cx="120" cy="110" r="46" />
    </>
  );
}

export function HomeMap() {
  const [view, setView] = useState<View>(START);
  const svg = useRef<SVGSVGElement>(null);
  const fingers = useRef(new Map<number, Point>());

  const toMap = (clientX: number, clientY: number): Point => {
    const point = new DOMPoint(clientX, clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    );
    return { x: point.x, y: point.y };
  };

  // Mouse wheel and trackpad pinch. Needs a non-passive listener.
  useEffect(() => {
    const node = svg.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const at = toMap(event.clientX, event.clientY);
      const speed = event.ctrlKey ? 0.01 : 0.0015;
      setView((current) => zoom(current, Math.exp(-event.deltaY * speed), at));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);

  const down = (event: ReactPointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, toMap(event.clientX, event.clientY));
  };

  const move = (event: ReactPointerEvent) => {
    const before = fingers.current.get(event.pointerId);
    if (!before) return;
    const after = toMap(event.clientX, event.clientY);
    const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
    fingers.current.set(event.pointerId, after);
    if (other) {
      const spread = gap(before, other);
      const factor = spread ? gap(after, other) / spread : 1;
      setView((v) => zoom(v, factor, middle(before, other), middle(after, other)));
    } else {
      setView((v) => limit({ ...v, x: v.x + after.x - before.x, y: v.y + after.y - before.y }));
    }
  };

  const up = (event: ReactPointerEvent) => fingers.current.delete(event.pointerId);
  const moved = view.k !== 1 || view.x !== 0 || view.y !== 0;

  return (
    <>
      <div className="minimal-map">
        <svg
          ref={svg}
          className="home-map-canvas"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="xMidYMid slice"
          role="img"
          aria-label="Map of central San Diego. Drag to move, pinch to zoom."
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onLostPointerCapture={up}
        >
          <g data-testid="map-world" transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {[-1, 0, 1].flatMap((col) =>
              [-1, 0, 1].map((row) => (
                <g
                  key={`${col},${row}`}
                  transform={`translate(${col ? (col < 0 ? 0 : 2 * W) : 0} ${row ? (row < 0 ? 0 : 2 * H) : 0}) scale(${col ? -1 : 1} ${row ? -1 : 1})`}
                >
                  <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="map-tile">
                    <Tile />
                  </svg>
                </g>
              )),
            )}
            <g className="map-position">
              <circle cx="77" cy="450" r="15" />
              <path d="M77 436 67 460l10-5 10 5Z" />
            </g>
          </g>
        </svg>
        <div className="map-fade" />
      </div>
      {moved && (
        <button className="recenter-button" onClick={() => setView(START)}>
          Recenter
        </button>
      )}
    </>
  );
}
