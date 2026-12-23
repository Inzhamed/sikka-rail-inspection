/** Bugs found in the 2026 audit. They describe behaviour, not markup, so they must stay green through a redesign. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";
import type { DefectUpdate } from "@/lib/api/types";
import { admin, analysis, defectA, defectB, defectDetail, demoUser, page, technician } from "@/test/fixtures";
import { rememberSession, renderApp } from "@/test/render";
import { failure, server, stored, url } from "@/test/server";

const asDemo = (path: string) => {
  rememberSession(demoUser);
  return renderApp(path);
};
const panel = (name: string) => screen.findByRole("article", { name });
const noteField = async (defect: string) =>
  within(await panel(defect)).getByRole("textbox", { name: "Add a note for the team" });

describe("a defect", () => {
  it("does not keep a note typed for another defect", async () => {
    asDemo("/map?defect=defect-a");
    await userEvent.type(await noteField("Squat"), "Only about the squat");
    await userEvent.click(within(await panel("Squat")).getByRole("button", { name: "Close" }));
    await userEvent.click(await screen.findByRole("button", { name: /Rail joint/ }));
    expect(await noteField("Rail joint")).toHaveValue("");
  });

  it("sends a note to the defect it was typed for, and empties the field", async () => {
    let body: unknown;
    server.use(
      http.post(url("/defects/defect-a/notes"), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          defectDetail({ notes: [{ text: "Checked", author: "Demo visitor", createdAt: "2026-12-21T08:00:00Z" }] }),
          { status: 201 },
        );
      }),
    );
    asDemo("/map?defect=defect-a");
    await userEvent.type(await noteField("Squat"), " Checked ");
    await userEvent.click(screen.getByRole("button", { name: "Add note" }));
    expect(await screen.findByText("Checked", { selector: "p" })).toBeVisible();
    expect(body).toEqual({ text: "Checked" });
    expect(await noteField("Squat")).toHaveValue("");
  });

  it("keeps the note when it could not be sent", async () => {
    server.use(http.post(url("/defects/defect-a/notes"), () => failure(500)));
    asDemo("/map?defect=defect-a");
    await userEvent.type(await noteField("Squat"), "Checked");
    await userEvent.click(screen.getByRole("button", { name: "Add note" }));
    expect(await screen.findByText(/The note was not added/)).toBeVisible();
    expect(await noteField("Squat")).toHaveValue("Checked");
  });

  it("is not set back by a list that was requested before the change", async () => {
    let answerOldPoll: () => void = () => undefined;
    let polls = 0;
    server.use(
      http.get(url("/defects"), async () => {
        polls += 1;
        if (polls === 1) return HttpResponse.json(page(defectA, defectB));
        if (polls > 2) return HttpResponse.json(page({ ...defectA, status: "scheduled" }, defectB));
        await new Promise<void>((resolve) => (answerOldPoll = resolve));
        return HttpResponse.json(page(defectA, defectB));
      }),
      http.patch(url("/defects/defect-a"), async ({ request }) =>
        HttpResponse.json(defectDetail((await request.json()) as DefectUpdate as object)),
      ),
    );
    const { services } = asDemo("/map?defect=defect-a");
    const schedule = await screen.findByRole("button", { name: "Schedule repair" });
    void services.queryClient.refetchQueries({ queryKey: ["defects", "list"] });
    await waitFor(() => expect(polls).toBe(2));

    await userEvent.click(schedule);
    await screen.findByRole("button", { name: "Start repair" });
    answerOldPoll();
    await waitFor(() => expect(polls).toBe(3));
    const status = () =>
      services.queryClient.getQueriesData<typeof defectA & { items: (typeof defectA)[] }>({
        queryKey: ["defects", "list"],
      })[0][1]!.items[0].status;
    await waitFor(() => expect(status()).toBe("scheduled"));
  });

  describe("that a colleague changed in the meantime", () => {
    const isEqual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    /** The server's side of it: refuses a change when what the person saw is not what it has. */
    const colleagueChanges = (changes: object) => {
      let current = defectDetail();
      const received: DefectUpdate[] = [];
      server.use(
        http.get(url("/defects/defect-a"), () => HttpResponse.json(current)),
        http.patch(url("/defects/defect-a"), async ({ request }) => {
          const { seen, ...wanted } = (await request.json()) as DefectUpdate;
          received.push({ seen, ...wanted });
          const isOld = Object.entries(seen).some(
            ([key, value]) => !isEqual(current[key as keyof typeof current], value),
          );
          if (isOld) return failure(409, "This defect has just been changed, please reload it");
          current = { ...current, ...(wanted as object) };
          return HttpResponse.json(current);
        }),
      );
      return { received, happen: () => (current = { ...current, ...changes }), now: () => current };
    };
    const notice = () => screen.findByText(/Someone else changed this while you had it open/);

    it("keeps their status, and shows it", async () => {
      const colleague = colleagueChanges({ status: "in-progress" });
      asDemo("/map?defect=defect-a");
      const schedule = await screen.findByRole("button", { name: "Schedule repair" });
      colleague.happen();
      await userEvent.click(schedule);
      expect(await notice()).toBeVisible();
      expect(colleague.received).toEqual([{ status: "scheduled", seen: { status: "pending" } }]);
      expect(colleague.now().status).toBe("in-progress");
      await waitFor(() => expect(screen.queryByRole("button", { name: "Schedule repair" })).not.toBeInTheDocument());
    });

    it("keeps their team, also when the panel is closed afterwards", async () => {
      const colleague = colleagueChanges({ assignedTo: "Team A" });
      asDemo("/map?defect=defect-a");
      const team = within(await panel("Squat")).getByRole("textbox", { name: "Team" });
      await userEvent.type(team, "Team B");
      colleague.happen();
      await userEvent.tab();
      expect(await notice()).toBeVisible();
      await waitFor(() => expect(team).toHaveValue("Team A"));
      await userEvent.click(within(await panel("Squat")).getByRole("button", { name: "Close" }));
      expect(colleague.received).toHaveLength(1);
      expect(colleague.now().assignedTo).toBe("Team A");
    });

    it("keeps their place, and shows it before it can be corrected again", async () => {
      const theirs = { lat: 35.69, lng: -0.64, trackId: "Line 9", kmMarker: null };
      const colleague = colleagueChanges({ location: theirs });
      asDemo("/map?defect=defect-a");
      await userEvent.click(await screen.findByRole("button", { name: "Correct the place" }));
      const latitude = await screen.findByLabelText("Latitude");
      await userEvent.clear(latitude);
      await userEvent.type(latitude, "36.5");
      colleague.happen();
      await userEvent.click(screen.getByRole("button", { name: "Save place" }));
      expect(await notice()).toBeVisible();
      expect(colleague.now().location).toEqual(theirs);
      expect(await screen.findByText("35.69000, -0.64000")).toBeVisible();

      await userEvent.click(screen.getByRole("button", { name: "Correct the place" }));
      expect(screen.queryByText(/Someone else changed this/)).not.toBeInTheDocument();
      expect(screen.getByLabelText("Latitude")).toHaveValue("35.69");
      await userEvent.type(screen.getByLabelText("Latitude"), "5");
      await userEvent.click(screen.getByRole("button", { name: "Save place" }));
      await waitFor(() => expect(colleague.now().location.lat).toBe(35.695));
    });

    it("lets the same person change the team twice", async () => {
      const colleague = colleagueChanges({});
      asDemo("/map?defect=defect-a");
      const team = within(await panel("Squat")).getByRole("textbox", { name: "Team" });
      await userEvent.type(team, "Team B{Enter}");
      await userEvent.type(team, "2{Enter}");
      await waitFor(() => expect(colleague.now().assignedTo).toBe("Team B2"));
      expect(colleague.received.map(({ seen }) => seen)).toEqual([{ assignedTo: null }, { assignedTo: "Team B" }]);
    });
  });

  it("that no longer exists says so and leads back to the list", async () => {
    asDemo("/map?defect=gone");
    expect(await screen.findByText(/This defect did not load. This page or record doesn't exist/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("button", { name: /Rail joint/ })).toBeVisible();
  });

  it("can not be changed when it is a sample record", async () => {
    server.use(http.get(url("/defects/defect-a"), () => HttpResponse.json(defectDetail({ canEdit: false }))));
    asDemo("/map?defect=defect-a");
    await panel("Squat");
    expect(screen.queryByRole("button", { name: "Schedule repair" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add note" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Correct the place" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark as false alarm" })).not.toBeInTheDocument();
  });
});

describe("a failed request is not an empty list", () => {
  it.each([
    ["/defects", "/defects", "The defects did not load.", "No defects yet."],
    ["/map", "/defects", "The defects did not load.", "No open defects."],
    ["/reports", "/reports", "The reports did not load.", "No reports yet."],
  ])("on %s", async (path, endpoint, problem, empty) => {
    server.use(http.get(url(endpoint), () => failure(500)));
    asDemo(path);
    expect(await screen.findByText(new RegExp(problem))).toBeVisible();
    expect(screen.queryByText(new RegExp(empty))).not.toBeInTheDocument();
  });

  it("on /users", async () => {
    server.use(
      http.get(url("/auth/me"), () => HttpResponse.json(admin)),
      http.get(url("/users"), () => failure(500)),
    );
    rememberSession(admin);
    renderApp("/users");
    expect(await screen.findByText(/The users did not load/)).toBeVisible();
  });
});

describe("inspecting", () => {
  const chooseFile = (file: File) =>
    screen.findByLabelText("Choose a file").then((input) => userEvent.upload(input, file));
  const photo = new File(["x"], "rail.jpg", { type: "image/jpeg" });

  it("shows the stored result of a sample without the server", async () => {
    asDemo("/inspect?sample=joint-1");
    expect(await screen.findByRole("heading", { name: "Rail joint found" })).toBeVisible();
    expect(screen.getByText(/Stored result/)).toBeVisible();
  });

  it("reports a sample photo that can not be downloaded", async () => {
    server.use(
      http.get(stored(":photo"), ({ params }) => (params.photo === "manifest.json" ? undefined : failure(404))),
    );
    asDemo("/inspect?sample=squats-1");
    await userEvent.click(await screen.findByRole("button", { name: "Inspect again" }));
    expect(await screen.findByText(/The photo was not inspected/)).toBeVisible();
  });

  it("keeps the photo and says how long to wait after a 429", async () => {
    server.use(http.post(url("/analyses"), () => failure(429, "Too many", { "Retry-After": "720" })));
    asDemo("/inspect");
    await chooseFile(photo);
    expect(await screen.findByText(/Try again in 12 minutes/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry" })).toBeDisabled();
    expect(screen.getByRole("img", { name: /Rail photo/ })).toBeInTheDocument();
  });

  it("refuses a file that is too large before sending it", async () => {
    let sent = false;
    server.use(
      http.post(url("/analyses"), () => {
        sent = true;
        return HttpResponse.json(analysis, { status: 201 });
      }),
    );
    asDemo("/inspect");
    await chooseFile(new File([new Uint8Array(11 * 1024 * 1024)], "big.jpg", { type: "image/jpeg" }));
    expect(await screen.findByText("This photo is over 10 MB. Choose a smaller one.")).toBeVisible();
    expect(sent).toBe(false);
  });

  it("inspects a stored sample again before saving it, then opens the defect", async () => {
    let saved: unknown;
    server.use(
      http.post(url("/defects"), async ({ request }) => {
        saved = await request.json();
        return HttpResponse.json(defectA, { status: 201 });
      }),
    );
    asDemo("/inspect?sample=squats-1");
    await userEvent.click(await screen.findByRole("button", { name: "Save defect" }));
    await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/map?defect=defect-a"));
    expect(saved).toMatchObject({ analysisId: "analysis-1", location: { trackId: "Line 1", kmMarker: 280.1 } });
  });
});

describe("a report", () => {
  it("does not fill the title in again after it was cleared", async () => {
    asDemo("/reports?defect=defect-a");
    const title = await screen.findByRole("textbox", { name: "Title" });
    expect(title).toHaveValue("Squat repair, Line 1, km 280.1");
    await userEvent.clear(title);
    expect(title).toHaveValue("");
    await userEvent.type(title, "Mine");
    expect(title).toHaveValue("Mine");
  });
});

describe("the map", () => {
  it("keeps Leaflet's layers below menus, drawers and toasts", async () => {
    asDemo("/map");
    // Without its own stacking context, Leaflet's z-index of up to 1000 competes with the whole page.
    expect((await screen.findByRole("region", { name: /Map of defects/ })).className).toContain("map-frame");
    expect(readFileSync("src/styles/map.css", "utf8")).toMatch(/\.map-frame \{[^}]*isolation: isolate/);
  });
});

describe("every page passes axe", () => {
  it.each(["/", "/login"])("%s, signed out", async (path) => {
    const { container } = renderApp(path);
    await screen.findByRole("heading", { level: 1 });
    expect(await axe(container)).toHaveNoViolations();
  });

  it.each([
    ["/inspect?sample=squats-1", "Squat found"],
    ["/map", "Map"],
    ["/map?defect=defect-a", "Notes"],
    ["/defects", "Defects"],
    ["/reports?defect=defect-a", "Recent reports"],
  ])("%s", async (path, ready) => {
    const { container } = asDemo(path);
    await screen.findByRole("heading", { name: ready });
    expect(await axe(container)).toHaveNoViolations();
  });

  it.each(["/users", "/settings"])("%s, as an admin", async (path) => {
    server.use(
      http.get(url("/auth/me"), () => HttpResponse.json(admin)),
      http.get(url("/users"), () => HttpResponse.json([admin, technician])),
    );
    rememberSession(admin);
    const { container } = renderApp(path);
    await screen.findByRole("heading", { level: 1 });
    expect(await axe(container)).toHaveNoViolations();
  });
});
