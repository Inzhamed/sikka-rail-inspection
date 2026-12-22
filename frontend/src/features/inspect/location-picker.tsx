import { useQueryClient } from "@tanstack/react-query";
import type { GeoJsonObject } from "geojson";
import L from "leaflet";
import { LocateFixed } from "lucide-react";
import { useEffect, useState } from "react";
import { MapContainer, Marker, useMap, useMapEvents } from "react-leaflet";
import { InlineNotice } from "@/components/inline-notice";
import { BaseLayers } from "@/components/map-layers";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";
import { snapToNetwork, type LatLng } from "@/features/inspect/snap";
import { strings } from "@/features/inspect/strings";
import { DEFAULT_CENTER, DEFAULT_ZOOM } from "@/lib/map-view";
import { queryKeys } from "@/lib/query-keys";

const PIN = L.divIcon({
  className: "severity-marker",
  iconSize: [22, 22],
  html: '<span style="display:block;height:100%;border:3px solid #fff;border-radius:50%;background:rgb(var(--primary));box-shadow:0 0 0 1.5px rgb(var(--foreground))"></span>',
});

/** A point this close to a line was meant to be on it: 2 km, or a fingertip when that covers more on this map. */
const SNAP_KM = 2;
const SNAP_PIXELS = 14;

function ClickToPlace({ onPlace }: { onPlace: (position: LatLng, snapped: boolean) => void }) {
  const queryClient = useQueryClient();
  const map = useMapEvents({
    click: ({ latlng, containerPoint }) => {
      // Loaded by the layer that draws the lines. Without lines on the map there is nothing to snap to.
      const network = queryClient.getQueryData<GeoJsonObject>(queryKeys.railNetwork);
      const fingertip = map.containerPointToLatLng(containerPoint.add([SNAP_PIXELS, 0]));
      const maxKm = Math.max(SNAP_KM, latlng.distanceTo(fingertip) / 1000);
      const onLine = network && snapToNetwork(latlng, network, maxKm);
      const { lat, lng } = onLine ?? latlng;
      onPlace({ lat, lng }, Boolean(onLine));
    },
  });
  return null;
}

function Follow({ position }: { position: LatLng | null }) {
  const map = useMap();
  useEffect(() => {
    if (!position || map.getBounds().pad(-0.1).contains(position)) return;
    // Not animated: Leaflet throws when the page is left during a zoom, and saving leaves the page.
    map.setView(position, map.getZoom(), { animate: false });
  }, [position, map]);
  return null;
}

/** The map and the device's own position. Typing the coordinates is up to the form, and works without either. */
export function LocationPicker({ value, onChange }: { value: LatLng | null; onChange: (position: LatLng) => void }) {
  const [message, setMessage] = useState<string | null>(null);
  const [isLocating, setLocating] = useState(false);

  const locate = () => {
    const refused = () => {
      setLocating(false);
      setMessage(ui.inspect.locationDenied);
    };
    if (!navigator.geolocation) return refused();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        setMessage(null);
        onChange({ lat: coords.latitude, lng: coords.longitude });
      },
      refused,
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <div className="space-y-3">
      <div className="map-frame aspect-[5/3]" role="region" aria-label={ui.inspect.where}>
        <MapContainer
          center={value ?? DEFAULT_CENTER}
          zoom={DEFAULT_ZOOM}
          className="size-full"
          // The page has to scroll past the map. The buttons and two fingers still zoom.
          scrollWheelZoom={false}
        >
          <BaseLayers />
          <ClickToPlace
            onPlace={(position, snapped) => {
              setMessage(snapped ? strings.snapped : null);
              onChange(position);
            }}
          />
          <Follow position={value} />
          {value && <Marker position={value} icon={PIN} keyboard={false} interactive={false} alt="" />}
        </MapContainer>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="button" size="sm" variant="outline" onClick={locate} disabled={isLocating}>
          <LocateFixed aria-hidden="true" />
          {ui.inspect.useMyLocation}
        </Button>
        {message === strings.snapped && (
          <p role="status" className="text-muted-foreground">
            {message}
          </p>
        )}
      </div>
      {message === ui.inspect.locationDenied && <InlineNotice>{message}</InlineNotice>}
    </div>
  );
}
