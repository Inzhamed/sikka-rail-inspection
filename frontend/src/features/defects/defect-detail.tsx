import { X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { useSession } from "@/app/services";
import { DetectionFigure } from "@/components/detection-figure";
import { ErrorNotice } from "@/components/error-notice";
import { SeverityLabel } from "@/components/severity-mark";
import { StatusTrack } from "@/components/status-track";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ui } from "@/content/ui";
import { useAddNote, useDeleteDefect, useUpdateDefect } from "@/features/defects/queries";
import type { DefectDetail, Severity } from "@/lib/api/types";
import { formatDate, formatDateTime, relativeTime } from "@/lib/dates";
import { locationLabel } from "@/lib/defects";
import { imageUrl } from "@/lib/images";
import { MARKS, SEVERITIES, STATUS, isOpen, statusAction } from "@/lib/severity";

interface DefectDetailPanelProps {
  defect: DefectDetail;
  onClose: () => void;
}

/** The key gives every defect its own panel, so text typed for one is never sent to another. */
export function DefectDetailPanel(props: DefectDetailPanelProps) {
  return <Panel key={props.defect.id} {...props} />;
}

function Panel({ defect, onClose }: DefectDetailPanelProps) {
  const { user } = useSession();
  return (
    <article className="space-y-5" aria-label={defect.displayName}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">{defect.displayName}</h2>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            <SeverityLabel severity={defect.severity} />
            <StatusTrack status={defect.status} />
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={ui.common.close}>
          <X aria-hidden="true" />
        </Button>
      </div>

      <Photo defect={defect} />
      <Facts defect={defect} />

      {defect.canEdit ? (
        <Workflow defect={defect} />
      ) : (
        <p className="text-sm text-muted-foreground">{ui.demo.sampleReadOnly}</p>
      )}

      <Notes defect={defect} />

      <section className="space-y-2">
        <h3 className="font-semibold">{ui.defect.history}</h3>
        <ol className="space-y-2">
          {[...defect.history].reverse().map((entry) => (
            <li key={entry.changedAt}>
              {ui.defect.historyEntry(STATUS[entry.status].label, entry.changedBy)}
              <span className="block text-sm text-muted-foreground">{formatDateTime(entry.changedAt)}</span>
            </li>
          ))}
        </ol>
      </section>

      {user?.role === "admin" && <DeleteDefect defect={defect} onDeleted={onClose} />}
    </article>
  );
}

function Photo({ defect }: { defect: DefectDetail }) {
  // The most severe finding is the one the defect is named after.
  const focus = Math.max(
    defect.detections.findIndex((d) => d.label === defect.type && d.confidence === defect.confidence),
    0,
  );
  const figure = {
    src: imageUrl(defect.photoId),
    alt: ui.inspect.photoAlt(defect.displayName),
    imageSize: defect.imageSize,
    detections: defect.detections,
    railBox: defect.railBox,
    focus,
    maxHeight: "24rem",
    zoomable: true,
  };
  return (
    <div className="space-y-2">
      <Tabs defaultValue="photo">
        <TabsList className="mb-2">
          <TabsTrigger value="photo">{ui.inspect.viewPhoto}</TabsTrigger>
          <TabsTrigger value="closeup">{ui.inspect.viewCloseUp}</TabsTrigger>
        </TabsList>
        <TabsContent value="photo">
          <DetectionFigure {...figure} />
        </TabsContent>
        <TabsContent value="closeup">
          <DetectionFigure {...figure} view="closeup" />
        </TabsContent>
      </Tabs>
      <p className="text-sm text-muted-foreground">{ui.inspect.score(defect.confidence)}</p>
    </div>
  );
}

function Facts({ defect }: { defect: DefectDetail }) {
  const { lat, lng } = defect.location;
  const facts: [string, string | null][] = [
    [ui.defect.location, locationLabel(defect.location)],
    [ui.defect.coordinates, `${lat.toFixed(5)}, ${lng.toFixed(5)}`],
    [ui.defect.found, formatDateTime(defect.detectedAt)],
    [ui.defect.addedBy, defect.createdBy],
    [ui.defect.planned, defect.scheduledFor && formatDate(defect.scheduledFor)],
    [ui.inspect.note, defect.description],
  ];
  return (
    <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5">
      {facts
        .filter(([, value]) => value)
        .map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="tabular-nums">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

function Workflow({ defect }: { defect: DefectDetail }) {
  // One mutation per control: saving the team must not disable the status buttons under the pointer.
  const status = useUpdateDefect(defect.id);
  const severity = useUpdateDefect(defect.id);
  const team = useUpdateDefect(defect.id);
  const [teamName, setTeamName] = useState(defect.assignedTo ?? "");
  const failed = [status, severity, team].find((mutation) => mutation.isError);

  const saveTeam = () => {
    const next = teamName.trim();
    if (next !== (defect.assignedTo ?? "")) team.mutate({ assignedTo: next || null });
  };

  return (
    <div className="space-y-3 border-y py-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="defect-severity">{ui.severity.label}</Label>
          <Select
            value={defect.severity}
            onValueChange={(value) => severity.mutate({ severity: value as Severity })}
            disabled={severity.isPending}
          >
            <SelectTrigger id="defect-severity">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SEVERITIES.map((value) => (
                <SelectItem key={value} value={value}>
                  {MARKS[value].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="defect-team">{ui.defect.team}</Label>
          <Input
            id="defect-team"
            value={teamName}
            placeholder={ui.defect.teamPlaceholder}
            maxLength={80}
            onChange={(event) => setTeamName(event.target.value)}
            onBlur={saveTeam}
            onKeyDown={(event) => event.key === "Enter" && saveTeam()}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {STATUS[defect.status].next.map((next) => (
          <Button
            key={next}
            variant="outline"
            size="sm"
            disabled={status.isPending}
            onClick={() => status.mutate({ status: next })}
          >
            {statusAction(defect.status, next)}
          </Button>
        ))}
        {isOpen(defect) && (
          <Button variant="outline" size="sm" asChild>
            <Link to={`/reports?defect=${defect.id}`}>{ui.defect.fileReport}</Link>
          </Button>
        )}
      </div>
      {failed && <ErrorNotice error={failed.error} action="updateDefect" />}
    </div>
  );
}

function Notes({ defect }: { defect: DefectDetail }) {
  const addNote = useAddNote(defect.id);
  const [text, setText] = useState("");

  const submit = () => {
    if (text.trim()) addNote.mutate(text.trim(), { onSuccess: () => setText("") });
  };

  return (
    <section className="space-y-3">
      <h3 className="font-semibold">{ui.defect.notes}</h3>
      {defect.notes.length === 0 && <p className="text-muted-foreground">{ui.defect.notesEmpty}</p>}
      {defect.notes.map((note) => (
        <div key={note.createdAt + note.author} className="border-l-2 pl-3">
          <p>{note.text}</p>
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
    </section>
  );
}

function DeleteDefect({ defect, onDeleted }: { defect: DefectDetail; onDeleted: () => void }) {
  const remove = useDeleteDefect();
  const copy = ui.confirm.deleteDefect;
  return (
    <div className="space-y-2">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="sm">
            {ui.defect.delete}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {copy.title(defect.displayName, `on ${locationLabel(defect.location)}`)}
            </AlertDialogTitle>
            <AlertDialogDescription>{copy.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{copy.cancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                remove.mutate(defect.id, {
                  onSuccess: () => {
                    toast(ui.toast.defectDeleted);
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
    </div>
  );
}
