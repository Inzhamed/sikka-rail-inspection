import { useEffect } from "react";
import { LocateFixed } from "lucide-react";
import { CircleMarker, MapContainer, useMap, useMapEvents } from "react-leaflet";
import { toast } from "sonner";
import { BaseLayers, DEFAULT_CENTER, DEFAULT_ZOOM } from "@/components/map-layers";
import { Button } from "@/components/ui/button";

export interface LatLng {
  lat: number;
  lng: number;
}

function ClickToPlace({ onChange }: { onChange: (position: LatLng) => void }) {
  useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

function Follow({ position }: { position: LatLng | null }) {
  const map = useMap();
  useEffect(() => {
    if (position && !map.getBounds().contains([position.lat, position.lng])) {
      map.flyTo([position.lat, position.lng], Math.max(map.getZoom(), 12));
    }
  }, [position, map]);
  return null;
}

export function LocationPicker({ value, onChange }: { value: LatLng | null; onChange: (position: LatLng) => void }) {
  const locate = () => {
    if (!navigator.geolocation) return toast.error("Location is not available in this browser.");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => onChange({ lat: coords.latitude, lng: coords.longitude }),
      () => toast.error("Could not get your location."),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <div className="relative h-64 overflow-hidden rounded-md border">
      <MapContainer center={DEFAULT_CENTER} zoom={DEFAULT_ZOOM} className="h-full w-full">
        <BaseLayers />
        <ClickToPlace onChange={onChange} />
        <Follow position={value} />
        {value && (
          <CircleMarker
            center={[value.lat, value.lng]}
            radius={9}
            pathOptions={{ color: "#ffffff", weight: 3, fillColor: "#4f46e5", fillOpacity: 1 }}
          />
        )}
      </MapContainer>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="absolute right-2 top-2 z-[400] h-8 shadow"
        onClick={locate}
      >
        <LocateFixed className="mr-1 h-4 w-4" />
        My location
      </Button>
      {!value && (
        <div className="pointer-events-none absolute inset-x-0 bottom-2 z-[400] mx-auto w-fit rounded-md bg-card/90 px-3 py-1 text-xs shadow">
          Click on the map where the photo was taken
        </div>
      )}
    </div>
  );
}
