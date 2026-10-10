import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import type { GeoJsonObject } from "geojson";
import { GeoJSON, TileLayer, useMap } from "react-leaflet";
import { useTheme } from "@/components/theme-provider";

/** Algeria's northern rail network. */
export const DEFAULT_CENTER: [number, number] = [35.6, 3.2];
export const DEFAULT_ZOOM = 6;

/** Main and branch lines, simplified from OpenStreetMap (backend/scripts/simplify_rail_network.py). */
function RailNetwork({ dark }: { dark: boolean }) {
  const { data } = useQuery({
    queryKey: ["rail-network"],
    queryFn: () =>
      fetch(`${import.meta.env.BASE_URL}rail-network.geojson`).then((r) => r.json() as Promise<GeoJsonObject>),
    staleTime: Infinity,
  });
  if (!data) return null;
  return (
    <GeoJSON
      key={dark ? "dark" : "light"}
      data={data}
      interactive={false}
      style={(feature) => ({
        color: dark ? "#a5b4fc" : "#4f46e5",
        weight: feature?.properties?.usage === "main" ? 2.2 : 1.4,
        opacity: dark ? 0.55 : 0.45,
        dashArray: feature?.properties?.usage === "main" ? undefined : "4 4",
      })}
    />
  );
}

/** Leaflet measures its container once; re-measure whenever the layout changes it. */
function AutoResize() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

export function BaseLayers() {
  const { resolvedTheme } = useTheme();
  // OpenStreetMap tiles; dark mode inverts the tile pane only (see index.css), not markers or rail lines.
  return (
    <>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
      />
      <RailNetwork dark={resolvedTheme === "dark"} />
      <AutoResize />
    </>
  );
}
