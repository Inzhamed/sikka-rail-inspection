import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Cpu,
  Crop,
  Info,
  Loader2,
  RefreshCw,
  Save,
  ScanSearch,
  SearchX,
  TriangleAlert,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard-layout";
import { DefectImage } from "@/components/defect-image";
import { SeverityBadge } from "@/components/history/DefectBadges";
import { ImageDropzone } from "@/components/image-dropzone";
import { LocationPicker, type LatLng } from "@/components/location-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useMeta } from "@/hooks/use-api";
import { endpoints, errorMessage } from "@/lib/api";
import { classInfo } from "@/lib/defects";
import type { Analysis, Defect, RailCropMode, Severity } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Sample {
  file: string;
  title: string;
  hint: string;
}

const samplesUrl = (file: string) => `${import.meta.env.BASE_URL}samples/${file}`;

const CROP_MODES: { value: RailCropMode; label: string; help: string }[] = [
  {
    value: "auto",
    label: "Automatic",
    help: "Colour photos are cropped to the rail first; grayscale close-ups go straight to the defect model.",
  },
  { value: "always", label: "Always crop to the rail", help: "Run the rail localisation model on every image." },
  { value: "never", label: "Never crop", help: "Send the whole image to the defect model." },
];

function useSamples() {
  return useQuery({
    queryKey: ["samples"],
    queryFn: () => fetch(samplesUrl("manifest.json")).then((r) => r.json() as Promise<Sample[]>),
    staleTime: Infinity,
  });
}

const VERDICT_TONE: Record<Severity, { box: string; icon: string }> = {
  low: { box: "border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40", icon: "text-blue-600" },
  medium: { box: "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40", icon: "text-amber-600" },
  high: { box: "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40", icon: "text-red-600" },
  critical: { box: "border-red-300 bg-red-100 dark:border-red-800 dark:bg-red-950/60", icon: "text-red-700" },
};

function Verdict({ analysis }: { analysis: Analysis }) {
  if (analysis.verdict === "defect" && analysis.primary) {
    const tone = VERDICT_TONE[analysis.primary.severity ?? "high"];
    return (
      <div className={cn("flex items-start gap-3 rounded-lg border p-3", tone.box)}>
        <TriangleAlert className={cn("mt-0.5 h-5 w-5 shrink-0", tone.icon)} />
        <div>
          <div className="font-semibold">
            {analysis.primary.displayName} detected � {(analysis.primary.confidence * 100).toFixed(0)}% confidence
          </div>
          <p className="text-sm text-muted-foreground">
            Review the result, place it on the map and save it for the maintenance team.
          </p>
        </div>
      </div>
    );
  }
  if (analysis.verdict === "healthy") {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        <div>
          <div className="font-semibold">Healthy rail</div>
          <p className="text-sm text-muted-foreground">
            The model found no defect in this image, so there is nothing to save.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3 rounded-lg border bg-muted/50 p-3">
      <SearchX className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
      <div>
        <div className="font-semibold">Nothing recognised</div>
        <p className="text-sm text-muted-foreground">
          The model is trained on top-down views of the rail head. Try a closer photo of the running surface, or change
          the rail crop setting.
        </p>
      </div>
    </div>
  );
}

function railSummary(analysis: Analysis): string {
  if (analysis.railDetection === "skipped") return "Skipped: grayscale close-up sent straight to the defect model";
  if (analysis.railDetection === "not_found") return "No rail found, the whole image was analysed";
  return `Rail found (${((analysis.railConfidence ?? 0) * 100).toFixed(0)}%), cropped${analysis.rotated ? " and turned upright" : ""}`;
}

