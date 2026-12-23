import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";
import { MAX_SIDE, smallerSize } from "@/features/inspect/prepare-photo";
import { snapToNetwork } from "@/lib/snap";
import type { Analysis, DefectCreate, User } from "@/lib/api/types";
import { analysis, defectA, demoUser, detections, technician } from "@/test/fixtures";
import { withExif, type CameraData } from "@/test/exif";
import { rememberSession, renderApp } from "@/test/render";
import { asleep, failure, server, url } from "@/test/server";

const open = (path: string) => {
  rememberSession(demoUser);
  return renderApp(path);
};
const photo = (name = "rail.jpg", type = "image/jpeg") => new File(["x"], name, { type });
const choose = async (file: File) =>
  userEvent.upload(
    await screen.findByLabelText(/^(Choose a file|Change photo|Use your own photo)$/, { selector: "input" }),
    file,
    {
      applyAccept: false,
    },
  );
const verdict = (name: string) => screen.findByRole("heading", { level: 2, name });
const answer = (changes: Partial<Analysis>) =>
  http.post(url("/analyses"), () => HttpResponse.json({ ...analysis, ...changes }, { status: 201 }));
/** Collects what is sent to be saved. */
const answerSave = () => {
  const saved: DefectCreate[] = [];
  server.use(
    http.post(url("/defects"), async ({ request }) => {
      saved.push((await request.json()) as DefectCreate);
      return HttpResponse.json(defectA, { status: 201 });
    }),
  );
  return saved;
};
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
    // Outside the fold: a result that was made in another way must say so.
    expect(await screen.findByText(/^Rail crop: Always\./)).toBeVisible();

    await choose(photo("next.jpg"));
    await waitFor(() => expect(railCrop).toBe("auto"));
    await waitFor(() => expect(screen.queryByText(/^Rail crop:/)).not.toBeInTheDocument());
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("damage the model missed", () => {
  const report = () => screen.findByRole("button", { name: "Report missed damage" });

  it("can be reported for a photo called healthy", async () => {
    let saved: DefectCreate | null = null;
    server.use(
      answer({
        verdict: "healthy",
        primary: null,
        detections: [{ ...detections.squat, kind: "healthy", severity: null }],
      }),
      http.post(url("/defects"), async ({ request }) => {
        saved = (await request.json()) as DefectCreate;
        return HttpResponse.json(defectA, { status: 201 });
      }),
    );
    const { container } = open("/inspect");
    await choose(photo());
    await verdict("No damage found in this photo");
    await userEvent.click(await report());
    expect(screen.getByRole("heading", { name: "What do you see?" })).toHaveFocus();
    await type("Latitude", "36.2");
    await type("Longitude", "5.4");

    // It has to be said what it is: guessing would put a wrong name on the map.
    await userEvent.click(screen.getByRole("button", { name: "Save defect" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose what you see.");
    expect(screen.getByRole("checkbox", { name: /small depression/ })).toHaveFocus();
    expect(saved).toBeNull();
    expect(await axe(container)).toHaveNoViolations();

    await userEvent.click(screen.getByRole("checkbox", { name: /^Squat cluster/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save defect" }));
    await waitFor(() => expect(saved).toMatchObject({ analysisId: "analysis-1", detections: [], missed: ["SSquats"] }));
  });

  it("is saved beside a joint, or instead of it", async () => {
    const saved = answerSave();
    open("/inspect?sample=joint-1");
    await screen.findByRole("button", { name: "Save joint" });
    await userEvent.click(await report());
    expect(screen.getByRole("heading", { name: "What else do you see?" })).toHaveFocus();
    await userEvent.click(screen.getByRole("checkbox", { name: /small depression/ }));
    expect(screen.getByRole("button", { name: "Save 2 findings" })).toBeVisible();
    await userEvent.click(screen.getByRole("checkbox", { name: /^Rail joint/ }));
    expect(screen.getByRole("button", { name: "Save defect" })).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Nothing was missed" }));
    // Nothing is left to choose, so the joint is saved as if nothing had happened.
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save joint" }));
    await waitFor(() => expect(saved).toMatchObject([{ detections: [0], missed: [] }]));
  });

  it("can be reported beside damage the model found", async () => {
    const saved = answerSave();
    open("/inspect?sample=squats-1");
    await verdict("Squat found");
    await userEvent.click(await report());
    await userEvent.click(screen.getByRole("checkbox", { name: /^Squat cluster/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save 2 defects" }));
    await waitFor(() => expect(saved).toMatchObject([{ detections: [0], missed: ["SSquats"] }]));
    expect(await screen.findByText("2 defects saved")).toBeVisible();
  });
});

describe("a photo with several findings", () => {
  const second = { ...detections.squat, box: [0.6, 0.7, 0.8, 0.9], confidence: 0.4 } as const;
  const several = answer({
    detections: [detections.cluster, detections.squat, { ...second, box: [...second.box] }],
    primary: detections.squat,
  });
  const box = (index: number) => screen.getAllByRole("checkbox")[index];

  it("saves the main one unless others are chosen, and says when two are on one spot", async () => {
    server.use(several);
    const saved = answerSave();
    const { container } = open("/inspect");
    await choose(photo());
    await screen.findByRole("group", { name: "Which ones do you want to save?" });
    expect(screen.getAllByRole("checkbox").map((item) => (item as HTMLInputElement).checked)).toEqual([
      false,
      true,
      false,
    ]);
    // The cluster lies around the squat. The third is somewhere else.
    expect(screen.getAllByText(/It may be the same thing/)).toHaveLength(1);
    expect(box(0)).toHaveAccessibleName(/It may be the same thing/);
    expect(await axe(container)).toHaveNoViolations();

    await userEvent.click(box(2));
    await type("Latitude", "36.2");
    await type("Longitude", "5.4");
    expect(screen.getByText("Each one gets its own record, with this place and this note.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Save 2 defects" }));
    await waitFor(() => expect(saved).toMatchObject([{ detections: [1, 2], missed: [] }]));
    await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/map?defect=defect-a"));
  });

  it("asks for at least one", async () => {
    server.use(several);
    const saved = answerSave();
    open("/inspect");
    await choose(photo());
    await screen.findByRole("group", { name: "Which ones do you want to save?" });
    await userEvent.click(box(1));
    await userEvent.click(screen.getByRole("button", { name: "Save defect" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose at least one to save.");
    expect(box(0)).toHaveFocus();
    expect(saved).toEqual([]);
  });

  it("keeps the choice when the same photo has to be inspected again", async () => {
    server.use(
      several,
      http.post(url("/defects"), () => failure(404)),
    );
    open("/inspect");
    await choose(photo());
    await screen.findByRole("group", { name: "Which ones do you want to save?" });
    await userEvent.click(box(2));
    await type("Latitude", "36.2");
    await type("Longitude", "5.4");
    await userEvent.click(screen.getByRole("button", { name: "Save 2 defects" }));
    const notice = await screen.findByRole("alert");
    server.use(
      http.post(url("/analyses"), () =>
        HttpResponse.json(
          { ...analysis, id: "analysis-2", detections: [detections.cluster, detections.squat, second] },
          { status: 201 },
        ),
      ),
    );
    await userEvent.click(within(notice).getByRole("button", { name: "Inspect again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save 2 defects" })).toBeEnabled());
  });
});

describe("a photo without a rail", () => {
  it("gets no result, says why, and can still be inspected", async () => {
    const sent: unknown[] = [];
    server.use(
      http.post(url("/analyses"), async ({ request }) => {
        const railCrop = (await request.formData()).get("railCrop");
        sent.push(railCrop);
        const refused = { verdict: "nothing_found", primary: null, detections: [], railDetection: "no_rail" };
        return HttpResponse.json({ ...analysis, ...(railCrop === "auto" && refused) }, { status: 201 });
      }),
    );
    const { container } = open("/inspect");
    await choose(photo());
    await verdict("No rail surface recognised");
    expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument();
    const details = container.querySelector("details")!;
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    expect(await screen.findByText(/the model did not look for damage/)).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();

    await userEvent.click(screen.getByRole("button", { name: "Look for damage anyway" }));
    await verdict("Squat found");
    expect(sent).toEqual(["auto", "always"]);
    expect(screen.queryByRole("button", { name: "Look for damage anyway" })).not.toBeInTheDocument();
    expect(screen.getByText(/^Rail crop: Always\./)).toBeVisible();
  });
});

describe("the way a rail is cropped", () => {
  const openDetails = async (container: HTMLElement) => {
    await waitFor(() => expect(container.querySelector("details")).not.toBeNull());
    const details = container.querySelector("details")!;
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    return screen.findByRole("radio", { name: /Automatic/ });
  };

  it("is automatic again for the next test photo, whose result is stored", async () => {
    const { container } = open("/inspect?sample=field-1");
    await openDetails(container);
    await userEvent.click(screen.getByRole("radio", { name: /Never/ }));
    await userEvent.click(screen.getAllByRole("button", { name: "Inspect the test photo: Rail joint" })[0]);
    expect(await openDetails(container)).toBeChecked();
    expect(screen.getByText(/close-up of the rail, so all of it was used/)).toBeVisible();
    expect(screen.queryByText(/^Rail crop:/)).not.toBeInTheDocument();
  });

  it("is given as the reason when the visitor turned it off, also for a colour photo", async () => {
    server.use(answer({ railDetection: "skipped" }));
    const { container } = open("/inspect");
    await choose(photo());
    await openDetails(container);
    await userEvent.click(screen.getByRole("radio", { name: /Never/ }));
    // Only chosen so far: the result on screen was still made with the automatic crop.
    expect(screen.getByText(/close-up of the rail/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Inspect again" }));
    expect(await screen.findByText(/The rail crop was set to Never, so the whole photo was used/)).toBeVisible();
    expect(screen.queryByText(/close-up of the rail/)).not.toBeInTheDocument();
  });
});

describe("a poor photo", () => {
  it("may show damage that is not there, so it is not sent to repair", async () => {
    server.use(answer({ photoProblems: ["noisy"] }));
    const { container } = open("/inspect");
    await choose(photo());
    await verdict("Possible squat");
    expect(screen.getByText(/^The photo is grainy\. In grainy photos the model often sees damage/)).toBeVisible();
    expect(screen.queryByText(/needs repair/i)).not.toBeInTheDocument();
    // A warning is not a refusal.
    expect(screen.getByRole("button", { name: "Save defect" })).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("may hide damage, also when it is called healthy", async () => {
    server.use(answer({ verdict: "healthy", primary: null, detections: [], photoProblems: ["blurred", "dark"] }));
    open("/inspect");
    await choose(photo());
    await verdict("No damage found in this photo");
    expect(screen.getByText(/^The photo is blurred and very dark\. The model can miss damage in it\./)).toBeVisible();
  });

  it("says nothing about a good one", async () => {
    server.use(answer({}));
    open("/inspect");
    await choose(photo());
    await verdict("Squat found");
    expect(screen.queryByText(/^The photo is /)).not.toBeInTheDocument();
  });
});

describe("an unsure result", () => {
  const joint = { ...detections.joint, confidence: 0.49 };
  const cluster = { ...detections.cluster, confidence: 0.38 };

  it("is called possible, and is not sent to repair", async () => {
    server.use(answer({ primary: cluster, detections: [cluster] }));
    open("/inspect");
    await choose(photo());
    await verdict("Possible squat cluster");
    expect(screen.getByText(/The model is unsure/)).toBeVisible();
    expect(screen.queryByText(/needs repair/i)).not.toBeInTheDocument();
  });

  it("can be a joint", async () => {
    server.use(answer({ verdict: "joint", primary: joint, detections: [joint] }));
    open("/inspect");
    await choose(photo());
    await verdict("Possible rail joint");
    expect(screen.getByText(/The model is unsure/)).toBeVisible();
  });

  it("starts under a score of 50%", async () => {
    const half = { ...cluster, confidence: 0.5 };
    server.use(answer({ primary: half, detections: [half] }));
    open("/inspect");
    await choose(photo());
    await verdict("Squat cluster found");
  });
});

describe("the page without a photo", () => {
  it("offers the test photos before the visitor's own", async () => {
    open("/inspect");
    const [test] = await screen.findAllByRole("button", { name: "Inspect the test photo: Rail joint" });
    const own = screen.getByRole("button", { name: "Choose a file" });
    expect(test.compareDocumentPosition(own) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.body).not.toHaveTextContent(/\btap a test photo/i);
  });
});

describe("a test photo", () => {
  it("has a way to the visitor's own photo beside its result", async () => {
    open("/inspect?sample=squats-1");
    await verdict("Squat found");
    expect(screen.getByRole("button", { name: "Use your own photo" })).toBeVisible();
  });

  it("takes the focus to its result also when it is on screen already", async () => {
    open("/inspect?sample=joint-1");
    await verdict("Rail joint found");
    await userEvent.click(screen.getAllByRole("button", { name: "Inspect the test photo: Rail joint" })[0]);
    expect(await verdict("Rail joint found")).toHaveFocus();
  });
});

describe("a photo", () => {
  it("that is not one is refused before it is sent", async () => {
    open("/inspect");
    await choose(photo("notes.pdf", "application/pdf"));
    expect(await screen.findByRole("alert")).toHaveTextContent("This file is not a JPG, PNG or WebP photo.");
  });

  const paste = (target: EventTarget, ...otherTypes: string[]) => {
    const event = new Event("paste", { bubbles: true }) as Event & { clipboardData: unknown };
    const types = ["image/png", ...otherTypes];
    event.clipboardData = {
      types: ["Files", ...otherTypes],
      items: types.map((type) => ({
        type,
        getAsFile: () => (type === "image/png" ? photo("pasted.png", type) : null),
      })),
    };
    target.dispatchEvent(event);
  };

  it("can be pasted", async () => {
    open("/inspect");
    await screen.findByRole("heading", { name: "What it looks for" });
    paste(document.body, "text/html");
    expect(await verdict("Squat found")).toBeVisible();
  });

  it("is not replaced by text copied from an Office app, or by anything pasted into a field", async () => {
    let sent = 0;
    server.use(
      http.post(url("/analyses"), () => {
        sent++;
        return HttpResponse.json(analysis, { status: 201 });
      }),
    );
    open("/inspect?sample=joint-1");
    await verdict("Rail joint found");
    paste(document.body, "text/plain", "text/html");
    paste(screen.getByLabelText("Note (optional)"));
    paste(screen.getByLabelText("Latitude"));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(sent).toBe(0);
    expect(await verdict("Rail joint found")).toBeVisible();
  });

  it("is not offered a pointless retry when the server can not read it", async () => {
    server.use(http.post(url("/analyses"), () => failure(415)));
    open("/inspect");
    await choose(photo());
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose another photo");
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Rail photo/ })).toBeInTheDocument();
  });

  it("stays, and can be sent again, when the upload was too slow", async () => {
    server.use(http.post(url("/analyses"), () => failure(408, "The upload was too slow"), { once: true }));
    open("/inspect");
    await choose(photo());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The photo was not inspected. The upload took too long. Your photo is still here.",
    );
    expect(screen.getByRole("img", { name: /Rail photo/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await verdict("Squat found")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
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
  it("a joint never speaks of a defect or a repair", async () => {
    server.use(http.post(url("/defects"), () => failure(500)));
    const { container } = open("/inspect?sample=joint-1");
    await userEvent.click(await screen.findByRole("button", { name: "Save joint" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The joint was not saved.");
    expect(container.querySelector("main")).not.toHaveTextContent(/defect|repair/i);
    expect(screen.getByLabelText("Note (optional)")).not.toHaveAttribute(
      "placeholder",
      expect.stringMatching(/repair/),
    );
  });

  it("a test photo says so when its upload was too slow", async () => {
    server.use(http.post(url("/analyses"), () => failure(408, "The upload was too slow")));
    open("/inspect?sample=squats-1");
    await userEvent.click(await screen.findByRole("button", { name: "Save defect" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The defect was not saved. The upload took too long.");
  });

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

describe("an inspection that is not saved", () => {
  const go = (name: string) => userEvent.click(screen.getAllByRole("link", { name })[0]);
  const leaveAndReturn = async () => {
    await go("Reports");
    await screen.findByRole("heading", { level: 1, name: "Reports" });
    await go("Inspect");
  };
  const healthy = answer({
    verdict: "healthy",
    primary: null,
    detections: [{ ...detections.squat, kind: "healthy", severity: null }],
  });

  it("is still there after leaving the page, with what was typed", async () => {
    let sent = 0;
    server.use(
      http.post(url("/analyses"), () => {
        sent++;
        return HttpResponse.json(analysis, { status: 201 });
      }),
    );
    const { container } = open("/inspect");
    await choose(photo());
    await verdict("Squat found");
    expect(screen.queryByText(/still here/)).not.toBeInTheDocument();
    await type("Latitude", "36.19");
    await type("Line (optional)", "Line 1");
    await type("Note (optional)", "Near the bridge");

    await leaveAndReturn();
    expect(await verdict("Squat found")).toBeVisible();
    expect(screen.getByText("Your last photo is still here. It is not saved.")).toBeVisible();
    expect(screen.getByLabelText("Latitude")).toHaveValue("36.19");
    expect(screen.getByLabelText("Line (optional)")).toHaveValue("Line 1");
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("Near the bridge");
    expect(sent).toBe(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("keeps the damage that a person reported", async () => {
    server.use(healthy);
    open("/inspect");
    await choose(photo());
    await userEvent.click(await screen.findByRole("button", { name: "Report missed damage" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /^Squat cluster/ }));
    await leaveAndReturn();
    expect(await screen.findByRole("checkbox", { name: /^Squat cluster/ })).toBeChecked();
  });

  it("waits for a result that was still on its way, without sending the photo again", async () => {
    let sent = 0;
    let respond = () => {};
    const ready = new Promise<void>((resolve) => (respond = resolve));
    server.use(
      http.post(url("/analyses"), async () => {
        sent++;
        await ready;
        return HttpResponse.json(analysis, { status: 201 });
      }),
    );
    open("/inspect");
    await choose(photo());
    await screen.findAllByText("Inspecting the photo");
    await leaveAndReturn();
    expect((await screen.findAllByText("Inspecting the photo"))[0]).toBeInTheDocument();
    respond();
    expect(await verdict("Squat found")).toBeVisible();
    expect(sent).toBe(1);
  });

  it("can be tried again when it failed", async () => {
    server.use(http.post(url("/analyses"), () => failure(408, "The upload was too slow"), { once: true }));
    open("/inspect");
    await choose(photo());
    await screen.findByRole("alert");
    await leaveAndReturn();
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await verdict("Squat found")).toBeVisible();
  });

  it("can be discarded", async () => {
    open("/inspect");
    await choose(photo());
    await verdict("Squat found");
    await leaveAndReturn();
    await userEvent.click(await screen.findByRole("button", { name: "Discard it" }));
    expect(await screen.findByRole("button", { name: "Choose a file" })).toBeVisible();
    await leaveAndReturn();
    expect(await screen.findByRole("button", { name: "Choose a file" })).toBeVisible();
  });

  it("is gone once it is saved", async () => {
    server.use(http.post(url("/defects"), () => HttpResponse.json(defectA, { status: 201 })));
    open("/inspect");
    await choose(photo());
    await verdict("Squat found");
    await type("Latitude", "36.19");
    await type("Longitude", "5.41");
    await userEvent.click(screen.getByRole("button", { name: "Save defect" }));
    await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/map?defect=defect-a"));
    await go("Inspect");
    expect(await screen.findByRole("button", { name: "Choose a file" })).toBeVisible();
  });

  it("is only kept for a test photo when something was done with it", async () => {
    open("/inspect?sample=joint-1");
    await verdict("Rail joint found");
    await leaveAndReturn();
    expect(await screen.findByRole("button", { name: "Choose a file" })).toBeVisible();

    await userEvent.click(screen.getAllByRole("button", { name: "Inspect the test photo: Rail joint" })[0]);
    await verdict("Rail joint found");
    await type("Note (optional)", "Loose bolt");
    await leaveAndReturn();
    expect(await verdict("Rail joint found")).toBeVisible();
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("Loose bolt");
    // Another photo is another form.
    await userEvent.click(screen.getAllByRole("button", { name: "Inspect the test photo: Squat" })[0]);
    await verdict("Squat found");
    expect(screen.queryByText(/still here/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("");
  });

  it("is not shown to the next person", async () => {
    const { services } = open("/inspect");
    await choose(photo());
    await verdict("Squat found");
    act(() => services.session.signOut());
    act(() => services.session.startDemo());
    await userEvent.click((await screen.findAllByRole("button", { name: "Use your own photo" }))[0]);
    expect(await screen.findByRole("button", { name: "Choose a file" })).toBeVisible();
    expect(screen.queryByText(/still here/)).not.toBeInTheDocument();
  });

  it("waits for someone whose session ended, and for nobody else", async () => {
    const signIn = async (user: User) => {
      server.use(
        http.post(url("/auth/login"), () => HttpResponse.json({ accessToken: "new", tokenType: "bearer", user })),
        http.get(url("/auth/me"), () => HttpResponse.json(user)),
      );
      await type("Email", "tech@example.test");
      await type("Password", "a test password");
      await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    };
    server.use(http.get(url("/auth/me"), () => HttpResponse.json(technician)));
    rememberSession(technician);
    const { services } = renderApp("/inspect");
    await choose(photo());
    await verdict("Squat found");
    const expire = () => act(async () => void (await services.session.onUnauthorized(services.session.get().token!)));

    await expire();
    await screen.findByLabelText("Password");
    await signIn(technician);
    expect(await verdict("Squat found")).toBeVisible();

    await expire();
    await screen.findByLabelText("Password");
    await signIn({ ...technician, id: "user-9" });
    expect(await screen.findByRole("button", { name: "Choose a file" })).toBeVisible();
  });

  it("makes the browser ask before the tab is closed, once something was typed", async () => {
    const isAsked = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    open("/inspect?sample=joint-1");
    await verdict("Rail joint found");
    expect(isAsked()).toBe(false);
    await type("Note (optional)", "Loose bolt");
    expect(isAsked()).toBe(true);
  });
});

describe("the place and date of a photo", () => {
  const taken = { lat: 36.19123, lng: -0.64321, takenAt: "2026:12:20 14:05:09", offset: "+01:00" };
  const fromCamera = (origin: CameraData) => new File([withExif(origin)], "rail.jpg", { type: "image/jpeg" });
  const save = async () => {
    const bodies: DefectCreate[] = [];
    server.use(
      http.post(url("/defects"), async ({ request }) => {
        bodies.push((await request.json()) as DefectCreate);
        return HttpResponse.json(defectA, { status: 201 });
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save defect" }));
    return bodies;
  };
  const dateField = () => screen.getByLabelText<HTMLInputElement>("Photo taken (optional)");

  it("fill in the form, and are saved with the defect", async () => {
    const { container } = open("/inspect");
    await choose(fromCamera(taken));
    await verdict("Squat found");
    expect(screen.getByLabelText("Latitude")).toHaveValue("36.19123");
    expect(screen.getByLabelText("Longitude")).toHaveValue("-0.64321");
    expect(screen.getByText(/This place comes from the photo/)).toBeVisible();
    expect(new Date(dateField().value).toISOString()).toBe("2026-12-20T13:05:00.000Z");
    expect(dateField()).toHaveAccessibleDescription(/^From the photo/);
    expect(await axe(container)).toHaveNoViolations();

    const bodies = await save();
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      location: { lat: 36.19123, lng: -0.64321 },
      photoTakenAt: "2026-12-20T13:05:00.000Z",
    });
  });

  it("can be corrected, and then no longer say they come from the photo", async () => {
    open("/inspect");
    await choose(fromCamera(taken));
    await verdict("Squat found");
    await type("Latitude", "36.2");
    expect(screen.queryByText(/This place comes from the photo/)).not.toBeInTheDocument();
    fireEvent.change(dateField(), { target: { value: "" } });
    expect(screen.queryByText(/^From the photo/)).not.toBeInTheDocument();
    const bodies = await save();
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ location: { lat: 36.2, lng: -0.64321 }, photoTakenAt: null });
  });

  it("are typed when the photo does not say", async () => {
    open("/inspect");
    await choose(photo());
    await verdict("Squat found");
    expect(screen.getByLabelText("Latitude")).toHaveValue("");
    expect(dateField()).toHaveValue("");
    expect(screen.getByText(/^Tap the map where you took the photo/)).toBeVisible();
    await type("Latitude", "36.19");
    await type("Longitude", "5.41");

    fireEvent.change(dateField(), { target: { value: "2099-01-01T10:00" } });
    let bodies = await save();
    expect(await screen.findByRole("alert")).toHaveTextContent("not in the future");
    expect(dateField()).toHaveFocus();
    expect(bodies).toHaveLength(0);

    fireEvent.change(dateField(), { target: { value: "2026-12-01T10:00" } });
    bodies = await save();
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0].photoTakenAt).toBe(new Date("2026-12-01T10:00").toISOString());
  });

  it("are not asked for a test photo, whose place is made up", async () => {
    open("/inspect?sample=joint-1");
    await verdict("Rail joint found");
    expect(screen.queryByLabelText("Photo taken (optional)")).not.toBeInTheDocument();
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
