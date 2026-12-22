import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { MapContainer, Marker, Tooltip, useMap } from "react-leaflet";
import { BaseLayers } from "@/components/map-layers";
import { DEFAULT_CENTER, DEFAULT_ZOOM } from "@/lib/map-view";
import { SeverityMark } from "@/components/severity-mark";
import { ui } from "@/content/ui";
import type { DefectSummary } from "@/lib/api/types";
import { locationLabel } from "@/lib/defects";
import { prefersReducedMotion } from "@/lib/motion";
import { MARKS, STATUS, isOpen, markFor, severityMarkSvg, severityRank, type MarkKey } from "@/lib/severity";

interface DefectMapProps {
  defects: DefectSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** Fit the map to the defects once they load, then follow the selection. */
function MapController({ defects, selected }: { defects: DefectSummary[]; selected: DefectSummary | undefined }) {
  const map = useMap();
  const fitted = useRef(false);

  useEffect(() => {
    if (fitted.current || !defects.length || selected) return;
    fitted.current = true;
    const bounds = L.latLngBounds(defects.map(({ location }) => [location.lat, location.lng]));
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12, animate: false });
  }, [defects, selected, map]);

  const lat = selected?.location.lat;
  const lng = selected?.location.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    fitted.current = true;
    const zoom = Math.max(map.getZoom(), 11);
    // A map without a size, in a hidden tab for example, cannot work out a flight.
    if (prefersReducedMotion() || !map.getSize().x) map.setView([lat, lng], zoom, { animate: false });
    else map.flyTo([lat, lng], zoom, { duration: 0.6 });
  }, [lat, lng, map]);

  return null;
}

/** Large enough to hit with a finger; the mark is drawn in its centre. */
const HIT_AREA = 32;

function markerIcon(mark: MarkKey, selected: boolean) {
  const size = selected ? 26 : 16;
  return L.divIcon({
    className: "severity-marker",
    iconSize: [HIT_AREA, HIT_AREA],
    html: `<span style="display:grid;place-items:center;height:100%">${severityMarkSvg(mark, { size })}</span>`,
  });
}

/** Above the others: open before resolved, worse before milder, the selected one on top. */
const zIndex = (defect: DefectSummary, selected: boolean) =>
  selected ? 10_000 : isOpen(defect) ? severityRank(defect.severity) * 1000 : 0;

export function DefectMap({ defects, selectedId, onSelect }: DefectMapProps) {
  const selected = useMemo(() => defects.find((defect) => defect.id === selectedId), [defects, selectedId]);

  return (
    <div className="map-frame size-full" role="region" aria-label={ui.map.mapLabel}>
      <MapContainer center={DEFAULT_CENTER} zoom={DEFAULT_ZOOM} className="size-full" worldCopyJump>
        <BaseLayers />
        <MapController defects={defects} selected={selected} />
        {defects.map((defect) => (
          <Marker
            key={defect.id}
            position={[defect.location.lat, defect.location.lng]}
            icon={markerIcon(markFor(defect), defect.id === selectedId)}
            zIndexOffset={zIndex(defect, defect.id === selectedId)}
            // The list beside the map is the keyboard route; one tab stop per marker would bury everything after it.
            keyboard={false}
            alt={ui.map.markerLabel(defect.displayName, MARKS[defect.severity].label, STATUS[defect.status].label)}
            eventHandlers={{ click: () => onSelect(defect.id) }}
          >
            <Tooltip direction="top" offset={[0, -10]}>
              <strong>{defect.displayName}</strong>
              <br />
              {locationLabel(defect.location)}
              <br />
              {STATUS[defect.status].label}
            </Tooltip>
          </Marker>
        ))}
      </MapContainer>
      <MapLegend />
    </div>
  );
}

function MapLegend() {
  return (
    <ul className="pointer-events-none absolute bottom-6 left-2 z-[1000] flex flex-wrap gap-x-3 gap-y-1 rounded bg-card/90 px-2.5 py-1.5 text-sm">
      {Object.entries(MARKS).map(([mark, { label }]) => (
        <li key={mark} className="flex items-center gap-1.5">
          <SeverityMark mark={mark as MarkKey} size={12} />
          {label}
        </li>
      ))}
    </ul>
  );
}
