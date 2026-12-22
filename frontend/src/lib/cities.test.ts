import { describe, expect, it } from "vitest";
import manifest from "../../public/samples/manifest.json";
import { CITIES, distanceKm, lineName, nearestCity, placeName } from "@/lib/cities";

describe("places", () => {
  it("measures distances on the globe", () => {
    // Algiers to Oran is about 350 km in a straight line.
    const [algiers, oran] = ["Algiers", "Oran"].map((name) => CITIES.find((city) => city.name === name)!);
    expect(distanceKm(algiers, oran)).toBeGreaterThan(340);
    expect(distanceKm(algiers, oran)).toBeLessThan(360);
    expect(distanceKm(algiers, algiers)).toBe(0);
  });

  it("names the nearest city, and the distance where there is none around", () => {
    expect(placeName({ lat: 36.19, lng: 5.41 })).toBe("near Sétif");
    expect(placeName({ lat: 33.9, lng: 5.9 })).toMatch(/^\d+ km from Touggourt$/);
  });

  it("agrees with the places written into the test photos by the backend script", () => {
    for (const { place, location } of manifest) expect(`near ${nearestCity(location).city.name}`).toBe(place);
  });

  it("writes the line and the kilometre only when they are known", () => {
    const at = { lat: 36, lng: 5 };
    expect(lineName({ ...at, trackId: "Line 1", kmMarker: 280.12 })).toBe("Line 1, km 280.1");
    expect(lineName({ ...at, trackId: "", kmMarker: 0 })).toBe("km 0");
    expect(lineName({ ...at, trackId: "", kmMarker: null })).toBe("");
  });

  it("lists every city once, inside Algeria", () => {
    expect(new Set(CITIES.map(({ name }) => name)).size).toBe(CITIES.length);
    for (const { lat, lng } of CITIES) {
      expect(lat).toBeGreaterThan(31);
      expect(lat).toBeLessThan(37);
      expect(lng).toBeGreaterThan(-2.5);
      expect(lng).toBeLessThan(8.5);
    }
  });
});
