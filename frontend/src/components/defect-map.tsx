import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { CircleMarker, MapContainer, Tooltip, useMap } from "react-leaflet";
import { BaseLayers, DEFAULT_CENTER, DEFAULT_ZOOM } from "@/components/map-layers";
import { RESOLVED_COLOR, SEVERITY_COLOR, STATUS_LABEL, locationLabel, markerColor } from "@/lib/defects";
import type { Defect } from "@/lib/types";

interface DefectMapProps {
  defects: Defect[];
  selectedId: string | null;
  onSelect: (defect: Defect) => void;
}

/** Fit the map to the defects once they load, then follow the selection. */
function MapController({ defects, selected }: { defects: Defect[]; selected: Defect | null }) {
  const map = useMap();
  const fitted = useRef(false);

  useEffect(() => {
    if (fitted.current || !defects.length || selected) return;
    const bounds = L.latLngBounds(defects.map((d) => [d.location.lat, d.location.lng]));
    // The map can mount before its container has its final size (e.g. inside a lazy route); wait for it.
    const fit = () => {
      map.invalidateSize();
      const size = map.getSize();
      if (fitted.current || size.x < 160 || size.y < 160) return;
      fitted.current = true;
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
    };
    fit();
    map.on("resize", fit);
    return () => {
      map.off("resize", fit);
    };
  }, [defects, selected, map]);

  useEffect(() => {
    if (!selected) return;
    fitted.current = true;
    map.flyTo([selected.location.lat, selected.location.lng], Math.max(map.getZoom(), 11), { duration: 0.8 });
  }, [selected, map]);

  return null;
}

export function DefectMap({ defects, selectedId, onSelect }: DefectMapProps) {
  const selected = useMemo(() => defects.find((d) => d.id === selectedId) ?? null, [defects, selectedId]);
  // Draw open, severe defects last so they sit on top.
  const ordered = useMemo(
    () =>
      [...defects].sort((a, b) => {
        const rank = (d: Defect) =>
          d.status === "resolved" ? 0 : { low: 1, medium: 2, high: 3, critical: 4 }[d.severity];
        return rank(a) - rank(b);
      }),
    [defects],
  );

  return (
    <div className="relative h-full w-full">
      <MapContainer center={DEFAULT_CENTER} zoom={DEFAULT_ZOOM} className="h-full w-full" worldCopyJump>
        <BaseLayers />
        <MapController defects={defects} selected={selected} />
        {ordered.map((defect) => {
          const isSelected = defect.id === selectedId;
          return (
            <CircleMarker
              key={defect.id}
              center={[defect.location.lat, defect.location.lng]}
              radius={isSelected ? 11 : 7}
              pathOptions={{
                color: isSelected ? "#111827" : "#ffffff",
                weight: isSelected ? 3 : 2,
                fillColor: markerColor(defect),
                fillOpacity: 0.95,
              }}
              eventHandlers={{ click: () => onSelect(defect) }}
            >
              <Tooltip direction="top" offset={[0, -6]}>
                <div className="text-xs">
                  <div className="font-semibold">{defect.displayName}</div>
                  <div>{locationLabel(defect)}</div>
                  <div className="text-muted-foreground">{STATUS_LABEL[defect.status]}</div>
                </div>
              </Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>
      <MapLegend />
    </div>
  );
}

function MapLegend() {
  const items = [
    ...Object.entries(SEVERITY_COLOR).map(([label, color]) => ({ label, color })),
    { label: "resolved", color: RESOLVED_COLOR },
  ];
  return (
    <div className="pointer-events-none absolute bottom-6 left-2 z-[400] rounded-md border bg-card/90 px-2.5 py-1.5 text-[11px] shadow-sm backdrop-blur">
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {items.map(({ label, color }) => (
          <span key={label} className="flex items-center gap-1 capitalize">
            <span className="h-2.5 w-2.5 rounded-full border border-white" style={{ background: color }} />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

export default DefectMap;
