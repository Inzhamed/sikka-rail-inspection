/** What people do on the map, defects, reports, users and settings pages. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import { PARTS } from "@/features/reports/report-parts";
import type { DefectUpdate, Report, ReportUpdate } from "@/lib/api/types";
import { admin, defectA, defectB, defectDetail, demoUser, detections, page, report, technician } from "@/test/fixtures";
import { rememberSession, renderApp } from "@/test/render";
import { asleep, failure, server, url } from "@/test/server";

const resolved = defectDetail({ id: "defect-c", displayName: "Squat cluster", type: "SSquats", status: "resolved" });
const sample = defectDetail({
  id: "defect-s",
  displayName: "Squat cluster",
  type: "SSquats",
  severity: "critical",
  source: "seed",
  canEdit: false,
  location: { lat: 35.7, lng: -0.63, trackId: "", kmMarker: null },
});

const answerWith = (...defects: (typeof defectA)[]) =>
  server.use(
    http.get(url("/defects"), () => HttpResponse.json(page(...defects))),
    http.get(url("/defects/:id"), ({ params }) => {
      const defect = defects.find(({ id }) => id === params.id);
      return defect ? HttpResponse.json(defect) : failure(404);
    }),
  );
const as = (user: typeof demoUser, path: string) => {
  server.use(http.get(url("/auth/me"), () => HttpResponse.json(user)));
  rememberSession(user);
  return renderApp(path);
};
const address = () => screen.getByTestId("address").textContent;
const list = () => screen.findByRole("list", { name: "Defects on the map" });
const names = (container: HTMLElement, role: "button" | "link") =>
  within(container)
    .getAllByRole(role)
    .map((row) => row.textContent);

/** A screen of a certain width, for layouts chosen with useMediaQuery(). */
function setWidth(width: number) {
  const original = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const limit = /max-width: ([\d.]+)px/.exec(query);
    return { ...original(query), ...(limit && { matches: width <= Number(limit[1]) }) };
  });
}

