import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";
import { useSession } from "@/app/services";
import { DetectionFigure } from "@/components/detection-figure";
import { ErrorNotice } from "@/components/error-notice";
import { InlineNotice } from "@/components/inline-notice";
import { QueryState } from "@/components/query-state";
import { SeverityLabel, SeverityMark } from "@/components/severity-mark";
import { StatusSteps, StatusTrack } from "@/components/status-track";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, ButtonLink, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { correct } from "@/content/correct";
import { photoWarning } from "@/content/photo-problems";
import { ui } from "@/content/ui";
import { CorrectPlace } from "@/features/defects/correct-place";
import { DefectWorkflow } from "@/features/defects/defect-workflow";
import { useAddNote, useDefect, useDeleteDefect } from "@/features/defects/queries";
import { useNoteDraft } from "@/features/defects/use-note-draft";
import type { DefectDetail, DefectLocation, HistoryEntry, Severity } from "@/lib/api/types";
import { lineName, placeName } from "@/lib/cities";
import { formatDate, formatDateTime, relativeTime } from "@/lib/dates";
import { photoFindings } from "@/lib/defects";
import { imageUrl } from "@/lib/images";
import { MARKS, STATUS } from "@/lib/severity";
import { wordsFor } from "@/lib/words";

interface DefectDetailProps {
  id: string;
  onClose: () => void;
  /** Moves the focus to the heading once it is there. Not for a page that opens with a defect already chosen. */
  takeFocus?: boolean;
}

/** Everything about one defect, with loading and failure. Used in the panel beside the map and in the drawer. */
export function DefectDetailView({ id, onClose, takeFocus = false }: DefectDetailProps) {
  const resource = useDefect(id);
  return (
    <>
      {/* A link to a defect that is gone must not be a dead end. The article has its own close button. */}
      {resource.state !== "ready" && (
        <div className="space-y-4 p-4 pb-0 md:px-5">
          <Button variant="outline" size="sm" onClick={onClose}>
            {ui.common.back}
          </Button>
        </div>
      )}
      <div className={resource.state === "ready" ? undefined : "p-4 md:px-5"}>
        <QueryState resource={resource} action="loadDefect" skeleton={<DetailSkeleton />}>
          {/* The key gives every defect its own fields, so text typed for one is never sent to another. */}
          {(defect) => <Detail key={defect.id} defect={defect} onClose={onClose} takeFocus={takeFocus} />}
        </QueryState>
      </div>
    </>
  );
}

const DetailSkeleton = () => (
  <div className="space-y-4" aria-hidden="true">
    <Skeleton className="h-7 w-1/2" />
    <Skeleton className="h-64 w-full rounded-none" />
    <Skeleton className="h-16 w-full" />
  </div>
);

interface DetailProps {
  defect: DefectDetail;
  onClose: () => void;
  takeFocus: boolean;
}

function Detail({ defect, onClose, takeFocus }: DetailProps) {
  const { user } = useSession();
  const heading = useRef<HTMLHeadingElement>(null);
  const initialFocus = useRef(takeFocus);
  useEffect(() => {
    if (initialFocus.current) heading.current?.focus({ preventScroll: true });
  }, []);
  const copy = ui.classes[defect.type as keyof typeof ui.classes];
  const words = wordsFor(defect.kind);
  const warning = photoWarning(defect.photoProblems);

  return (
    <article aria-label={defect.displayName}>
      <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b bg-popover py-2.5 pl-4 pr-2 md:pl-5">
        <div className="min-w-0">
          <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
            {defect.displayName}
          </h2>
          <p className="truncate text-muted-foreground first-letter:uppercase">
            {[placeName(defect.location), lineName(defect.location)].filter(Boolean).join(", ")}
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={ui.common.close}>
          <X aria-hidden="true" />
        </Button>
      </header>

      <Photo defect={defect} />

      <Section>
        <SeverityLabel severity={defect.severity} className="font-semibold" />
        {copy && <p>{copy.explanation}</p>}
        <p className="text-sm text-muted-foreground">
          {copy && "caveat" in copy && `${copy.caveat} `}
          {defect.confidence === null ? correct.missed.noScore : `${ui.inspect.score(defect.confidence)}.`}
        </p>
        {warning && <InlineNotice className="bg-muted">{warning}</InlineNotice>}
      </Section>

      <SamePhoto defect={defect} />

      <Section title={words.defect.repair} aside={STATUS[defect.status].label}>
        <StatusSteps status={defect.status} />
        {defect.canEdit ? <DefectWorkflow defect={defect} /> : <SampleNotice />}
      </Section>

      <Notes defect={defect} />

      <Section title={ui.defect.history}>
        <ol className="space-y-2.5">
          {[...defect.history].reverse().map((entry, index, { length }) => (
            <li key={length - index} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <HistoryEvent entry={entry} />
              <span className="text-sm text-muted-foreground">
                {entry.changedBy}, {formatDateTime(entry.changedAt)}
              </span>
            </li>
          ))}
        </ol>
      </Section>

      <Facts defect={defect} />

      {/* An admin, or the demo visitor who saved it. Nobody can delete a sample record. */}
      {defect.canEdit && user?.role !== "technician" && (
        <Section>
          <DeleteDefect defect={defect} onDeleted={onClose} />
        </Section>
      )}
    </article>
  );
}

