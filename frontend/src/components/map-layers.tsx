import "@/styles/map.css";
import { useQuery } from "@tanstack/react-query";
import type { GeoJsonObject } from "geojson";
import { useEffect } from "react";
import { GeoJSON, TileLayer, useMap } from "react-leaflet";
import { queryKeys } from "@/lib/query-keys";

/** Main and branch lines, simplified from OpenStreetMap (backend/scripts/simplify_rail_network.py). */
function RailNetwork() {
  const { data } = useQuery({
    queryKey: queryKeys.railNetwork,
    queryFn: async ({ signal }): Promise<GeoJsonObject> => {
      const response = await fetch(`${import.meta.env.BASE_URL}rail-network.geojson`, { signal });
      if (!response.ok) throw new Error(`rail-network.geojson: HTTP ${response.status}`);
      return response.json();
    },
    staleTime: Infinity,
  });
  if (!data) return null;
  return (
    <GeoJSON
      data={data}
      interactive={false}
      style={(feature) => {
        const main = feature?.properties?.usage === "main";
        return { color: "rgb(var(--muted-foreground))", weight: main ? 2 : 1.25, dashArray: main ? undefined : "4 4" };
      }}
    />
  );
}

/** Leaflet measures its container once; measure again whenever the layout changes it. */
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
  return (
    <>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
      />
      <RailNetwork />
      <AutoResize />
    </>
  );
}
