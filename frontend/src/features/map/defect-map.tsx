import L from "leaflet";
import { Expand, Minus, Plus, type LucideIcon } from "lucide-react";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { TOUCH, useMediaQuery } from "@/app/layout/use-media-query";
import { BaseLayers } from "@/components/map-layers";
import { ui } from "@/content/ui";
import type { DefectSummary } from "@/lib/api/types";
import { placeName } from "@/lib/cities";
import { DEFAULT_CENTER, DEFAULT_ZOOM } from "@/lib/map-view";
import { prefersReducedMotion } from "@/lib/motion";
import { MARKS, STATUS, isOpen, markFor, severityMarkSvg, severityRank, type MarkKey } from "@/lib/severity";

/** South-west and north-east corner of rail-network.geojson. */
const NETWORK = L.latLngBounds([31.6, -2.3], [36.95, 8.45]);
const STREETS_FROM_ZOOM = 10;
const SELECTED_ZOOM = 11;
/** More marks than this overlap when the whole country is on screen, so they are drawn smaller. */
const MANY = 100;

interface DefectMapProps {
  defects: DefectSummary[];
  selectedId: string | null;
  /** The defect under the pointer, here or in the list. */
  activeId: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

export function DefectMap({ defects, selectedId, activeId, onSelect, onHover }: DefectMapProps) {
  const selected = useMemo(() => defects.find((defect) => defect.id === selectedId), [defects, selectedId]);
  const touch = useMediaQuery(TOUCH);

  return (
    <div className="map-frame size-full" role="region" aria-label={ui.map.mapLabel}>
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        minZoom={4}
        // Quarter steps, so the network fills the frame instead of the next smaller whole level.
        zoomSnap={0.25}
        zoomControl={false}
        className="size-full"
      >
        <BaseLayers showRegions />
        <Controls />
        {/* After the others, which have to hear about the first zoom it sets. */}
        <View selected={selected} selectedId={selectedId} />
        {defects.map((defect) => (
          <DefectMarker
            key={defect.id}
            defect={defect}
            selected={defect.id === selectedId}
            active={defect.id === activeId}
            touch={touch}
            small={defects.length > MANY}
            onSelect={onSelect}
            onHover={onHover}
          />
        ))}
      </MapContainer>
    </div>
  );
}

/** `quiet` leaves out the event that tells View that someone moved the map. */
const fitNetwork = (map: L.Map, { animate = false, quiet = false } = {}) => {
  const { x } = map.getSize();
  if (!x) return;
  const options = { padding: (x < 600 ? [16, 20] : [48, 56]) as L.PointTuple, duration: 0.6, noMoveStart: quiet };
  if (animate) map.flyToBounds(NETWORK, options);
  else map.fitBounds(NETWORK, { ...options, animate: false });
};

interface ViewProps {
  selected: DefectSummary | undefined;
  /** Also set while the selected defect has not been loaded yet. */
  selectedId: string | null;
}

/** Shows the whole network until someone moves the map, goes to a selected defect, and back when it is closed. */
function View({ selected, selectedId }: ViewProps) {
  const map = useMap();
  const untouched = useRef(true);
  /** Where the map was before a defect was opened. */
  const before = useRef<{ center: L.LatLng; zoom: number } | "network" | null>(null);
  const fit = () => {
    if (untouched.current) fitNetwork(map, { quiet: true });
  };
  useMapEvents({ resize: fit, movestart: () => (untouched.current = false) });
  // Only once: later changes of size arrive through the event.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(fit, []);

  // Leaflet finishes a zoom with a timer, and throws when the map is gone by then. This flag makes the timer do
  // nothing. A layout effect, because the map itself is removed before other effects are cleaned up.
  useLayoutEffect(() => () => void Object.assign(map, { _animatingZoom: false }), [map]);

  /** A map without a size, in a hidden tab for example, cannot work out a flight. */
  const canFly = useCallback(() => !prefersReducedMotion() && map.getSize().x > 0, [map]);
  const goTo = useCallback(
    (center: L.LatLngExpression, zoom: number) => {
      if (canFly()) map.flyTo(center, zoom, { duration: 0.6 });
      else map.setView(center, zoom, { animate: false });
    },
    [map, canFly],
  );

  const lat = selected?.location.lat;
  const lng = selected?.location.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    before.current ??= untouched.current ? "network" : { center: map.getCenter(), zoom: map.getZoom() };
    goTo([lat, lng], Math.max(map.getZoom(), SELECTED_ZOOM));
  }, [lat, lng, map, goTo]);

  useEffect(() => {
    const view = before.current;
    if (selectedId !== null || view === null) return;
    before.current = null;
    if (view !== "network") return goTo(view.center, view.zoom);
    untouched.current = true;
    fitNetwork(map, { animate: canFly(), quiet: true });
  }, [selectedId, map, goTo, canFly]);

  return null;
}

