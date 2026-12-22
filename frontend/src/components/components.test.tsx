import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import type { Resource } from "@/app/resource";
import { DetectionFigure } from "@/components/detection-figure";
import { Drawer } from "@/components/drawer";
import { ErrorNotice } from "@/components/error-notice";
import { InlineNotice } from "@/components/inline-notice";
import { Nameplate } from "@/components/nameplate";
import { PageHeader } from "@/components/page-header";
import { EmptyState, QueryState } from "@/components/query-state";
import { RailStrip } from "@/components/rail-strip";
import { SeverityLabel, SeverityMark } from "@/components/severity-mark";
import { StatusTrack } from "@/components/status-track";
import { ApiError } from "@/lib/api/error";
import { SEVERITIES, STATUSES } from "@/lib/severity";
import { framesFromSamples } from "@/lib/strip-frames";
import { detections, samples } from "@/test/fixtures";
import { setMedia } from "@/test/setup";

const photo = { src: "/a.jpg", alt: "Rail photo", imageSize: [640, 640] as const };

describe("small pieces", () => {
  it("have no accessibility problems", async () => {
    const { container } = render(
      <MemoryRouter>
        <main>
          <PageHeader title="Defects" description="Newest first" actions={<button>Export</button>} />
          <Nameplate />
          <Nameplate label="" />
          {SEVERITIES.map((severity) => (
            <SeverityLabel key={severity} severity={severity} />
          ))}
          <SeverityMark mark="resolved" label="Resolved" />
          {STATUSES.map((status) => (
            <StatusTrack key={status} status={status} compact />
          ))}
          <InlineNotice action={{ label: "Retry", onClick: vi.fn() }} onDismiss={vi.fn()}>
            The server is starting.
          </InlineNotice>
        </main>
      </MemoryRouter>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("gives every severity its own shape", () => {
    const { container } = render(SEVERITIES.map((severity) => <SeverityMark key={severity} mark={severity} />));
    const shapes = [...container.querySelectorAll("path")].map((path) => path.getAttribute("d"));
    expect(new Set(shapes).size).toBe(4);
  });

  it("calls low severity Monitor", () => {
    render(<SeverityLabel severity="low" />);
    expect(screen.getByText("Monitor")).toBeVisible();
  });

  it.each([
    ["pending", 0],
    ["scheduled", 1],
    ["in-progress", 2],
    ["resolved", 3],
  ] as const)("fills the track of a %s defect with %i segments", (status, filled) => {
    const { container } = render(<StatusTrack status={status} />);
    expect(container.querySelectorAll("[data-filled=true]")).toHaveLength(filled);
  });

  it("announces a problem at once and other news politely", () => {
    const { rerender } = render(<InlineNotice tone="problem">Failed</InlineNotice>);
    expect(screen.getByRole("alert")).toHaveTextContent("Failed");
    rerender(<InlineNotice>Starting</InlineNotice>);
    expect(screen.getByRole("status")).toHaveTextContent("Starting");
  });

  it("opens and closes a drawer", async () => {
    const onOpenChange = vi.fn();
    render(
      <Drawer open onOpenChange={onOpenChange} title="Squat">
        Details
      </Drawer>,
    );
    expect(await screen.findByRole("dialog", { name: "Squat" })).toHaveTextContent("Details");
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("ErrorNotice", () => {
  it("says how long to wait after a 429 and allows Retry when the wait is over", () => {
    vi.useFakeTimers();
    try {
      const error = new ApiError({ kind: "http", status: 429, retryAfter: 90 });
      render(<ErrorNotice error={error} action="inspect" onRetry={vi.fn()} />);
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The photo was not inspected. You have used all the photos allowed per hour. Try again in 2 minutes.",
      );
      expect(screen.getByRole("button", { name: "Retry" })).toBeDisabled();
      act(() => void vi.advanceTimersByTime(40_000));
      expect(screen.getByRole("alert")).toHaveTextContent("Try again in 1 minute.");
      act(() => void vi.advanceTimersByTime(51_000));
      expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
      expect(screen.getByRole("alert")).not.toHaveTextContent("Try again in");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("QueryState", () => {
  const retry = vi.fn();
  const show = (changes: Partial<Resource<string[]>>) =>
    render(
      <QueryState
        resource={{ state: "loading", data: undefined, error: null, isStored: false, retry, ...changes }}
        action="loadReports"
        isEmpty={(items) => items.length === 0}
        empty={<EmptyState>No reports yet.</EmptyState>}
      >
        {(items) => <p>{items.join()}</p>}
      </QueryState>,
    );

  it("never shows a failure as an empty list", async () => {
    show({ state: "error", error: new ApiError({ kind: "http", status: 500 }) });
    expect(screen.getByRole("alert")).toHaveTextContent("The reports did not load.");
    expect(screen.queryByText("No reports yet.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("shows loading, starting, empty and data", () => {
    const { unmount } = show({});
    expect(screen.getByText("Loading")).toBeInTheDocument();
    unmount();
    const waking = show({ state: "waking" });
    expect(screen.getByText(/server is starting/)).toBeVisible();
    waking.unmount();
    const empty = show({ state: "ready", data: [] });
    expect(screen.getByText("No reports yet.")).toBeVisible();
    empty.unmount();
    show({ state: "ready", data: ["one", "two"] });
    expect(screen.getByText("one,two")).toBeVisible();
  });
});

describe("DetectionFigure", () => {
  it("draws the boxes at their place and describes them in words", async () => {
    const { container } = render(<DetectionFigure {...photo} detections={[detections.squat]} zoomable />);
    const box = container.querySelectorAll("rect")[1];
    expect(Number(box.getAttribute("x"))).toBe(0.28);
    expect(Number(box.getAttribute("height"))).toBeCloseTo(0.18);
    expect(screen.getByRole("img", { name: "Rail photo" })).toHaveAccessibleDescription(
      "Squat, High, Model score 74%, in the centre.",
    );
    expect(screen.getByText("Squat 74%")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("enlarges the photo around the finding in a close-up", () => {
    render(<DetectionFigure {...photo} detections={[detections.squat]} view="closeup" />);
    const { width, left } = screen.getByRole("img").style;
    // The box is 0.19 wide, so the square is 0.19 * 1.8 of the photo.
    expect(parseFloat(width)).toBeCloseTo(100 / 0.342, 0);
    expect(parseFloat(left)).toBeLessThan(0);
  });

  it("tries again with the next photo after one failed", () => {
    const { rerender } = render(<DetectionFigure {...photo} />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByText("The photo did not load.")).toBeVisible();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    rerender(<DetectionFigure {...photo} src="/b.jpg" />);
    expect(screen.getByRole("img")).toHaveAttribute("src", "/b.jpg");
  });

  it("can load a failed photo again", async () => {
    render(<DetectionFigure {...photo} />);
    fireEvent.error(screen.getByRole("img"));
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.getByRole("img")).toHaveAttribute("src", "/a.jpg");
  });

  it("opens and closes the large photo", async () => {
    render(<DetectionFigure {...photo} zoomable />);
    await userEvent.click(screen.getByRole("button", { name: "Enlarge: Rail photo" }));
    const dialog = screen.getByRole("dialog", { name: "Rail photo" });
    expect(dialog).toHaveAttribute("open");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(dialog).not.toHaveAttribute("open");
  });
});

describe("RailStrip", () => {
  const frames = framesFromSamples(samples, (title) => `Inspect ${title}`);
  const strip = (props: Partial<Parameters<typeof RailStrip>[0]> = {}) =>
    render(
      <MemoryRouter>
        <RailStrip frames={frames} label="Test photos" {...props} />
      </MemoryRouter>,
    );
  const read = (container: HTMLElement) => container.querySelectorAll("[data-read=true]").length;

  it("hides the findings until the line has passed, and shows all when the visitor takes over", () => {
    const { container } = strip({ onSelect: vi.fn() });
    expect(read(container)).toBe(0);
    act(() => screen.getByRole("button", { name: "Inspect Field photo" }).focus());
    expect(read(container)).toBe(frames.length);
  });

  it("shows the final frame under reduced motion", () => {
    setMedia({ reducedMotion: true });
    const { container } = strip({ onSelect: vi.fn() });
    expect(read(container)).toBe(frames.length);
  });

  it("moves between frames with the arrow keys", async () => {
    strip({ onSelect: vi.fn(), play: false });
    const buttons = screen.getAllByRole("button");
    buttons[0].focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowLeft}");
    expect(buttons[1]).toHaveFocus();
  });

  it("selects a frame, but not at the end of a drag", async () => {
    const onSelect = vi.fn();
    strip({ onSelect, play: false });
    const frame = screen.getByRole("button", { name: "Inspect Field photo" });
    await userEvent.click(frame);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("field-1");

    fireEvent.pointerDown(frame, { pointerType: "mouse", button: 0, clientX: 200 });
    fireEvent.pointerMove(frame, { clientX: 120 });
    fireEvent.pointerUp(frame);
    fireEvent.click(frame);
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it("can be a row of links", async () => {
    const { container } = strip({ to: (id) => `/inspect?sample=${id}`, selectedId: "joint-1" });
    expect(screen.getByRole("link", { name: "Inspect Field photo" })).toHaveAttribute(
      "href",
      "/inspect?sample=field-1",
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("turns upright photos and leaves field photos as they are", () => {
    expect(frames.find(({ id }) => id === "squats-1")).toMatchObject({ turned: true, severity: "high" });
    expect(frames.find(({ id }) => id === "field-1")).toMatchObject({ turned: false });
    // The box of a healthy rail covers the whole photo and marks nothing.
    expect(frames.find(({ id }) => id === "healthy-1")?.detections).toEqual([]);
  });
});
