import "@/styles/map.css";
import { useQuery } from "@tanstack/react-query";
import type { GeoJsonObject } from "geojson";
import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import { GeoJSON, Marker, Pane, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { CITIES, type City } from "@/lib/cities";
import { queryKeys } from "@/lib/query-keys";

/** From here on, streets help to find the spot. Below, they would only bury the rail lines. */
const TILES_FROM_ZOOM = 10;

/** The lines come from OpenStreetMap too, so the credit is due at every zoom. Leaflet shows equal texts once. */
const CREDIT =
  '&copy; <a class="!underline" href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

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
      attribution={CREDIT}
      interactive={false}
      style={(feature) => {
        const main = feature?.properties?.usage === "main";
        return { color: "rgb(var(--muted-foreground))", weight: main ? 2 : 1.25, opacity: main ? 0.9 : 0.6 };
      }}
    />
  );
}

const DOT = 5;
/** Where the text starts, seen from the dot. Far enough for a marker on the station not to cover the name. */
const SIDES: Record<City["side"], string> = {
  top: "bottom-3.5 left-1/2 -translate-x-1/2",
  right: "left-4 top-1/2 -translate-y-1/2",
  bottom: "left-1/2 top-3.5 -translate-x-1/2",
  left: "right-4 top-1/2 -translate-y-1/2",
};

function cityIcon({ name, side }: City) {
  return L.divIcon({
    className: "pointer-events-none",
    iconSize: [DOT, DOT],
    html:
      `<span class="block size-full bg-foreground"></span>` +
      `<span class="absolute ${SIDES[side]} whitespace-nowrap text-sm text-foreground [text-shadow:0_0_3px_rgb(var(--map-ground)),0_0_3px_rgb(var(--map-ground)),0_0_3px_rgb(var(--map-ground))]">${name}</span>`,
  });
}

/** What the empty parts of the large map are. On a phone there is no empty part large enough to say so. */
const REGIONS_FROM_ZOOM = 6;
const REGIONS: [name: string, lat: number, lng: number][] = [
  ["Mediterranean Sea", 37.35, 1.2],
  ["Sahara", 32.35, 2.6],
];
const regionIcons = REGIONS.map(([name, lat, lng]) => ({
  name,
  position: [lat, lng] as [number, number],
  icon: L.divIcon({
    className: "pointer-events-none",
    iconSize: [0, 0],
    html: `<span class="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap text-base text-muted-foreground">${name}</span>`,
  }),
}));

/** City names, for the zoom levels where there are no tiles to read them from. */
function Cities({ zoom, showRegions }: { zoom: number; showRegions: boolean }) {
  const icons = useMemo(() => CITIES.map((city) => ({ city, icon: cityIcon(city) })), []);
  return (
    // Above the lines and below the markers.
    <Pane name="cities" style={{ zIndex: 450 }}>
      {showRegions &&
        zoom >= REGIONS_FROM_ZOOM &&
        regionIcons.map(({ name, position, icon }) => (
          <Marker key={name} position={position} icon={icon} interactive={false} keyboard={false} alt="" />
        ))}
      {icons
        .filter(({ city }) => zoom >= city.from)
        .map(({ city, icon }) => (
          <Marker
            key={city.name}
            position={[city.lat, city.lng]}
            icon={icon}
            interactive={false}
            keyboard={false}
            alt=""
          />
        ))}
    </Pane>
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

interface BaseLayersProps {
  /** Names the sea and the desert. A small map would cut them off. */
  showRegions?: boolean;
}

/** What every map shows: the rail network, with city names from afar and streets from close by. */
export function BaseLayers({ showRegions = false }: BaseLayersProps) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  useEffect(() => {
    map.attributionControl?.setPrefix(false);
  }, [map]);

  return (
    <>
      {zoom >= TILES_FROM_ZOOM ? (
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution={CREDIT} maxZoom={19} />
      ) : (
        <Cities zoom={zoom} showRegions={showRegions} />
      )}
      <RailNetwork />
      <AutoResize />
    </>
  );
}
