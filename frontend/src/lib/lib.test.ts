import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { ApiError, errorMessage } from "@/lib/api/error";
import { closeUpRegion, describePosition, overlap, placeLabels, turnClockwise } from "@/lib/boxes";
import { defectsToCsv, toCsv } from "@/lib/csv";
import { daysSince, shiftDates } from "@/lib/dates";
import { EMPTY_FILTERS, byUrgency, filterDefects, photoFindings } from "@/lib/defects";
import { imageUrl } from "@/lib/images";
import { SEVERITIES, STATUS, STATUSES, severityMarkSvg, severityRank } from "@/lib/severity";
import { fetchDemoSnapshot, fetchSamplePhoto } from "@/lib/stored";
import { PASS_DURATION, passPosition } from "@/lib/strip-pass";
import { statusStep, wordsFor } from "@/lib/words";
import { defectDetail, detections, samples } from "@/test/fixtures";
import { failure, server, stored } from "@/test/server";

describe("CSV", () => {
  it("names the nearest city and how far it is", () => {
    const [head, row] = defectsToCsv([defectDetail()]).split("\r\n");
    const cell = (name: string) => row.split(",")[head.split(",").indexOf(name)];
    expect([cell("near"), cell("near_km")]).toEqual(["Sétif", "0"]);
  });

  it("disarms text that a spreadsheet would run as a formula", () => {
    expect(toCsv([["=1+1", "+33 5", "-cmd", "@SUM(A1)", "\tx"]])).toBe("'=1+1,'+33 5,'-cmd,'@SUM(A1),'\tx");
  });

  it("keeps numbers as numbers and quotes separators", () => {
    expect(toCsv([[-0.5, null, 'a "b", c', "two\nlines"]])).toBe('-0.5,,"a ""b"", c","two\nlines"');
  });

  it("protects what people typed about a defect and leaves coordinates alone", () => {
    const defect = defectDetail({
      assignedTo: '=HYPERLINK("http://x")',
      location: { lat: -1.5, lng: 5, trackId: "=A1", kmMarker: 2 },
    });
    const [, row] = defectsToCsv([defect]).split("\r\n");
    expect(row).toContain(",-1.5,5,'=A1,2,");
    expect(row).toContain(`"'=HYPERLINK(""http://x"")"`);
  });
});

describe("dates", () => {
  it("moves every date in a record by whole days and nothing else", () => {
    const record = {
      at: "2026-12-20T08:30:00Z",
      list: [{ on: "2026-12-01T00:00:00Z" }],
      id: "2026-12",
      n: 1,
      no: null,
    };
    expect(shiftDates(record, 10)).toEqual({
      at: "2026-12-30T08:30:00.000Z",
      list: [{ on: "2026-12-11T00:00:00.000Z" }],
      id: "2026-12",
      n: 1,
      no: null,
    });
  });

  it("counts whole days and never goes back", () => {
    const anchor = "2026-12-22T00:00:00Z";
    expect(daysSince(anchor, Date.parse("2026-12-24T23:00:00Z"))).toBe(2);
    expect(daysSince(anchor, Date.parse("2026-12-20T00:00:00Z"))).toBe(0);
  });
});

describe("stored files", () => {
  it("brings the snapshot up to date", async () => {
    server.use(
      http.get(stored("demo.json"), () => {
        const anchor = new Date(Date.now() - 5 * 86_400_000).toISOString();
        return HttpResponse.json({ anchor, defects: [defectDetail({ detectedAt: anchor })], reports: [] });
      }),
    );
    const { defects } = await fetchDemoSnapshot();
    expect(Date.now() - Date.parse(defects[0].detectedAt)).toBeLessThan(60_000);
  });

  it("fails when a sample photo is missing, and does not return the error page as a photo", async () => {
    server.use(http.get(stored(":photo"), () => failure(404)));
    await expect(fetchSamplePhoto(samples[0])).rejects.toMatchObject({ status: 404 });
  });

  it("finds stored and live images", () => {
    expect(imageUrl("static:thumbs/a.webp")).toBe("/samples/thumbs/a.webp");
    expect(imageUrl("0a1b")).toMatch(/\/api\/images\/0a1b$/);
  });
});

describe("severity and status", () => {
  it("orders severities from worst to mildest", () => {
    expect([...SEVERITIES].sort((a, b) => severityRank(b) - severityRank(a))).toEqual(SEVERITIES);
  });

  it("offers only the steps the server accepts", () => {
    // Same table as TRANSITIONS in backend/app/routers/defects.py.
    const allowed = {
      pending: ["false-alarm", "in-progress", "resolved", "scheduled"],
      scheduled: ["false-alarm", "in-progress", "pending", "resolved"],
      "in-progress": ["false-alarm", "resolved", "scheduled"],
      resolved: ["pending"],
      "false-alarm": ["pending"],
    };
    for (const status of STATUSES) expect([...STATUS[status].next].sort()).toEqual(allowed[status]);
  });

  it("names each step after what it does, and says the same once it is done", () => {
    const damage = wordsFor("damage");
    expect(statusStep(damage, "pending", "scheduled")).toEqual({ action: "Schedule repair", done: "Repair scheduled" });
    expect(statusStep(damage, "in-progress", "scheduled").action).toBe("Reschedule repair");
    expect(statusStep(damage, "resolved", "pending").action).toBe("Reopen defect");
  });

  it("never speaks of repairing a joint, or of a joint as a defect", () => {
    const words = wordsFor("joint");
    for (const from of STATUSES) {
      for (const to of STATUS[from].next) {
        const { action, done } = statusStep(words, from, to);
        expect(`${action} ${done}`).not.toMatch(/repair|defect/i);
      }
    }
    expect(errorMessage(new ApiError({ kind: "timeout" }), "saveJoint")).toMatch(/^The joint was not saved\./);
  });

  it("draws the same glyph as a string for Leaflet", () => {
    const svg = severityMarkSvg("critical", { size: 24 });
    expect(svg).toContain("rgb(var(--severity-critical))");
    expect(svg.match(/<path/g)).toHaveLength(2);
    expect(severityMarkSvg("critical", { outlined: false }).match(/<path/g)).toHaveLength(1);
  });
});

