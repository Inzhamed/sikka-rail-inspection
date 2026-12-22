import { lazy, Suspense, useEffect, useId, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { useServer } from "@/app/services";
import { DetectionFigure } from "@/components/detection-figure";
import { ErrorNotice } from "@/components/error-notice";
import { InlineNotice } from "@/components/inline-notice";
import { PageHeader } from "@/components/page-header";
import { RailStrip } from "@/components/rail-strip";
import { SeverityMark } from "@/components/severity-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ui } from "@/content/ui";
import { ImageDropzone } from "@/features/inspect/image-dropzone";
import { useAnalyze, useSamples, useSaveFinding, type Photo } from "@/features/inspect/queries";
import type { Analysis, DefectLocation, InspectionResult } from "@/lib/api/types";
import { sampleUrl } from "@/lib/images";
import type { Sample } from "@/lib/stored";
import { framesFromSamples } from "@/lib/strip-frames";

// Leaflet is only needed once there is something to place.
const LocationPicker = lazy(() =>
  import("@/features/inspect/location-picker").then((module) => ({ default: module.LocationPicker })),
);

export default function InspectPage() {
  const samples = useSamples();
  const server = useServer();
  const [params, setParams] = useSearchParams();
  const [upload, setUpload] = useState<File | null>(null);
  const analysis = useAnalyze();

  // A sample lives in the address (?sample=squats-1), so the landing page can link to one.
  const sampleId = params.get("sample");
  const sample = samples.data?.find(({ id }) => id === sampleId) ?? null;
  const photo: Photo | null = upload ?? sample;
  const uploadUrl = useObjectUrl(upload);

  const live = analysis.data ?? null;
  const result: InspectionResult | null = live ?? (upload ? null : (sample?.result ?? null));
  const isStored = result !== null && live === null;

  const inspect = (next: Photo) => analysis.mutate({ photo: next, railCrop: "auto" });

  const chooseFile = (file: File) => {
    setUpload(file);
    setParams({}, { replace: true });
    inspect(file);
  };
  const chooseSample = (id: string) => {
    setUpload(null);
    analysis.reset();
    setParams({ sample: id }, { replace: true });
  };

  const src = upload ? uploadUrl : sample && sampleUrl(sample.photo);

  return (
    <div className="grid gap-6 p-4 md:p-6 xl:grid-cols-[3fr,2fr]">
      <div className="min-w-0 space-y-4">
        <PageHeader title={ui.inspect.title} description={ui.inspect.tip} />
        <ImageDropzone onFile={chooseFile} disabled={analysis.isPending} />

        {samples.isError ? (
          <InlineNotice tone="problem" action={{ label: ui.common.retry, onClick: () => void samples.refetch() }}>
            {ui.inspect.samplesMissing}
          </InlineNotice>
        ) : (
          samples.data && (
            <RailStrip
              frames={framesFromSamples(samples.data, ui.inspect.sampleFrame)}
              label={ui.inspect.samples}
              onSelect={chooseSample}
              selectedId={upload ? null : sampleId}
              play={false}
              className="h-28"
            />
          )
        )}

        {src && (
          <DetectionFigure
            src={src}
            alt={ui.inspect.photoAlt(result?.primary?.displayName ?? sample?.title ?? "")}
            imageSize={result?.imageSize ?? [1, 1]}
            detections={result?.detections}
            railBox={result?.railBox}
            busy={analysis.isPending}
            animate
            zoomable
            loading="eager"
          />
        )}
        {analysis.isPending && (
          <InlineNotice>{server.status === "ready" ? ui.inspect.inspecting : ui.server.photoWaiting}</InlineNotice>
        )}
        {analysis.isError && photo && (
          <ErrorNotice error={analysis.error} action="inspect" onRetry={() => inspect(photo)} />
        )}
      </div>

      <div className="min-w-0 space-y-6">
        {result && !analysis.isPending && (
          <Verdict result={result} isStored={isStored} onInspectAgain={photo ? () => inspect(photo) : undefined} />
        )}
        {result?.primary && !analysis.isPending && (
          <SaveForm key={live?.id ?? sample?.id} finding={(live ?? sample)!} sample={upload ? null : sample} />
        )}
      </div>
    </div>
  );
}

function useObjectUrl(file: File | null): string | null {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

interface VerdictProps {
  result: InspectionResult;
  isStored: boolean;
  onInspectAgain?: () => void;
}

function Verdict({ result, isStored, onInspectAgain }: VerdictProps) {
  const { verdict, primary } = result;
  const copy = ui.verdict[verdict];
  const title = typeof copy.title === "function" ? copy.title(primary?.displayName ?? "") : copy.title;
  return (
    <section role="status" className="space-y-2">
      <h2 className="flex items-center gap-2 text-2xl font-semibold">
        {primary?.severity && <SeverityMark mark={primary.severity} size={22} />}
        {title}
      </h2>
      <p>{copy.body}</p>
      {primary && <p className="text-muted-foreground">{ui.inspect.score(primary.confidence)}</p>}
      {isStored && (
        <p className="text-muted-foreground">
          {ui.inspect.storedLabel}. {ui.inspect.storedExplanation}
        </p>
      )}
      {onInspectAgain && (
        <Button variant="outline" size="sm" onClick={onInspectAgain}>
          {ui.inspect.inspectAgain}
        </Button>
      )}
    </section>
  );
}

const inRange = (text: string, limit: number) => text.trim() !== "" && Math.abs(Number(text)) <= limit;

function SaveForm({ finding, sample }: { finding: Analysis | Sample; sample: Sample | null }) {
  const navigate = useNavigate();
  const save = useSaveFinding();
  const id = useId();
  const place: Partial<DefectLocation> = sample?.location ?? {};
  const [form, setForm] = useState({
    lat: place.lat?.toString() ?? "",
    lng: place.lng?.toString() ?? "",
    trackId: place.trackId ?? "",
    km: place.kmMarker?.toString() ?? "",
    description: "",
  });
  const valid = inRange(form.lat, 90) && inRange(form.lng, 180);
  const joint = (sample?.result ?? (finding as Analysis)).verdict === "joint";

  const field = (key: keyof typeof form, label: string, inputMode?: "decimal") => (
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-${key}`}>{label}</Label>
      <Input
        id={`${id}-${key}`}
        inputMode={inputMode}
        value={form[key]}
        maxLength={40}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })}
      />
    </div>
  );

  const submit = () =>
    save.mutate(
      {
        finding,
        location: {
          lat: Number(form.lat),
          lng: Number(form.lng),
          trackId: form.trackId.trim(),
          kmMarker: form.km.trim() === "" ? null : Number(form.km),
        },
        description: form.description.trim(),
      },
      {
        onSuccess: (defect) => {
          toast(joint ? ui.toast.jointSaved : ui.toast.defectSaved);
          navigate(`/map?defect=${defect.id}`);
        },
      },
    );

  return (
    <form
      className="space-y-3 border-t pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) submit();
      }}
    >
      <h2 className="text-xl font-semibold">{ui.inspect.where}</h2>
      <p className="text-muted-foreground">{sample ? ui.inspect.locationFromSample : ui.inspect.locationHint}</p>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <LocationPicker
          value={valid ? { lat: Number(form.lat), lng: Number(form.lng) } : null}
          onChange={({ lat, lng }) => setForm({ ...form, lat: lat.toFixed(5), lng: lng.toFixed(5) })}
        />
      </Suspense>
      <div className="grid grid-cols-2 gap-3">
        {field("lat", ui.inspect.latitude, "decimal")}
        {field("lng", ui.inspect.longitude, "decimal")}
        {field("trackId", ui.inspect.track)}
        {field("km", ui.inspect.kilometre, "decimal")}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-note`}>{ui.inspect.note}</Label>
        <Textarea
          id={`${id}-note`}
          placeholder={ui.inspect.notePlaceholder}
          value={form.description}
          maxLength={2000}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
        />
      </div>
      {save.isError && <ErrorNotice error={save.error} action="saveDefect" onRetry={submit} />}
      <Button type="submit" disabled={!valid || save.isPending}>
        {joint
          ? save.isPending
            ? ui.inspect.savingJoint
            : ui.inspect.saveJoint
          : save.isPending
            ? ui.inspect.saving
            : ui.inspect.save}
      </Button>
    </form>
  );
}