/** Each finding of a photo has its own record, so its own severity, repair and reports. */
function SamePhoto({ defect: { samePhoto } }: { defect: DefectDetail }) {
  const [params] = useSearchParams();
  if (!samePhoto.length) return null;
  const linkTo = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("defect", id);
    return `/map?${next}`;
  };
  return (
    <Section title={correct.samePhoto.title}>
      <ul className="-mx-2">
        {samePhoto.map(({ id, displayName, severity, status }) => (
          <li key={id}>
            <Link to={linkTo(id)} className="flex min-h-11 items-center gap-2 px-2 hover:bg-accent md:min-h-10">
              <SeverityMark mark={severity} size={14} />
              <span className="font-semibold">{displayName}</span>
              <span className="ml-auto text-sm text-muted-foreground">{STATUS[status].label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function HistoryEvent({ entry }: { entry: HistoryEntry }) {
  const { event, previousLocation } = entry;
  if (event === "status") return <StatusTrack status={entry.status} />;
  const detail =
    event !== "place"
      ? historyWords.change(historyValue(event, entry.previousValue), historyValue(event, entry.newValue))
      : previousLocation &&
        correct.place.was([lineName(previousLocation), coordinates(previousLocation)].filter(Boolean).join(", "));
  return (
    <span className="min-w-0 [overflow-wrap:anywhere]">
      {event === "place" ? correct.place.entry : historyWords[event]}
      {detail && <span className="block text-sm tabular-nums text-muted-foreground">{detail}</span>}
    </span>
  );
}

const historyWords = correct.history;

function historyValue(event: "severity" | "team" | "date", value: string | null): string {
  if (event === "severity") return MARKS[value as Severity].label;
  if (event === "team") return value ?? historyWords.noTeam;
  return value ? formatDate(value) : historyWords.noDate;
}

const coordinates = ({ lat, lng }: DefectLocation) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

function Section({ title, aside, children }: { title?: string; aside?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-b px-4 py-4 last:border-b-0 md:px-5">
      {title && (
        <div className="flex justify-between gap-3">
          <h3 className="font-semibold">{title}</h3>
          {aside && <p>{aside}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

function Photo({ defect }: { defect: DefectDetail }) {
  const figure = {
    src: imageUrl(defect.photoId),
    alt: ui.inspect.photoAlt(defect.displayName),
    imageSize: defect.imageSize,
    railBox: defect.railBox,
    ...photoFindings(defect),
    maxHeight: "25rem",
    zoomable: true,
    className: "mx-auto",
  };
  // A close-up is about a box, and damage that a person reported has none.
  if (defect.foundBy === "person")
    return (
      <div className="border-b bg-muted">
        <DetectionFigure {...figure} />
      </div>
    );
  return (
    <Tabs defaultValue="photo" className="relative border-b bg-muted">
      <TabsContent value="photo" className="mt-0">
        <DetectionFigure {...figure} />
      </TabsContent>
      <TabsContent value="closeup" className="mt-0">
        <DetectionFigure {...figure} view="closeup" />
      </TabsContent>
      <TabsList className="absolute bottom-2 left-2 h-11 border border-input bg-card p-0.5 md:h-10">
        {[
          ["photo", ui.inspect.viewPhoto],
          ["closeup", ui.inspect.viewCloseUp],
        ].map(([value, label]) => (
          <TabsTrigger key={value} value={value} className="h-full data-[state=active]:bg-accent">
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

/** Why nothing here can be changed, and the way to a record that can. */
function SampleNotice() {
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">{ui.demo.sampleReadOnly}</p>
      <ButtonLink to="/inspect">{ui.inspect.action}</ButtonLink>
    </div>
  );
}

const HOUR = 3600 * 1000;

function Facts({ defect }: { defect: DefectDetail }) {
  const facts: [string, string | null | false][] = [
    // These two are fields in the workflow for people who can change them.
    [ui.defect.team, !defect.canEdit && defect.assignedTo],
    [ui.defect.planned, !defect.canEdit && defect.scheduledFor && formatDate(defect.scheduledFor)],
    [ui.defect.photoTaken, defect.photoTakenAt && formatDateTime(defect.photoTakenAt)],
    [ui.defect.found, formatDateTime(defect.detectedAt)],
    [ui.defect.addedBy, defect.createdBy],
    [ui.defect.location, lineName(defect.location)],
    [ui.defect.coordinates, coordinates(defect.location)],
    [ui.inspect.note, defect.source !== "seed" && defect.description],
    [
      ui.defect.demoRecord,
      defect.expiresAt && ui.demo.expiresIn(Math.floor((Date.parse(defect.expiresAt) - Date.now()) / HOUR)),
    ],
  ];
  return (
    <Section title={ui.defect.record}>
      <dl className="grid grid-cols-[auto,1fr] gap-x-6 gap-y-1.5">
        {facts
          .filter(([, value]) => value)
          .map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="min-w-0 tabular-nums [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
      </dl>
      {defect.canEdit && <CorrectPlace defect={defect} />}
    </Section>
  );
}

function Notes({ defect }: { defect: DefectDetail }) {
  const addNote = useAddNote(defect.id);
  const [text, setText] = useNoteDraft(defect.id);

  const submit = () => {
    if (!text.trim()) return;
    addNote.mutate(text.trim(), {
      onSuccess: () => {
        setText("");
        toast(ui.toast.noteAdded);
      },
    });
  };

  return (
    <Section title={ui.defect.notes}>
      {defect.notes.length === 0 && <p className="text-muted-foreground">{ui.defect.notesEmpty}</p>}
      {defect.notes.map((note) => (
        <div key={note.createdAt + note.author}>
          <p className="whitespace-pre-line [overflow-wrap:anywhere]">{note.text}</p>
          <p className="text-sm text-muted-foreground">
            {note.author}, {relativeTime(note.createdAt)}
          </p>
        </div>
      ))}
      {defect.canEdit && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Textarea
            aria-label={ui.defect.notePlaceholder}
            placeholder={ui.defect.notePlaceholder}
            value={text}
            maxLength={1000}
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="submit" variant="outline" size="sm" disabled={!text.trim() || addNote.isPending}>
            {ui.defect.addNote}
          </Button>
          {addNote.isError && <ErrorNotice error={addNote.error} action="addNote" />}
        </form>
      )}
    </Section>
  );
}

function DeleteDefect({ defect, onDeleted }: { defect: DefectDetail; onDeleted: () => void }) {
  const remove = useDeleteDefect();
  const { defect: actions, confirm: copy, toast: done } = wordsFor(defect.kind);
  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="sm">
            {actions.delete}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle>{copy.title(defect.displayName, placeName(defect.location))}</AlertDialogTitle>
            <AlertDialogDescription>
              {defect.samePhoto.length ? correct.samePhoto.deleteKeepsPhoto : copy.body}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() =>
                remove.mutate(defect.id, {
                  onSuccess: () => {
                    toast(done.defectDeleted);
                    onDeleted();
                  },
                })
              }
            >
              {copy.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {remove.isError && <ErrorNotice error={remove.error} action="deleteDefect" />}
    </>
  );
}