describe("defects", () => {
  const open = defectDetail({ id: "1", severity: "low", detectedAt: "2026-12-03T00:00:00Z" });
  const worse = defectDetail({ id: "2", severity: "critical", status: "scheduled", assignedTo: "Équipe Sétif" });
  const done = defectDetail({
    id: "3",
    severity: "critical",
    status: "resolved",
    resolvedAt: new Date().toISOString(),
  });
  const all = [open, done, worse];

  it("sorts open and severe first", () => {
    expect([...all].sort(byUrgency).map(({ id }) => id)).toEqual(["2", "1", "3"]);
  });

  it("filters by severity, status and text without accents", () => {
    const ids = (changes: object) => filterDefects(all, { ...EMPTY_FILTERS, ...changes }).map(({ id }) => id);
    expect(ids({ severity: ["critical"], status: ["scheduled"] })).toEqual(["2"]);
    expect(ids({ search: " setif" })).toEqual(["2"]);
    expect(ids({ days: 1 })).toEqual([]);
  });

  it("draws the finding with the severity people gave the defect, and leaves the others", () => {
    const { squat, joint } = detections;
    const defect = defectDetail({ severity: "critical", detections: [joint, squat], detectionIndex: 1 });
    const shown = photoFindings(defect);
    expect(shown.focus).toBe(1);
    expect(shown.detections.map(({ severity }) => severity)).toEqual(["low", "critical"]);
  });
});

describe("boxes", () => {
  it("knows how much of the smaller of two boxes lies in the other", () => {
    expect(overlap([0, 0, 1, 1], [0.2, 0.2, 0.4, 0.4])).toBeCloseTo(1);
    expect(overlap([0, 0, 0.2, 0.2], [0.1, 0, 0.5, 0.2])).toBeCloseTo(0.5);
    expect(overlap([0, 0, 0.2, 0.2], [0.2, 0, 0.4, 0.2])).toBe(0);
  });

  it("turns a box with its photo", () => {
    // Top left corner of the photo ends up top right.
    expect(turnClockwise([0, 0, 0.1, 0.2])).toEqual([0.8, 0, 1, 0.1]);
  });

  it("frames a close-up with a 40% margin on each side", () => {
    const region = closeUpRegion([0.4, 0.45, 0.6, 0.55], [1000, 1000]);
    expect(region.width).toBeCloseTo(0.36);
    expect(region).toMatchObject({ height: region.width });
    expect(region.x).toBeCloseTo(0.32);
  });

  it("slides the close-up inside the photo at an edge", () => {
    expect(closeUpRegion([0, 0, 0.1, 0.1], [500, 500])).toMatchObject({ x: 0, y: 0 });
  });

  it("stays square on a wide photo, and shows the whole box when it is larger than the photo", () => {
    const { x, y, width, height } = closeUpRegion([0.1, 0, 0.9, 1], [1000, 500]);
    expect(width * 1000).toBeCloseTo(height * 500);
    expect(x).toBeLessThanOrEqual(0.1);
    expect(x + width).toBeGreaterThanOrEqual(0.9);
    expect(y).toBeLessThan(0);
  });

  it("says where a box is", () => {
    expect(describePosition([0, 0, 0.2, 0.2])).toBe("the top left");
    expect(describePosition([0.4, 0.4, 0.6, 0.6])).toBe("the centre");
    expect(describePosition([0, 0, 1, 1])).toBe("most of the photo");
  });

  it("keeps labels inside the frame and apart", () => {
    const frame = { width: 200, height: 100 };
    const label = { width: 80, height: 20 };
    const [above, atTheTop, below, atTheEdge] = placeLabels(frame, [
      { box: { x: 10, y: 50, width: 40, height: 40 }, label },
      { box: { x: 100, y: 0, width: 40, height: 40 }, label },
      { box: { x: 90, y: 0, width: 40, height: 40 }, label },
      { box: { x: 190, y: 95, width: 10, height: 5 }, label },
    ]);
    expect(above).toEqual({ left: 10, top: 28 });
    expect(atTheTop).toEqual({ left: 100, top: 0 });
    expect(below).toEqual({ left: 90, top: 22 });
    expect(atTheEdge.left).toBe(120);
  });
});

describe("strip pass", () => {
  const at = (share: number) => passPosition(share * PASS_DURATION, 1600, 1000);

  it("moves the line first, then the strip, then the line again", () => {
    expect(at(0)).toEqual({ scroll: 0, line: 0, read: 0 });
    expect(at(0.1)).toMatchObject({ scroll: 0, line: 160 });
    expect(at(0.5)).toMatchObject({ scroll: 420, line: 380 });
    expect(at(1)).toEqual({ scroll: 600, line: 1000, read: 1600 });
    expect(at(2)).toEqual(at(1));
  });

  it("only moves the line when everything fits on screen", () => {
    expect(passPosition(PASS_DURATION / 2, 800, 1000)).toEqual({ scroll: 0, line: 400, read: 400 });
  });
});
