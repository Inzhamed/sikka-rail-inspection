import { describe, expect, it } from "vitest";
import { readPhotoOrigin, UNKNOWN_ORIGIN } from "@/features/inspect/photo-origin";
import { withExif } from "@/test/exif";

const read = (bytes: Uint8Array<ArrayBuffer>) => readPhotoOrigin(new Blob([bytes]));
const oran = { lat: 35.69912, lng: -0.64231 };

describe("the origin of a photo", () => {
  it.each([true, false])("is read in both byte orders (little endian: %s)", async (little) => {
    const camera = { ...oran, takenAt: "2026:12:20 14:05:09", offset: "+01:00" };
    const origin = await read(withExif(camera, { little }));
    expect(origin.place!.lat).toBeCloseTo(oran.lat, 4);
    expect(origin.place!.lng).toBeCloseTo(oran.lng, 4);
    expect(origin.takenAt).toBe("2026-12-20T13:05:09.000Z");
  });

  it("knows the south and the east", async () => {
    const { place } = await read(withExif({ lat: -33.5, lng: 151.25 }));
    expect(place).toEqual({ lat: -33.5, lng: 151.25 });
  });

  it("is found behind other blocks", async () => {
    const jpeg = withExif(oran);
    const jfif = [0xff, 0xe0, 0, 6, 1, 2, 3, 4];
    const { place } = await read(new Uint8Array([...jpeg.slice(0, 2), ...jfif, ...jpeg.slice(2)]));
    expect(place).not.toBeNull();
  });

  it("is the local time when the camera does not say its time zone", async () => {
    const { takenAt } = await read(withExif({ takenAt: "2026:12:20 14:05:09" }));
    expect(takenAt).toBe(new Date(2026, 11, 20, 14, 5, 9).toISOString());
  });

  it("can be only one of the two", async () => {
    expect(await read(withExif({ takenAt: "2026:12:20 14:05:09" }))).toMatchObject({ place: null });
    expect(await read(withExif(oran))).toMatchObject({ takenAt: null });
  });

  it.each([
    ["zero and zero", withExif({ lat: 0, lng: 0 })],
    ["no side of Greenwich", withExif(oran, { sides: ["N", ""] })],
    ["an unknown side", withExif(oran, { sides: ["N", "X"] })],
    ["a latitude past the pole", withExif({ lat: 95, lng: 3 })],
    ["a division by zero", withExif({ lat: 36.01, lng: 3.01 }, { seconds: 0 })],
  ])("has no place with %s", async (_, jpeg) => {
    expect((await read(jpeg)).place).toBeNull();
  });

  it.each(["2099:01:01 10:00:00", "2000:01:01 00:00:00", "0000:00:00 00:00:00", "2026:13:45 10:00:00", "    "])(
    "has no date with %s",
    async (takenAt) => {
      expect((await read(withExif({ ...oran, takenAt }))).takenAt).toBeNull();
    },
  );

  it("is unknown for other files, and for every file that ends too early", async () => {
    expect(await read(new Uint8Array())).toEqual(UNKNOWN_ORIGIN);
    expect(await read(new TextEncoder().encode("\x89PNG not a jpeg"))).toEqual(UNKNOWN_ORIGIN);
    const whole = withExif({ ...oran, takenAt: "2026:12:20 14:05:09" });
    for (let length = 0; length < whole.length; length += 7) {
      await expect(read(whole.slice(0, length))).resolves.toBeDefined();
    }
  });

  it("does not lose the date because the place is damaged", async () => {
    const jpeg = withExif({ ...oran, takenAt: "2026:12:20 14:05:09" });
    // The link to the place leads far outside the file.
    jpeg.set([0xff, 0xff, 0xff], 2 + 10 + 8 + 2 + 12 + 8);
    expect(await read(jpeg)).toEqual({ place: null, takenAt: expect.any(String) });
  });
});
