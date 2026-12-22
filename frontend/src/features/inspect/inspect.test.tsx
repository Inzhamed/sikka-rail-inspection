import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";
import { MAX_SIDE, smallerSize } from "@/features/inspect/prepare-photo";
import { snapToNetwork } from "@/features/inspect/snap";
import type { Analysis } from "@/lib/api/types";
import { analysis, defectA, demoUser, detections } from "@/test/fixtures";
import { rememberSession, renderApp } from "@/test/render";
import { asleep, failure, server, url } from "@/test/server";

const open = (path: string) => {
  rememberSession(demoUser);
  return renderApp(path);
};
const photo = (name = "rail.jpg", type = "image/jpeg") => new File(["x"], name, { type });
const choose = async (file: File) =>
  userEvent.upload(await screen.findByLabelText(/^(Choose a file|Change photo)$/, { selector: "input" }), file, {
    applyAccept: false,
  });
const verdict = (name: string) => screen.findByRole("heading", { level: 2, name });
const answer = (changes: Partial<Analysis>) =>
  http.post(url("/analyses"), () => HttpResponse.json({ ...analysis, ...changes }, { status: 201 }));
const type = async (label: string, text: string) => {
  const field = screen.getByLabelText(label);
  await userEvent.clear(field);
  await userEvent.type(field, text);
};