function Controls() {
  const map = useMap();
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  useEffect(() => {
    // Two quick clicks on "+" are not a double click on the map.
    if (box.current) L.DomEvent.disableClickPropagation(box.current);
  }, []);

  const animate = () => !prefersReducedMotion();
  const button = (label: string, Icon: LucideIcon, onClick: () => void) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-9 place-items-center hover:bg-accent focus-visible:-outline-offset-2 [@media(pointer:coarse)]:size-11"
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );

  return (
    <>
      <div
        ref={box}
        // On a phone in the corner where the network leaves room.
        className="absolute bottom-7 right-2 z-[1000] flex divide-x divide-input overflow-hidden rounded border border-input bg-card md:bottom-auto md:right-3 md:top-3 md:block md:divide-x-0 md:divide-y"
      >
        {button(ui.map.zoomIn, Plus, () => map.zoomIn(1, { animate: animate() }))}
        {button(ui.map.zoomOut, Minus, () => map.zoomOut(1, { animate: animate() }))}
        {button(ui.map.wholeNetwork, Expand, () => fitNetwork(map, { animate: animate() }))}
      </div>
      {zoom < STREETS_FROM_ZOOM && (
        <p className="pointer-events-none absolute bottom-1 left-3 z-[1000] text-sm text-muted-foreground max-md:hidden">
          {ui.map.zoomForStreets}
        </p>
      )}
    </>
  );
}

const icons = new Map<string, L.DivIcon>();

/** 28 px to hit with a mouse, 44 px with a finger; the mark is drawn in the centre. One icon per look, shared. */
function markerIcon(mark: MarkKey, touch: boolean, small: boolean): L.DivIcon {
  const key = `${mark}-${touch}-${small}`;
  const cached = icons.get(key);
  if (cached) return cached;
  const size = touch ? 44 : 28;
  const icon = L.divIcon({
    className: "severity-marker group",
    iconSize: [size, size],
    html:
      // The selected finding is framed the way the model frames damage on a photo.
      `<span class="absolute left-1/2 top-1/2 hidden size-9 -translate-x-1/2 -translate-y-1/2 border-2 border-foreground shadow-[0_0_0_2px_rgb(var(--card)),inset_0_0_0_2px_rgb(var(--card))] group-data-[selected=true]:block"></span>` +
      `<span class="grid h-full place-items-center transition-transform duration-150 group-data-[active=true]:scale-150">${severityMarkSvg(mark, { size: small ? 12 : 16 })}</span>`,
  });
  icons.set(key, icon);
  return icon;
}

/** Open before resolved, worse before milder, and what the person is looking at on top. */
const zIndex = (defect: DefectSummary, inFocus: boolean) =>
  inFocus ? 10_000 : isOpen(defect) ? severityRank(defect.severity) * 1000 : 0;

interface DefectMarkerProps {
  defect: DefectSummary;
  selected: boolean;
  active: boolean;
  touch: boolean;
  small: boolean;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

const DefectMarker = memo(function DefectMarker(props: DefectMarkerProps) {
  const { defect, selected, active, touch, small, onSelect, onHover } = props;
  const marker = useRef<L.Marker>(null);
  const { id, displayName, severity, status, location } = defect;

  useEffect(() => {
    const element = marker.current?.getElement();
    if (!element) return;
    element.dataset.selected = String(selected);
    element.dataset.active = String(active);
  }, [selected, active]);

  const handlers = useMemo(
    () => ({ click: () => onSelect(id), mouseover: () => onHover(id), mouseout: () => onHover(null) }),
    [id, onSelect, onHover],
  );
  const position = useMemo<[number, number]>(() => [location.lat, location.lng], [location.lat, location.lng]);

  return (
    <Marker
      ref={marker}
      position={position}
      icon={markerIcon(markFor(defect), touch, small)}
      zIndexOffset={zIndex(defect, selected || active)}
      // The list beside the map is the keyboard route; one tab stop per marker would bury everything after it.
      keyboard={false}
      alt={ui.map.markerLabel(displayName, MARKS[severity].label, STATUS[status].label)}
      eventHandlers={handlers}
    >
      {active && !touch && (
        <Tooltip permanent direction="top" offset={[0, -12]}>
          <strong>{displayName}</strong>, {MARKS[severity].label}
          <span className="block first-letter:uppercase">{placeName(location)}</span>
        </Tooltip>
      )}
    </Marker>
  );
});