export default function DetectPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: meta } = useMeta();
  const { data: samples = [] } = useSamples();

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [railCrop, setRailCrop] = useState<RailCropMode>("auto");
  const [position, setPosition] = useState<LatLng | null>(null);
  const [trackId, setTrackId] = useState("");
  const [kmMarker, setKmMarker] = useState("");
  const [description, setDescription] = useState("");

  const analysis = useMutation({
    mutationFn: ({ image, mode }: { image: File; mode: RailCropMode }) => endpoints.analyze(image, mode),
    onError: (error) => toast.error(errorMessage(error, "The analysis failed")),
  });

  const save = useMutation({
    mutationFn: () =>
      endpoints.saveDefect({
        analysisId: analysis.data!.id,
        location: {
          lat: position!.lat,
          lng: position!.lng,
          trackId: trackId.trim(),
          kmMarker: kmMarker ? Number(kmMarker) : null,
        },
        description,
      }),
    onSuccess: (defect: Defect) => {
      queryClient.setQueryData<Defect[]>(["defects"], (current) => (current ? [defect, ...current] : current));
      queryClient.invalidateQueries({ queryKey: ["defects"] });
      toast.success("Defect saved and added to the map");
      navigate(`/dashboard?defect=${defect.id}`);
    },
    onError: (error) => toast.error(errorMessage(error, "Could not save the defect")),
  });

  // Release the previous preview's object URL whenever it is replaced, and on unmount.
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const run = (image: File, mode = railCrop) => {
    if (image !== file) {
      setFile(image);
      setPreview(URL.createObjectURL(image));
    }
    analysis.mutate({ image, mode });
  };

  const trySample = async (sample: Sample) => {
    const blob = await fetch(samplesUrl(sample.file)).then((r) => r.blob());
    run(new File([blob], sample.file, { type: blob.type || "image/jpeg" }));
  };

  const reset = () => {
    analysis.reset();
    setFile(null);
    setPreview(null);
  };

  const result = analysis.data;
  const canSave = result?.verdict === "defect" && position !== null && !save.isPending;

  return (
    <DashboardLayout title="Detect defects" description="Run the two-stage AI pipeline on a rail photo">
      <div className="grid grid-cols-1 gap-4 p-4 md:p-6 xl:grid-cols-[1fr,400px]">
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">1 · Choose a photo</CardTitle>
              <CardDescription>
                A top-down photo of the rail head works best, like the images the model was trained on.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {preview ? (
                <div className="flex items-center gap-3 rounded-lg border p-2">
                  <img src={preview} alt="Selected" className="h-16 w-16 rounded object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{file?.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {file ? `${(file.size / 1024).toFixed(0)} KB` : ""}
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={reset} disabled={analysis.isPending}>
                    Change photo
                  </Button>
                </div>
              ) : (
                <ImageDropzone onFile={(f) => run(f)} disabled={analysis.isPending} />
              )}

              {samples.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Or try a sample
                  </div>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                    {samples.map((sample) => (
                      <Tooltip key={sample.file}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            disabled={analysis.isPending}
                            onClick={() => trySample(sample)}
                            aria-label={`Try sample: ${sample.title}`}
                            className={cn(
                              "aspect-square overflow-hidden rounded-md border-2 border-transparent transition hover:border-primary",
                              file?.name === sample.file && "border-primary",
                            )}
                          >
                            <img
                              src={samplesUrl(sample.file)}
                              alt={sample.title}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <div className="font-medium">{sample.title}</div>
                          <div className="text-xs text-muted-foreground">{sample.hint}</div>
                        </TooltipContent>
                      </Tooltip>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Crop className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm">Rail crop</span>
                <Select value={railCrop} onValueChange={(v) => setRailCrop(v as RailCropMode)}>
                  <SelectTrigger className="h-8 w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CROP_MODES.map((m) => (
                      <SelectItem key={m.value} value={m.value}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Info className="h-4 w-4 text-muted-foreground" />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs">
                    {CROP_MODES.find((m) => m.value === railCrop)?.help}
                  </TooltipContent>
                </Tooltip>
                {file && !analysis.isPending && (
                  <Button variant="ghost" size="sm" className="h-8" onClick={() => run(file)}>
                    <RefreshCw className="mr-1 h-3.5 w-3.5" />
                    Run again
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {analysis.isPending && (
            <Card>
              <CardContent className="flex items-center gap-3 p-6">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <div>
                  <div className="font-medium">Analysing…</div>
                  <div className="text-sm text-muted-foreground">
                    Locating the rail, then looking for defects. The first request can take longer while the server
                    wakes up.
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {result && !analysis.isPending && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">2 · AI result</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <Verdict analysis={result} />
                <div className="grid grid-cols-2 gap-3">
                  <figure className="space-y-1">
                    <DefectImage
                      imageId={result.originalImageId}
                      alt="Original photo"
                      className="h-72 w-full rounded-md"
                    />
                    <figcaption className="text-xs text-muted-foreground">Original photo</figcaption>
                  </figure>
                  <figure className="space-y-1">
                    <DefectImage
                      imageId={result.annotatedImageId}
                      alt="Model output"
                      className="h-72 w-full rounded-md"
                    />
                    <figcaption className="text-xs text-muted-foreground">
                      What the defect model saw, with its detections
                    </figcaption>
                  </figure>
                </div>

                {result.detections.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-sm font-medium">Detections</div>
                    {result.detections.map((d, i) => {
                      const info = classInfo(meta?.classes, d.label);
                      return (
                        <div key={i} className="flex items-center gap-3 text-sm">
                          <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: info.color }} />
                          <span className="w-32 shrink-0 truncate">{d.displayName}</span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${d.confidence * 100}%`, background: info.color }}
                            />
                          </div>
                          <span className="w-10 text-right tabular-nums">{(d.confidence * 100).toFixed(0)}%</span>
                          {d.severity && <SeverityBadge severity={d.severity} className="hidden sm:inline-flex" />}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid gap-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground sm:grid-cols-2">
                  <div className="flex items-start gap-2">
                    <Crop className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{railSummary(result)}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Server CPU time: {result.timingsMs.total.toFixed(0)} ms (rail {result.timingsMs.rail.toFixed(0)}{" "}
                      ms, defects {result.timingsMs.defects.toFixed(0)} ms)
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        <Card className={cn("h-fit xl:sticky xl:top-4", result?.verdict !== "defect" && "opacity-60")}>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">3 · Locate and save</CardTitle>
            <CardDescription>
              {result?.verdict === "defect"
                ? "Mark where the photo was taken so the team can find it."
                : "Available once a defect has been detected."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <LocationPicker value={position} onChange={setPosition} />
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="track" className="text-xs">
                  Track / line
                </Label>
                <Input
                  id="track"
                  value={trackId}
                  onChange={(e) => setTrackId(e.target.value)}
                  placeholder="e.g. DZ-04"
                  maxLength={40}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="km" className="text-xs">
                  Kilometre post
                </Label>
                <Input
                  id="km"
                  type="number"
                  min={0}
                  step={0.1}
                  value={kmMarker}
                  onChange={(e) => setKmMarker(e.target.value)}
                  placeholder="e.g. 12.4"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="description" className="text-xs">
                Notes for the team (optional)
              </Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={2000}
                className="min-h-[70px]"
              />
            </div>
            {position && (
              <p className="text-xs text-muted-foreground">
                GPS {position.lat.toFixed(5)}, {position.lng.toFixed(5)}
              </p>
            )}
            <Button className="w-full" disabled={!canSave} onClick={() => save.mutate()}>
              {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save defect
            </Button>
            {!result && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ScanSearch className="h-3.5 w-3.5" /> Start by choosing a photo on the left.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
