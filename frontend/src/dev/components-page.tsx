/** Every shared component in every state, at /dev/components. Development only: production has no such page. */
import { useState, type ReactNode } from "react";
import type { Resource } from "@/app/resource";
import { useTheme } from "@/app/theme";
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
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api/error";
import { sampleUrl } from "@/lib/images";
import { MARKS, SEVERITIES, STATUSES, severityMarkSvg, type MarkKey } from "@/lib/severity";
import { framesFromSamples } from "@/lib/strip-frames";
import { detections, samples } from "@/test/fixtures";

const frames = framesFromSamples(samples, (title) => `Inspect the test photo: ${title}`);
const marks = Object.keys(MARKS) as MarkKey[];
const square = [640, 640] as const;

const tooMany = new ApiError({ kind: "http", status: 429, retryAfter: 90 });
const noNetwork = new ApiError({ kind: "network" });

const resource = (changes: Partial<Resource<string[]>>): Resource<string[]> => ({
  state: "loading",
  data: undefined,
  error: null,
  isStored: false,
  retry: () => undefined,
  ...changes,
});

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t pt-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const TextSizes = () => (
  <div className="space-y-2">
    <p className="text-hero font-semibold">Find rail damage</p>
    <p className="text-3xl font-semibold">36/40 Results</p>
    <p className="text-2xl font-semibold">26/30 Squat found</p>
    <p className="text-xl font-semibold">20/26 Where was it?</p>
    <p className="text-lg">17/26 Une photo prise près de Sétif, à Béjaïa ou à Boû Saâda. Œuvre, garçon, «vérifiée».</p>
    <p>15/22 The rail was found, cropped out and turned upright. 0123456789</p>
    <p className="text-sm text-muted-foreground">13/18 Detected 2 days ago</p>
  </div>
);

export default function ComponentsPage() {
  const { resolvedTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selected, setSelected] = useState("joint-1");
  const [pass, setPass] = useState(0);

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-6xl space-y-10 p-6">
      <PageHeader title="Components" description={`Shared pieces, ${resolvedTheme} theme`} actions={<ThemeToggle />} />

      <Block title="Nameplate">
        <div className="flex flex-wrap items-end gap-6">
          <Nameplate className="h-32" />
          <Nameplate className="h-16" />
          <Nameplate />
          <Nameplate className="h-8" />
        </div>
      </Block>

      <Block title="Type">
        <TextSizes />
      </Block>

      <Block title="SeverityMark, SeverityLabel, StatusTrack">
        {[14, 20, 40].map((size) => (
          <div key={size} className="flex flex-wrap items-center gap-5">
            {marks.map((mark) => (
              <SeverityMark key={mark} mark={mark} size={size} />
            ))}
            <span className="w-6" />
            {marks.map((mark) => (
              <SeverityMark key={mark} mark={mark} size={size} outlined />
            ))}
          </div>
        ))}
        <div className="flex flex-wrap gap-5 bg-map-ground p-4">
          {marks.map((mark) => (
            <span key={mark} dangerouslySetInnerHTML={{ __html: severityMarkSvg(mark) }} />
          ))}
        </div>
        <div className="flex flex-wrap gap-6">
          {SEVERITIES.map((severity) => (
            <SeverityLabel key={severity} severity={severity} />
          ))}
        </div>
        <div className="flex flex-wrap gap-6">
          {STATUSES.map((status) => (
            <StatusTrack key={status} status={status} />
          ))}
        </div>
      </Block>

      <Block title="RailStrip">
        <RailStrip
          key={pass}
          frames={frames}
          label="Test photos"
          onSelect={setSelected}
          selectedId={selected}
          className="h-56"
        />
        <Button variant="outline" onClick={() => setPass(pass + 1)}>
          Play again
        </Button>
      </Block>

      <Block title="DetectionFigure">
        <div className="grid gap-4 md:grid-cols-3">
          <DetectionFigure
            src={sampleUrl("squats-1.jpg")}
            alt="Rail photo. Squat."
            imageSize={square}
            detections={[detections.squat]}
            zoomable
          />
          <DetectionFigure
            src={sampleUrl("squats-1.jpg")}
            alt="Rail photo. Squat, close-up."
            imageSize={square}
            detections={[detections.squat]}
            view="closeup"
          />
          <DetectionFigure
            src={sampleUrl("ssquats-2.jpg")}
            alt="Rail photo. Several findings."
            imageSize={square}
            detections={[
              detections.cluster,
              { ...detections.joint, box: [0.12, 0.11, 0.6, 0.2] },
              { ...detections.squat, severity: "critical", box: [0.7, 0.8, 0.98, 0.99] },
            ]}
          />
          <DetectionFigure
            src={sampleUrl("field-1.jpg")}
            alt="Field photo. Rail joint."
            imageSize={square}
            detections={samples[6].result.detections}
            railBox={samples[6].result.railBox}
          />
          <DetectionFigure src={sampleUrl("joint-1.jpg")} alt="Rail photo" imageSize={square} busy />
          <DetectionFigure src={sampleUrl("missing.jpg")} alt="Rail photo" imageSize={square} />
        </div>
      </Block>

      <Block title="InlineNotice, ErrorNotice">
        <InlineNotice onDismiss={() => undefined}>The server is starting. This can take a minute.</InlineNotice>
        <ErrorNotice error={noNetwork} action="addNote" onRetry={() => undefined} />
        <ErrorNotice error={tooMany} action="inspect" onRetry={() => undefined} />
      </Block>

      <Block title="QueryState">
        <div className="grid gap-6 md:grid-cols-2">
          <QueryState resource={resource({})} action="loadDefects">
            {() => null}
          </QueryState>
          <QueryState resource={resource({ state: "waking" })} action="loadDefects">
            {() => null}
          </QueryState>
          <QueryState resource={resource({ state: "error", error: noNetwork })} action="loadDefects">
            {() => null}
          </QueryState>
          <QueryState
            resource={resource({ state: "ready", data: [] })}
            action="loadDefects"
            isEmpty={(items) => items.length === 0}
            empty={<EmptyState action={<Button variant="outline">Clear filters</Button>}>No defects match.</EmptyState>}
          >
            {() => null}
          </QueryState>
        </div>
      </Block>

      <Block title="Buttons and fields">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg">Inspect a rail photo</Button>
          <Button>Save defect</Button>
          <Button variant="outline">Export CSV</Button>
          <Button variant="ghost">Mark as read</Button>
          <Button variant="link">Clear filters</Button>
          <Button variant="destructive">Delete defect</Button>
          <Button disabled>Save defect</Button>
          <Input aria-label="Search" placeholder="Line, team or type" className="w-56" />
        </div>
      </Block>

      <Block title="Drawer">
        <Button variant="outline" onClick={() => setDrawerOpen(true)}>
          Open the drawer
        </Button>
        <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} title="Squat" description="Line 1, km 280.1">
          <SeverityLabel severity="high" />
        </Drawer>
      </Block>
    </main>
  );
}