describe("the verdict", () => {
  it("takes the focus when a result arrives, and leaves it on the title when the page opens with one", async () => {
    open("/inspect?sample=joint-1");
    expect(await verdict("Rail joint found")).not.toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Inspect the test photo: Healthy rail" }));
    expect(await verdict("No damage found in this photo")).toHaveFocus();
    await choose(photo());
    await waitFor(async () => expect(await verdict("Squat found")).toHaveFocus());
  });

  it("offers to save damage and joints, and nothing else", async () => {
    open("/inspect?sample=joint-1");
    expect(await screen.findByRole("button", { name: "Save joint" })).toBeVisible();
    expect(screen.getByText(/^Monitor\./)).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Inspect the test photo: Healthy rail" }));
    await verdict("No damage found in this photo");
    expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument();

    server.use(answer({ verdict: "nothing_found", primary: null, detections: [] }));
    await choose(photo());
    await verdict("No rail surface recognised");
    expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument();
  });

  it("lists several findings, and shows the chosen one close up", async () => {
    server.use(answer({ detections: [detections.squat, detections.joint] }));
    open("/inspect");
    await choose(photo());
    const list = await screen.findByRole("list", { name: "Findings in this photo" });
    const [first, second] = within(list).getAllByRole("button");
    expect(first).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(second);
    expect(second).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Close-up" })).toHaveAttribute("aria-pressed", "true");
  });

  it("explains itself, and can be repeated with another rail crop", async () => {
    let railCrop: FormDataEntryValue | null = null;
    server.use(
      http.post(url("/analyses"), async ({ request }) => {
        railCrop = (await request.formData()).get("railCrop");
        return HttpResponse.json(analysis, { status: 201 });
      }),
    );
    const { container } = open("/inspect");
    await choose(photo());
    await verdict("Squat found");
    const details = container.querySelector("details")!;
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    expect(await screen.findByText(/Results under 25% are not shown/)).toBeVisible();
    expect(screen.getByText("52 ms on the server")).toBeVisible();
    await userEvent.click(screen.getByRole("radio", { name: /Always/ }));
    await userEvent.click(screen.getByRole("button", { name: "Inspect again" }));
    await waitFor(() => expect(railCrop).toBe("always"));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("a photo", () => {
  it("that is not one is refused before it is sent", async () => {
    open("/inspect");
    await choose(photo("notes.pdf", "application/pdf"));
    expect(await screen.findByRole("alert")).toHaveTextContent("This file is not a JPG, PNG or WebP photo.");
  });

  it("can be pasted", async () => {
    open("/inspect");
    await screen.findByRole("heading", { name: "What it looks for" });
    const event = new Event("paste") as Event & { clipboardData: unknown };
    event.clipboardData = { items: [{ type: "image/png", getAsFile: () => photo("pasted.png", "image/png") }] };
    window.dispatchEvent(event);
    expect(await verdict("Squat found")).toBeVisible();
  });

  it("is not offered a pointless retry when the server can not read it", async () => {
    server.use(http.post(url("/analyses"), () => failure(415)));
    open("/inspect");
    await choose(photo());
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose another photo");
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Rail photo/ })).toBeInTheDocument();
  });

  it("waits for a server that is starting, while a stored result stays usable", async () => {
    server.use(asleep);
    open("/inspect?sample=joint-1");
    await verdict("Rail joint found");
    await userEvent.click(screen.getByRole("button", { name: "Inspect again" }));
    expect(await screen.findByText(/Your photo is next/)).toBeVisible();
    expect(await verdict("Rail joint found")).toBeVisible();
  });

  it("is made smaller only when it is larger than what the models use", () => {
    expect(smallerSize(MAX_SIDE, 1000)).toBeNull();
    expect(smallerSize(4000, 3000)).toEqual([2400, 1800]);
    expect(smallerSize(3000, 6000)).toEqual([1200, 2400]);
  });
});

describe("saving", () => {
  it("asks for a place, checks what is typed and accepts a decimal comma", async () => {
    let body: unknown;
    server.use(
      http.post(url("/defects"), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(defectA, { status: 201 });
      }),
    );
    open("/inspect");
    await choose(photo());
    await userEvent.click(await screen.findByRole("button", { name: "Save defect" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Set a location first.");
    expect(screen.getByLabelText("Latitude")).toHaveFocus();

    await type("Latitude", "136,19");
    await type("Longitude", "5,41");
    expect(screen.getByLabelText("Latitude")).toHaveAccessibleDescription("Latitude is a number from -90 to 90.");
    await type("Latitude", "36,19");
    await userEvent.click(screen.getByRole("button", { name: "Save defect" }));
    await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/map?defect=defect-a"));
    expect(body).toMatchObject({ location: { lat: 36.19, lng: 5.41, kmMarker: null }, source: "web" });
  });

  it("keeps the form when the result has expired and the photo is inspected again", async () => {
    let saves = 0;
    server.use(
      http.post(url("/defects"), () => {
        saves++;
        return failure(404);
      }),
    );
    open("/inspect");
    await choose(photo());
    await verdict("Squat found");
    await type("Latitude", "36.19");
    await type("Longitude", "5.41");
    await userEvent.click(screen.getByRole("button", { name: "Save defect" }));
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("This result is too old to save.");
    await userEvent.click(within(notice).getByRole("button", { name: "Inspect again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save defect" })).toBeEnabled());
    expect(screen.getByLabelText("Latitude")).toHaveValue("36.19");
    // The button in the notice must not submit the form it is in.
    expect(saves).toBe(1);
  });
});

describe("snapping to the rail network", () => {
  const network = {
    type: "FeatureCollection" as const,
    features: [
      {
        geometry: {
          type: "MultiLineString",
          coordinates: [
            [
              [3, 36],
              [4, 36],
            ],
          ],
        },
      },
    ],
  };

  it("moves a point to the closest place on a line", () => {
    const snapped = snapToNetwork({ lat: 36.01, lng: 3.5 }, network, 2)!;
    expect(snapped.lat).toBeCloseTo(36, 5);
    expect(snapped.lng).toBeCloseTo(3.5, 5);
  });

  it("stops at the end of a line, and leaves points that are too far away", () => {
    expect(snapToNetwork({ lat: 36, lng: 4.01 }, network, 2)!.lng).toBeCloseTo(4, 5);
    expect(snapToNetwork({ lat: 36.1, lng: 3.5 }, network, 2)).toBeNull();
  });
});
