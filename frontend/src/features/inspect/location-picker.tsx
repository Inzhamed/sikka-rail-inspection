import L from "leaflet";
import { LocateFixed } from "lucide-react";
import { useEffect, useState } from "react";
import { MapContainer, Marker, useMap, useMapEvents } from "react-leaflet";
import { BaseLayers } from "@/components/map-layers";
import { DEFAULT_CENTER, DEFAULT_ZOOM } from "@/lib/map-view";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";

export interface LatLng {
  lat: number;
  lng: number;
}

const PIN = L.divIcon({
  className: "severity-marker",
  iconSize: [22, 22],
  html: '<span style="display:block;height:100%;border:3px solid #fff;border-radius:50%;background:rgb(var(--primary));box-shadow:0 0 0 1.5px rgb(var(--foreground))"></span>',
});

function ClickToPlace({ onChange }: { onChange: (position: LatLng) => void }) {
  useMapEvents({ click: ({ latlng }) => onChange({ lat: latlng.lat, lng: latlng.lng }) });
  return null;
}

function Follow({ position }: { position: LatLng | null }) {
  const map = useMap();
  useEffect(() => {
    if (!position || map.getBounds().pad(-0.1).contains(position)) return;
    // Not animated: Leaflet throws when the page is left during a zoom, and saving leaves the page.
    map.setView(position, Math.max(map.getZoom(), 10), { animate: false });
  }, [position, map]);
  return null;
}

export function LocationPicker({ value, onChange }: { value: LatLng | null; onChange: (position: LatLng) => void }) {
  const [denied, setDenied] = useState(false);

  const locate = () => {
    if (!navigator.geolocation) return setDenied(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setDenied(false);
        onChange({ lat: coords.latitude, lng: coords.longitude });
      },
      () => setDenied(true),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <div className="space-y-2">
      <div className="map-frame h-64" role="region" aria-label={ui.inspect.where}>
        <MapContainer center={DEFAULT_CENTER} zoom={DEFAULT_ZOOM} className="size-full">
          <BaseLayers />
          <ClickToPlace onChange={onChange} />
          <Follow position={value} />
          {value && <Marker position={value} icon={PIN} keyboard={false} alt="" />}
        </MapContainer>
      </div>
      <Button type="button" size="sm" variant="outline" onClick={locate}>
        <LocateFixed aria-hidden="true" />
        {ui.inspect.useMyLocation}
      </Button>
      {denied && <InlineNotice>{ui.inspect.locationDenied}</InlineNotice>}
    </div>
  );
}