describe("the map page", () => {
  it("lists open defects, worst first, and keeps resolved ones out until asked", async () => {
    answerWith(defectB, defectA, resolved, sample);
    as(demoUser, "/map");
    await screen.findByRole("button", { name: /Rail joint/ });
    const rows = names(await list(), "button");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatch(/Squat cluster.*Critical.*near Oran/);
    expect(rows[2]).toMatch(/Rail joint.*Monitor/);

    await userEvent.click(screen.getByRole("combobox", { name: "Status" }));
    await userEvent.click(await screen.findByRole("option", { name: "Open and closed" }));
    expect(names(await list(), "button")).toHaveLength(4);
  });

  it("filters by severity with the bar, which keeps counting the others", async () => {
    answerWith(defectA, defectB, sample);
    as(demoUser, "/map");
    const monitor = await screen.findByRole("button", { name: "1 Monitor" });
    await userEvent.click(monitor);
    expect(monitor).toHaveAttribute("aria-pressed", "true");
    expect(names(await list(), "button")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "1 of 3 open" })).toBeVisible();
    expect(screen.getByRole("button", { name: "1 Critical" })).toBeVisible();
    await userEvent.click(monitor);
    expect(names(await list(), "button")).toHaveLength(3);
  });

  it("does not say that there are 0 critical defects when it could not ask", async () => {
    server.use(http.get(url("/defects"), () => failure(500)));
    as(technician, "/map");
    await screen.findByText(/The defects did not load/);
    expect(screen.getByRole("button", { name: "Critical" })).toBeVisible();
  });

  it("moves the focus to the detail and back to the row, by keyboard", async () => {
    as(demoUser, "/map");
    const row = await screen.findByRole("button", { name: /Rail joint/ });
    row.focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { level: 2, name: "Rail joint" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: /Rail joint/ })).toHaveFocus());
    expect(address()).toBe("/map");
  });

  it("opens the detail in a drawer where there is no room for a panel", async () => {
    setWidth(390);
    as(demoUser, "/map");
    await userEvent.click(await screen.findByRole("button", { name: /Rail joint/ }));
    const drawer = await screen.findByRole("dialog", { name: "Finding" });
    expect(await within(drawer).findByRole("heading", { level: 2, name: "Rail joint" })).toHaveFocus();
    expect(await axe(drawer)).toHaveNoViolations();
    await userEvent.click(within(drawer).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(address()).toBe("/map"));
  });

  it("explains a sample record and offers one way on", async () => {
    answerWith(sample);
    as(demoUser, "/map?defect=defect-s");
    const detail = within(await screen.findByRole("article", { name: "Squat cluster" }));
    expect(detail.getByText(/This is a sample record/)).toBeVisible();
    expect(detail.getByRole("link", { name: "Inspect a rail photo" })).toHaveAttribute("href", "/inspect");
    expect(detail.queryByLabelText("Team")).not.toBeInTheDocument();
  });

  it("marks sample records for staff, and own records for demo visitors", async () => {
    answerWith(defectA, sample);
    const view = as(technician, "/map");
    expect(await screen.findAllByText("Sample record")).toHaveLength(1);
    view.unmount();
    as(demoUser, "/map");
    expect(await screen.findAllByText("Saved by you")).toHaveLength(1);
  });

  it("saves the planned day of a scheduled repair", async () => {
    let sent: unknown;
    const scheduled = defectDetail({ status: "scheduled" });
    answerWith(scheduled);
    server.use(
      http.patch(url("/defects/defect-a"), async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ ...scheduled, ...(sent as object) });
      }),
    );
    as(demoUser, "/map?defect=defect-a");
    await userEvent.type(await screen.findByLabelText("Planned for"), "2099-01-15");
    await userEvent.tab();
    expect(await screen.findByText("Repair planned for 15 Jan 2099")).toBeVisible();
    expect(sent).toEqual({ scheduledFor: "2099-01-15T12:00:00Z", seen: { scheduledFor: null } });
  });

  it("says in the history who changed the severity, the team and the date", async () => {
    const [found] = defectA.history;
    const change = (event: "severity" | "team" | "date", previousValue: string | null, newValue: string | null) => ({
      ...found,
      event,
      previousValue,
      newValue,
      changedBy: "Test Admin",
    });
    const history = [
      found,
      change("severity", "high", "low"),
      change("team", null, "Team A"),
      change("date", "2027-01-05T12:00:00Z", null),
    ];
    answerWith(defectDetail({ history }));
    as(demoUser, "/map?defect=defect-a");
    const entry = async (text: string) => (await screen.findByText(text)).closest("li");
    expect(await entry("from High to Monitor")).toHaveTextContent(/Severity changed.*Test Admin/);
    expect(await entry("from no team to Team A")).toHaveTextContent(/Team changed.*Test Admin/);
    expect(await entry("from 5 Jan 2027 to no date")).toHaveTextContent(/Planned date changed.*Test Admin/);
  });

  it("names the defect and the consequence before deleting", async () => {
    let deleted = false;
    server.use(
      http.delete(url("/defects/defect-a"), () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    as(admin, "/map?defect=defect-a");
    await userEvent.click(await screen.findByRole("button", { name: "Delete defect" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete this squat near Sétif?" }));
    expect(dialog.getByText(/This can't be undone/)).toBeVisible();
    expect(deleted).toBe(false);
    await userEvent.click(dialog.getByRole("button", { name: "Delete defect" }));
    await waitFor(() => expect(address()).toBe("/map"));
    expect(deleted).toBe(true);
  });
});

describe("working on a defect", () => {
  /** Answers like the server, after a moment, and remembers every change. */
  function recordPatches(defect = defectDetail()) {
    const sent: object[] = [];
    let current = defect;
    server.use(
      http.get(url("/defects/:id"), () => HttpResponse.json(current)),
      http.patch(url("/defects/:id"), async ({ request }) => {
        const { seen, ...changes } = (await request.json()) as DefectUpdate;
        expect(Object.keys(seen), "every change says what it replaces").toEqual(Object.keys(changes));
        sent.push(changes);
        await delay(30);
        current = { ...current, ...(changes as object) };
        return HttpResponse.json(current);
      }),
    );
    return sent;
  }
  const team = () => screen.findByRole("textbox", { name: "Team" });

  it("does not plan a repair for a day that is over", async () => {
    const sent = recordPatches(defectDetail({ status: "scheduled", scheduledFor: "2020-05-04T12:00:00Z" }));
    as(demoUser, "/map?defect=defect-a");
    const field = await screen.findByLabelText("Planned for");
    // A repair that is late: looking at its date is not a mistake.
    await userEvent.click(field);
    await userEvent.tab();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.change(field, { target: { value: "2099-01-15" } });
    fireEvent.change(field, { target: { value: "2021-01-15" } });
    fireEvent.blur(field);
    expect(await screen.findByRole("alert")).toHaveTextContent("Not saved. Choose today or a later day.");
    expect(field).toHaveAccessibleDescription("Not saved. Choose today or a later day.");
    expect(sent).toEqual([]);

    fireEvent.change(field, { target: { value: "2099-01-16" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.blur(field);
    await waitFor(() => expect(sent).toHaveLength(1));
  });

  it("saves a team name when the panel is closed with Escape", async () => {
    const sent = recordPatches();
    as(demoUser, "/map?defect=defect-a");
    await userEvent.type(await team(), "Team 7");
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByText("Team changed to Team 7")).toBeVisible();
    expect(sent).toEqual([{ assignedTo: "Team 7" }]);
  });

  it("says so when a team name could not be saved and the panel is already gone", async () => {
    server.use(http.patch(url("/defects/defect-a"), () => failure(500)));
    as(demoUser, "/map?defect=defect-a");
    await userEvent.type(await team(), "Team 7");
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByText(/^The change was not saved/)).toBeVisible();
  });

  it("sends a team name once for Enter and leaving the field", async () => {
    const sent = recordPatches();
    as(demoUser, "/map?defect=defect-a");
    await userEvent.type(await team(), "Team 7{Enter}");
    await userEvent.tab();
    await screen.findByText("Team changed to Team 7");
    expect(sent).toHaveLength(1);
  });

  it("keeps an unfinished note for its defect", async () => {
    as(demoUser, "/map?defect=defect-a");
    const note = () => screen.findByRole("textbox", { name: "Add a note for the team" });
    await userEvent.type(await note(), "Half a note");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await screen.findByRole("button", { name: /Squat/ }));
    expect(await note()).toHaveValue("Half a note");
  });

  it("speaks of checking a joint, from the button to the report", async () => {
    recordPatches(defectB);
    as(demoUser, "/map?defect=defect-b");
    const detail = await screen.findByRole("article", { name: "Rail joint" });
    expect(within(detail).getByRole("heading", { name: "Check" })).toBeVisible();
    await userEvent.click(within(detail).getByRole("button", { name: "Schedule check" }));
    expect(await screen.findByText("Check scheduled")).toBeVisible();
    expect(await within(detail).findByRole("button", { name: "Start check" })).toBeVisible();
    expect(detail).not.toHaveTextContent(/repair/i);

    await userEvent.click(within(detail).getByRole("link", { name: "File report" }));
    expect(await screen.findByRole("textbox", { name: "Title" })).toHaveValue("Rail joint check, Line 2");
    expect(screen.getByRole("checkbox", { name: "Mark the joint as resolved" })).toBeChecked();
  });

  it("corrects a wrong place, and does not ask the server when nothing changed", async () => {
    const sent = recordPatches();
    const { container } = as(demoUser, "/map?defect=defect-a");
    const open = () => screen.findByRole("button", { name: "Correct the place" });
    const save = () => userEvent.click(screen.getByRole("button", { name: "Save place" }));
    await userEvent.click(await open());
    expect(screen.getByRole("heading", { name: "Where is it really?" })).toHaveFocus();
    expect(screen.getByLabelText("Longitude")).toHaveValue("5.41");
    await save();
    expect(await open()).toHaveFocus();
    expect(sent).toEqual([]);

    await userEvent.click(await open());
    const latitude = screen.getByLabelText("Latitude");
    await userEvent.clear(latitude);
    await userEvent.type(latitude, "136");
    await save();
    expect(latitude).toHaveFocus();
    expect(latitude).toHaveAccessibleDescription("Latitude is a number from -90 to 90.");
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.clear(latitude);
    await userEvent.type(latitude, "35,7");
    await save();
    expect(await screen.findByText("Place corrected")).toBeVisible();
    expect(sent).toEqual([{ location: { lat: 35.7, lng: 5.41, trackId: "Line 1", kmMarker: 280.1 } }]);
    expect(await open()).toHaveFocus();
  });

  it("shows in the history where a record was before", async () => {
    const [found] = defectA.history;
    const previousLocation = { lat: 34.5, lng: 3.25, trackId: "", kmMarker: null };
    const moved = { ...found, event: "place" as const, previousLocation, changedBy: "Test Admin" };
    answerWith(defectDetail({ history: [found, moved] }));
    as(demoUser, "/map?defect=defect-a");
    const entry = (await screen.findByText("was 34.50000, 3.25000")).closest("li");
    expect(entry).toHaveTextContent(/Place corrected.*Test Admin/);
  });

  it("closes a false alarm without calling it a repair, and can reopen it", async () => {
    const sent = recordPatches();
    as(demoUser, "/map?defect=defect-a");
    await userEvent.click(await screen.findByRole("button", { name: "Mark as false alarm" }));
    expect(await screen.findByText("Marked as false alarm")).toBeVisible();
    const detail = screen.getByRole("article", { name: "Squat" });
    expect(await within(detail).findByRole("button", { name: "Reopen defect" })).toBeVisible();
    expect(within(detail).getByText("False alarm")).toBeVisible();
    expect(within(detail).queryByRole("link", { name: "File report" })).not.toBeInTheDocument();
    expect(sent).toEqual([{ status: "false-alarm" }]);
  });

  it("says that a person reported it, and draws no box the model did not make", async () => {
    const healthy = { ...detections.squat, label: "Healthy", displayName: "Healthy rail", kind: "healthy" as const };
    answerWith(defectDetail({ foundBy: "person", confidence: null, detections: [healthy], detectionIndex: null }));
    as(demoUser, "/map?defect=defect-a");
    expect(await screen.findByText(/Reported by a person. The model did not find it./)).toBeVisible();
    expect(screen.queryByText(/Model score/)).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Close-up" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Rail photo. Squat." })).toHaveAccessibleDescription("");
  });

  it("links to the other defects from the same photo, and says what deleting one keeps", async () => {
    const other = { id: "defect-b", displayName: "Squat cluster", severity: "medium", status: "scheduled" } as const;
    server.use(
      http.get(url("/defects/defect-a"), () => HttpResponse.json(defectDetail({ samePhoto: [other] }))),
      http.get(url("/defects/defect-b"), () =>
        HttpResponse.json(defectDetail({ id: "defect-b", type: "SSquats", displayName: "Squat cluster" })),
      ),
    );
    as(admin, "/map?severity=high&defect=defect-a");
    const link = await screen.findByRole("link", { name: /^Squat cluster/ });
    await userEvent.click(screen.getByRole("button", { name: "Delete defect" }));
    expect(await screen.findByText(/The photo stays, because other records use it/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Keep defect" }));

    // The filters of the map stay as they are.
    await userEvent.click(link);
    expect(await screen.findByRole("article", { name: "Squat cluster" })).toBeVisible();
    expect(screen.getByTestId("address")).toHaveTextContent("/map?severity=high&defect=defect-b");
    expect(screen.queryByText("Also in this photo")).not.toBeInTheDocument();
  });

  it("says that the photo was poor, for whoever plans the repair", async () => {
    answerWith(defectDetail({ photoProblems: ["noisy", "overexposed"] }));
    as(demoUser, "/map?defect=defect-a");
    const detail = await screen.findByRole("article", { name: "Squat" });
    expect(
      within(detail).getByText(/^The photo is grainy and overexposed\. .* The model can miss damage/),
    ).toBeVisible();
  });

  it("does not offer an admin to delete a sample record", async () => {
    answerWith(sample);
    as(admin, "/map?defect=defect-s");
    await screen.findByRole("article", { name: "Squat cluster" });
    expect(screen.queryByRole("button", { name: "Delete defect" })).not.toBeInTheDocument();
  });

  it("lets a demo visitor delete what they saved, but not a technician", async () => {
    let deleted = false;
    server.use(
      http.delete(url("/defects/defect-a"), () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    answerWith(defectDetail());
    const { unmount } = as(technician, "/map?defect=defect-a");
    await screen.findByRole("article", { name: "Squat" });
    expect(screen.queryByRole("button", { name: "Delete defect" })).not.toBeInTheDocument();
    unmount();

    as(demoUser, "/map?defect=defect-a");
    await userEvent.click(await screen.findByRole("button", { name: "Delete defect" }));
    const question = await screen.findByRole("alertdialog");
    expect(question).toHaveTextContent("This can't be undone.");
    expect(deleted).toBe(false);
    await userEvent.click(within(question).getByRole("button", { name: "Delete defect" }));
    expect(await screen.findByText("Defect deleted")).toBeVisible();
    expect(deleted).toBe(true);
  });

  it("draws the photo with the severity people chose", async () => {
    answerWith(defectDetail({ severity: "critical" }));
    as(demoUser, "/map?defect=defect-a");
    const photo = await screen.findByRole("img", { name: "Rail photo. Squat." });
    expect(photo).toHaveAccessibleDescription(/^Squat, Critical,/);
  });
});

describe("the map's address", () => {
  it("holds the filters, and keeps them while a defect is open", async () => {
    answerWith(defectA, defectB, sample);
    as(demoUser, "/map?severity=low,high&sort=newest");
    await screen.findByRole("button", { name: /Rail joint/ });
    expect(screen.getByRole("heading", { name: "2 of 3 open" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Order" })).toHaveTextContent("Newest first");
    await userEvent.click(screen.getByRole("button", { name: /Rail joint/ }));
    expect(address()).toBe("/map?severity=low%2Chigh&sort=newest&defect=defect-b");
    await userEvent.click(await screen.findByRole("button", { name: "Close" }));
    await userEvent.click(screen.getByRole("button", { name: "1 High" }));
    expect(address()).toBe("/map?severity=low&sort=newest");
  });
});

describe("the server's state", () => {
  it("is said once, and stored records stay on screen", async () => {
    server.use(asleep);
    as(demoUser, "/map");
    await screen.findByText(/The server is starting.*stored sample records/, undefined, { timeout: 4_000 });
    expect(screen.getAllByText(/stored sample records/)).toHaveLength(1);
    expect(within(await list()).getAllByRole("button")).toHaveLength(1);
  }, 10_000);

  it("does not empty the type filter, which comes from the records on screen", async () => {
    server.use(asleep);
    as(demoUser, "/defects");
    await screen.findByRole("link", { name: "Squat cluster" });
    await userEvent.click(screen.getByRole("combobox", { name: "Type" }));
    expect(await screen.findByRole("option", { name: "Squat cluster" })).toBeVisible();
  });
});

describe("the defects page", () => {
  beforeEach(() => answerWith(defectA, defectB, resolved, sample));
  const rows = () => screen.getAllByRole("row").slice(1);

  it("sorts by severity and by date, and says so to screen readers", async () => {
    as(demoUser, "/defects");
    await screen.findByRole("table");
    expect(screen.getByRole("columnheader", { name: "Found" })).toHaveAttribute("aria-sort", "descending");
    await userEvent.click(screen.getByRole("button", { name: "Severity" }));
    expect(screen.getByRole("columnheader", { name: "Severity" })).toHaveAttribute("aria-sort", "descending");
    expect(rows()[0]).toHaveTextContent("Critical");
    await userEvent.click(screen.getByRole("button", { name: "Severity" }));
    expect(rows()[0]).toHaveTextContent("Monitor");
    expect(address()).toBe("/defects?sort=severity");
  });

  it("finds a place without its accents and keeps the list in the address", async () => {
    as(demoUser, "/defects");
    await userEvent.type(await screen.findByRole("searchbox", { name: "Search" }), "bouira");
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]).toHaveTextContent("Rail joint");
    expect(address()).toBe("/defects?q=bouira");
  });

  it("opens with the list of its address, and ignores what it does not know", async () => {
    as(demoUser, "/defects?near=Oran&severity=terrible");
    await screen.findByRole("table");
    expect(rows()).toHaveLength(1);
    expect(screen.getByText("1 of 4 findings")).toBeVisible();
  });

  it("opens a defect from its row", async () => {
    as(demoUser, "/defects?near=Oran");
    await userEvent.click(await screen.findByRole("link", { name: "Squat cluster" }));
    await waitFor(() => expect(address()).toBe("/map?defect=defect-s"));
  });

  it("offers to clear filters that match nothing", async () => {
    as(demoUser, "/defects?q=nothing-like-this");
    await screen.findByText("No findings match.");
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByRole("table")).toBeVisible();
  });

  it("is a list on a phone", async () => {
    setWidth(390);
    as(demoUser, "/defects");
    await screen.findByRole("link", { name: /Rail joint/ });
    expect(names(screen.getByRole("list", { name: "Defects" }), "link")).toHaveLength(4);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("reports", () => {
  it("gives a visitor with nothing to report on one thing to do", async () => {
    answerWith(sample);
    as(demoUser, "/reports");
    expect(await screen.findByRole("link", { name: "Inspect a rail photo" })).toHaveAttribute("href", "/inspect");
    expect(screen.queryByRole("button", { name: "File report" })).not.toBeInTheDocument();
  });

  it("says that everything is closed, and not that nothing was saved", async () => {
    answerWith(defectDetail({ status: "resolved" }), defectDetail({ id: "defect-f", status: "false-alarm" }), sample);
    as(demoUser, "/reports");
    expect(await screen.findByText(/^Everything you can report on is resolved or a false alarm/)).toBeVisible();
    expect(screen.queryByText(/Inspect a photo and save what it finds first/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the defects" })).toHaveAttribute("href", "/defects");
  });

  it("says what is missing instead of refusing silently", async () => {
    as(demoUser, "/reports");
    await userEvent.click(await screen.findByRole("button", { name: "File report" }));
    expect(screen.getByText("Choose what you worked on.")).toBeVisible();
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Finding" })).toHaveFocus());
  });

  it("unfolds the details when the missing field is in there", async () => {
    as(demoUser, "/reports?defect=defect-a");
    await userEvent.click(await screen.findByRole("button", { name: "More details" }));
    await userEvent.clear(screen.getByRole("textbox", { name: "Technician or team" }));
    await userEvent.click(screen.getByRole("button", { name: "Fewer details" }));
    await userEvent.click(screen.getByRole("button", { name: "File report" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Technician or team" })).toHaveFocus());
    expect(screen.getByText("Say who did the work.")).toBeVisible();
  });

  it("files a report with the short form", async () => {
    let sent: unknown;
    server.use(
      http.post(url("/reports"), async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(report, { status: 201 });
      }),
    );
    as(demoUser, "/reports?defect=defect-a");
    await userEvent.type(await screen.findByRole("textbox", { name: "Work done" }), "Ground the rail");
    await userEvent.click(screen.getByRole("button", { name: "File report" }));
    expect(await screen.findByText("Report filed, defect marked as resolved")).toBeVisible();
    expect(sent).toMatchObject({
      defectId: "defect-a",
      title: "Squat repair, Line 1, km 280.1",
      action: "Ground the rail",
      technician: "Demo visitor",
      markResolved: true,
    });
  });

  it("shows one report as a sheet to print", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    const { container } = as(demoUser, "/reports");
    await userEvent.click(await screen.findByRole("link", { name: report.title }));
    const sheet = within(await screen.findByRole("article", { name: report.title }));
    expect(await sheet.findByText("near Sétif")).toBeVisible();
    expect(sheet.getByText(report.action)).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.click(screen.getByRole("button", { name: "Print report" }));
    expect(print).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  describe("that say something wrong", () => {
    /** A server with one report, which refuses a correction made on an old screen. */
    function serveReport() {
      let saved = report;
      const correct = ({ seenCorrections, ...changes }: ReportUpdate, changedBy: string) => {
        if (seenCorrections !== saved.corrections.length) return false;
        const previous = Object.fromEntries(
          PARTS.map((part) => [part, part in changes ? saved[part] : null]),
        ) as Report["corrections"][number]["previous"];
        const correction = { previous, changedBy, changedAt: "2026-12-21T09:00:00Z" };
        saved = { ...saved, ...(changes as Partial<Report>), corrections: [...saved.corrections, correction] };
        return true;
      };
      server.use(
        http.get(url("/reports"), () => HttpResponse.json([saved])),
        http.patch(url(`/reports/${report.id}`), async ({ request }) =>
          correct((await request.json()) as ReportUpdate, "Me")
            ? HttpResponse.json(saved)
            : HttpResponse.json({ detail: "This report has just been corrected" }, { status: 409 }),
        ),
      );
      return { now: () => saved, correct };
    }
    const open = () => screen.findByRole("button", { name: "Correct report" });
    const save = () => userEvent.click(screen.getByRole("button", { name: "Save correction" }));
    const write = async (label: string, text: string) => {
      const field = screen.getByRole("textbox", { name: label });
      await userEvent.clear(field);
      if (text) await userEvent.type(field, text);
    };

    it("can be corrected, and keep what they said", async () => {
      const { now } = serveReport();
      const { container } = as(demoUser, `/reports?report=${report.id}`);
      await userEvent.click(await open());
      expect(screen.getByRole("heading", { name: "Correct this report" })).toHaveFocus();
      expect(screen.queryByRole("article")).not.toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();

      await write("Technician or team", "");
      await save();
      const technician = screen.getByRole("textbox", { name: "Technician or team" });
      expect(technician).toHaveFocus();
      expect(technician).toHaveAccessibleDescription("Say who did the work.");
      await write("Technician or team", "Team Z");
      await write("Work done", "Replaced the rail");
      await save();

      expect(await screen.findByText("Report corrected")).toBeVisible();
      expect(await open()).toHaveFocus();
      const sheet = within(screen.getByRole("article", { name: report.title }));
      expect(sheet.getByText("Replaced the rail")).toBeVisible();
      expect(sheet.getByText(/^Corrected by Me, .*: work done, technician or team$/)).toBeVisible();
      await userEvent.click(sheet.getByText("What it said before"));
      expect(sheet.getByText(report.action)).toBeVisible();
      expect(now().corrections).toHaveLength(1);
      expect(await axe(container)).toHaveNoViolations();
    });

    it("are left alone when nothing was changed", async () => {
      const { now } = serveReport();
      as(demoUser, `/reports?report=${report.id}`);
      await userEvent.click(await open());
      await save();
      expect(await open()).toHaveFocus();
      expect(now()).toEqual(report);
    });

    it("are not corrected over a colleague without saying so", async () => {
      const { now, correct } = serveReport();
      as(demoUser, `/reports?report=${report.id}`);
      await userEvent.click(await open());
      await write("Work done", "My version");
      correct({ seenCorrections: 0, action: "Their version", technician: "Their team" }, "A colleague");
      await save();
      expect(await screen.findByRole("alert")).toHaveTextContent(/^Someone else corrected this report/);
      expect(now().action).toBe("Their version");
      expect(screen.getByRole("textbox", { name: "Work done" })).toHaveValue("My version");
      expect(screen.getByRole("textbox", { name: "Technician or team" })).toHaveValue("Their team");

      await save();
      expect(await screen.findByText("Report corrected")).toBeVisible();
      expect(now()).toMatchObject({ action: "My version", technician: "Their team" });
      expect(now().corrections[1]!.previous.action).toBe("Their version");
    });

    it("stay as they are when they belong to a sample", async () => {
      server.use(http.get(url("/reports"), () => HttpResponse.json([{ ...report, canEdit: false }])));
      as(demoUser, `/reports?report=${report.id}`);
      await screen.findByRole("button", { name: "Print report" });
      expect(screen.queryByRole("button", { name: "Correct report" })).not.toBeInTheDocument();
    });
  });
});

describe("staff accounts", () => {
  it("asks before deleting an account, and never offers to delete your own", async () => {
    server.use(http.get(url("/users"), () => HttpResponse.json([admin, technician])));
    as(admin, "/users");
    await screen.findByText(technician.email);
    expect(screen.queryByRole("button", { name: `Delete account: ${admin.name}` })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: `Delete account: ${technician.name}` }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete Test Technician's account?" }));
    expect(dialog.getByText(/They lose access immediately/)).toBeVisible();
  });

  it("warns that a new password signs the person out", async () => {
    server.use(http.get(url("/users"), () => HttpResponse.json([admin, technician])));
    as(admin, "/users");
    await userEvent.click(await screen.findByRole("button", { name: `Edit user: ${technician.name}` }));
    expect(screen.queryByText(/signs this person out/)).not.toBeInTheDocument();
    await userEvent.type(await screen.findByLabelText("New password"), "long-enough-1");
    expect(screen.getByText(/signs this person out/)).toBeVisible();
  });

  it("leads back to the sign-in page after a password change, and says why", async () => {
    as(technician, "/settings");
    await userEvent.type(await screen.findByLabelText("Current password"), "old-password-1");
    await userEvent.type(screen.getByLabelText("New password"), "new-password-1");
    await userEvent.type(screen.getByLabelText("New password again"), "new-password-1");
    server.use(
      http.post(url("/users/me/password"), () => new HttpResponse(null, { status: 204 })),
      http.get(url("/auth/me"), () => failure(401)),
    );
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText(/^Password changed. This ended all your sessions/)).toBeVisible();

    server.use(
      http.get(url("/auth/me"), () => HttpResponse.json(technician)),
      http.post(url("/auth/login"), () =>
        HttpResponse.json({ accessToken: "after", tokenType: "bearer", user: technician }),
      ),
    );
    await userEvent.type(screen.getByLabelText("Email"), technician.email);
    await userEvent.type(screen.getByLabelText("Password"), "new-password-1");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(address()).toBe("/settings"));
  });
});
