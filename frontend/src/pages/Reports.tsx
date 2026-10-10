import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ClipboardList, Loader2 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard-layout";
import { DefectImage } from "@/components/defect-image";
import { SeverityBadge, StatusBadge } from "@/components/history/DefectBadges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useDefects, useReports } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { endpoints, errorMessage } from "@/lib/api";
import { canEditDefect, isOpen, locationLabel } from "@/lib/defects";
import type { ReportInput } from "@/lib/types";

const blank = (technician: string, defectId = ""): ReportInput => ({
  defectId,
  title: "",
  description: "",
  action: "",
  materials: "",
  technician,
  timeRequired: "",
  markResolved: true,
});

export default function ReportsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { data: defects = [] } = useDefects();
  const { data: reports = [], isLoading: reportsLoading } = useReports();
  const [form, setForm] = useState<ReportInput>(() => blank(user?.name ?? "", params.get("defect") ?? ""));

  const reportable = useMemo(() => defects.filter((d) => isOpen(d) && canEditDefect(user, d)), [defects, user]);
  const defect = defects.find((d) => d.id === form.defectId);
  const defectsById = useMemo(() => new Map(defects.map((d) => [d.id, d])), [defects]);

  // The selected defect lives in the URL (?defect=...) so other pages can link here.
  useEffect(() => {
    const fromUrl = params.get("defect") ?? "";
    setForm((f) => (f.defectId === fromUrl ? f : { ...f, defectId: fromUrl, title: "" }));
  }, [params]);

  useEffect(() => {
    if (defect && !form.title)
      setForm((f) => ({ ...f, title: `${defect.displayName} repair, ${locationLabel(defect)}` }));
  }, [defect, form.title]);

  const submit = useMutation({
    mutationFn: () => endpoints.createReport(form),
    onSuccess: () => {
      toast.success(form.markResolved ? "Report filed and defect marked as resolved" : "Report filed");
      queryClient.invalidateQueries({ queryKey: ["reports"] });
      queryClient.invalidateQueries({ queryKey: ["defects"] });
      setForm(blank(user?.name ?? ""));
      setParams({}, { replace: true });
    },
    onError: (error) => toast.error(errorMessage(error, "Could not file the report")),
  });

  const set = <K extends keyof ReportInput>(key: K, value: ReportInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const valid = form.defectId && form.title.trim() && form.technician.trim();

  return (
    <DashboardLayout title="Reports" description="Intervention reports filed by maintenance teams">
      <div className="grid grid-cols-1 gap-4 p-4 md:p-6 xl:grid-cols-[1fr,420px]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">File an intervention report</CardTitle>
            <CardDescription>Describe the repair carried out on a defect.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (valid) submit.mutate();
              }}
            >
              <div className="space-y-1.5">
                <Label>Defect</Label>
                <Select value={form.defectId} onValueChange={(v) => setParams({ defect: v }, { replace: true })}>
                  <SelectTrigger>
                    <SelectValue
                      placeholder={reportable.length ? "Choose an open defect" : "No open defect you can report on"}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {reportable.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.displayName} · {locationLabel(d)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {user?.role === "demo" && (
                  <p className="text-xs text-muted-foreground">
                    In the demo you can report on defects you saved yourself from the{" "}
                    <Link to="/detect" className="underline">
                      Detect page
                    </Link>
                    .
                  </p>
                )}
              </div>

              {defect && (
                <div className="flex gap-3 rounded-md bg-muted/60 p-3">
                  <DefectImage
                    imageId={defect.imageId}
                    alt={defect.displayName}
                    className="h-20 w-20 rounded"
                    zoomable={false}
                  />
                  <div className="space-y-1 text-sm">
                    <div className="font-medium">{defect.displayName}</div>
                    <div className="text-muted-foreground">{locationLabel(defect)}</div>
                    <div className="flex gap-1.5">
                      <SeverityBadge severity={defect.severity} />
                      <StatusBadge status={defect.status} />
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="title">Title</Label>
                <Input
                  id="title"
                  value={form.title}
                  onChange={(e) => set("title", e.target.value)}
                  maxLength={120}
                  required
                />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="action">Work carried out</Label>
                  <Textarea
                    id="action"
                    value={form.action}
                    onChange={(e) => set("action", e.target.value)}
                    placeholder="e.g. Ground the running surface"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="materials">Materials used</Label>
                  <Textarea
                    id="materials"
                    value={form.materials}
                    onChange={(e) => set("materials", e.target.value)}
                    placeholder="e.g. Rail grinder, 2 discs"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="description">Observations</Label>
                <Textarea
                  id="description"
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                  className="min-h-[90px]"
                />
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="technician">Technician / team</Label>
                  <Input
                    id="technician"
                    value={form.technician}
                    onChange={(e) => set("technician", e.target.value)}
                    maxLength={80}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="time">Time spent</Label>
                  <Input
                    id="time"
                    value={form.timeRequired}
                    onChange={(e) => set("timeRequired", e.target.value)}
                    placeholder="e.g. 3 hours"
                    maxLength={80}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="resolve"
                  checked={form.markResolved}
                  onCheckedChange={(c) => set("markResolved", c === true)}
                />
                <Label htmlFor="resolve" className="font-normal">
                  Mark the defect as resolved
                </Label>
              </div>
              <Button type="submit" disabled={!valid || submit.isPending}>
                {submit.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <ClipboardList className="mr-2 h-4 w-4" />
                )}
                Submit report
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Recent reports</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {reportsLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
            {!reportsLoading && reports.length === 0 && (
              <p className="text-sm text-muted-foreground">No reports yet.</p>
            )}
            {reports.slice(0, 20).map((report) => {
              const target = defectsById.get(report.defectId);
              return (
                <div key={report.id} className="rounded-md border p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium">{report.title}</div>
                    <span className="whitespace-nowrap text-xs text-muted-foreground">
                      {format(new Date(report.createdAt), "PP")}
                    </span>
                  </div>
                  {report.action && <p className="mt-1 text-muted-foreground">{report.action}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{report.technician}</span>
                    {report.timeRequired && <span>{report.timeRequired}</span>}
                    {target && (
                      <Link to={`/dashboard?defect=${target.id}`} className="underline">
                        {target.displayName} · {locationLabel(target)}
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
