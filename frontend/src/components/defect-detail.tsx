import { useEffect, useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { CalendarClock, Check, FileText, HardHat, MapPin, RotateCcw, Send, Trash2, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { DefectImage } from "@/components/defect-image";
import { SeverityBadge, SourceBadge, StatusBadge } from "@/components/history/DefectBadges";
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
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAddNote, useDeleteDefect, useUpdateDefect } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { NEXT_STATUSES, SEVERITIES, STATUS_LABEL, canEditDefect, capitalize, locationLabel } from "@/lib/defects";
import type { Defect, RepairStatus } from "@/lib/types";

const STATUS_ICON: Record<RepairStatus, typeof Check> = {
  pending: RotateCcw,
  scheduled: CalendarClock,
  "in-progress": HardHat,
  resolved: Check,
};

interface DefectDetailProps {
  defect: Defect;
  onClose: () => void;
}

export function DefectDetail({ defect, onClose }: DefectDetailProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const update = useUpdateDefect();
  const addNote = useAddNote();
  const remove = useDeleteDefect();
  const [view, setView] = useState<"annotated" | "original">("annotated");
  const [note, setNote] = useState("");
  const [assignee, setAssignee] = useState(defect.assignedTo ?? "");
  const editable = canEditDefect(user, defect);

  useEffect(() => {
    setAssignee(defect.assignedTo ?? "");
    setView("annotated");
  }, [defect.id, defect.assignedTo]);

  const change = (changes: Parameters<typeof update.mutate>[0]["changes"]) => update.mutate({ id: defect.id, changes });

  const submitNote = () => {
    if (!note.trim()) return;
    addNote.mutate({ id: defect.id, text: note.trim() }, { onSuccess: () => setNote("") });
  };

  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <CardHeader className="space-y-2 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-lg">{defect.displayName}</CardTitle>
            <p className="text-xs text-muted-foreground">
              Detected {formatDistanceToNow(new Date(defect.detectedAt), { addSuffix: true })} by {defect.createdBy}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="-mr-2 -mt-1 h-8 w-8 shrink-0"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <SeverityBadge severity={defect.severity} />
          <StatusBadge status={defect.status} />
          <SourceBadge defect={defect} />
        </div>
      </CardHeader>

      <CardContent className="flex-1 space-y-4 overflow-y-auto pb-4">
        <div className="space-y-2">
          <Tabs value={view} onValueChange={(v) => setView(v as typeof view)}>
            <TabsList className="grid h-8 w-full grid-cols-2">
              <TabsTrigger value="annotated" className="text-xs">
                AI detection
              </TabsTrigger>
              <TabsTrigger value="original" className="text-xs">
                Original photo
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <DefectImage
            imageId={view === "annotated" ? defect.imageId : defect.originalImageId}
            alt={`${defect.displayName}, ${view === "annotated" ? "model output" : "original photo"}`}
            className="h-56 w-full rounded-md"
          />
          <p className="text-xs text-muted-foreground">
            Model confidence {(defect.confidence * 100).toFixed(0)}%
            {defect.detections.length > 1 && ` · ${defect.detections.length} objects detected`}
          </p>
        </div>

        <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Location</dt>
          <dd>{locationLabel(defect)}</dd>
          <dt className="text-muted-foreground">GPS</dt>
          <dd className="flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
            {defect.location.lat.toFixed(5)}, {defect.location.lng.toFixed(5)}
          </dd>
          <dt className="text-muted-foreground">Detected</dt>
          <dd>{format(new Date(defect.detectedAt), "PPp")}</dd>
          {defect.scheduledFor && (
            <>
              <dt className="text-muted-foreground">Planned</dt>
              <dd>{format(new Date(defect.scheduledFor), "PP")}</dd>
            </>
          )}
          {defect.description && (
            <>
              <dt className="text-muted-foreground">Notes</dt>
              <dd>{defect.description}</dd>
            </>
          )}
        </dl>

        {editable ? (
          <div className="space-y-3 rounded-md border p-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Severity</div>
                <Select
                  value={defect.severity}
                  onValueChange={(severity) => change({ severity: severity as Defect["severity"] })}
                >
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SEVERITIES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {capitalize(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Assigned team</div>
                <Input
                  className="h-8"
                  value={assignee}
                  placeholder="Unassigned"
                  onChange={(e) => setAssignee(e.target.value)}
                  onBlur={() => assignee !== (defect.assignedTo ?? "") && change({ assignedTo: assignee || null })}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {NEXT_STATUSES[defect.status].map((status) => {
                const Icon = STATUS_ICON[status];
                return (
                  <Button
                    key={status}
                    variant={status === "resolved" ? "default" : "outline"}
                    size="sm"
                    className="h-8"
                    disabled={update.isPending}
                    onClick={() => change({ status })}
                  >
                    <Icon className="mr-1 h-3.5 w-3.5" />
                    {status === "pending" ? "Reopen" : STATUS_LABEL[status]}
                  </Button>
                );
              })}
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() => navigate(`/reports?defect=${defect.id}`)}
              >
                <FileText className="mr-1 h-3.5 w-3.5" />
                File report
              </Button>
            </div>
          </div>
        ) : (
          user?.role === "demo" && (
            <p className="rounded-md bg-muted p-3 text-xs text-muted-foreground">
              Sample records are read-only in the demo. Run a detection on the Detect page to save a defect you can
              manage yourself.
            </p>
          )
        )}

        <section className="space-y-2">
          <h4 className="text-sm font-medium">Notes</h4>
          {defect.notes.length === 0 && <p className="text-xs text-muted-foreground">No notes yet.</p>}
          {defect.notes.map((n, i) => (
            <div key={i} className="rounded-md bg-muted/60 p-2 text-sm">
              <p>{n.text}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {n.author} · {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
              </p>
            </div>
          ))}
          {editable && (
            <div className="flex gap-2">
              <Textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a note for the maintenance team…"
                className="min-h-[60px] text-sm"
              />
              <Button
                size="icon"
                className="shrink-0 self-end"
                onClick={submitNote}
                disabled={!note.trim() || addNote.isPending}
                aria-label="Add note"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h4 className="text-sm font-medium">History</h4>
          <ol className="relative ml-1.5 space-y-2 border-l pl-4">
            {[...defect.history].reverse().map((h, i) => (
              <li key={i} className="text-sm">
                <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-primary" />
                <span className="font-medium">{STATUS_LABEL[h.status]}</span>
                <span className="text-muted-foreground"> · {h.changedBy}</span>
                <div className="text-xs text-muted-foreground">{format(new Date(h.changedAt), "PPp")}</div>
              </li>
            ))}
          </ol>
        </section>
      </CardContent>

      {user?.role === "admin" && (
        <CardFooter className="border-t py-3">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive">
                <Trash2 className="mr-1 h-4 w-4" />
                Delete defect
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this defect?</AlertDialogTitle>
                <AlertDialogDescription>
                  Its photos and reports are deleted too. This cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => remove.mutate(defect.id, { onSuccess: onClose })}>
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardFooter>
      )}
    </Card>
  );
}
