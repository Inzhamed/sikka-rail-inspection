import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useServer } from "@/app/services";
import { useMeta } from "@/app/use-meta";
import { ErrorNotice } from "@/components/error-notice";
import { InlineNotice } from "@/components/inline-notice";
import { PageHeader } from "@/components/page-header";
import { RailStrip } from "@/components/rail-strip";
import { Button } from "@/components/ui/button";
import { correct } from "@/content/correct";
import { ui } from "@/content/ui";
import { HowDecided } from "@/features/inspect/how-decided";
import { PhotoButtons } from "@/features/inspect/photo-buttons";
import { PhotoView, type View } from "@/features/inspect/photo-view";
import type { PreparedPhoto } from "@/features/inspect/prepare-photo";
import { keyOf, useAnalyze, useSamples, type LiveResult, type Photo } from "@/features/inspect/queries";
import { SaveForm } from "@/features/inspect/save-form";
import { slowUpload } from "@/features/inspect/slow-upload";
import { strings } from "@/features/inspect/strings";
import { useUnsaved, type PhotoKey } from "@/features/inspect/unsaved";
import { usePhotoInput } from "@/features/inspect/use-photo-input";
import { KnownClasses, Verdict } from "@/features/inspect/verdict";
import { ApiError } from "@/lib/api/error";
import type { InspectionResult, RailCropMode } from "@/lib/api/types";
import { sampleUrl } from "@/lib/images";
import { framesFromSamples } from "@/lib/strip-frames";
import { useElapsed } from "@/lib/use-seconds";
import { cn } from "@/lib/utils";

/** Say how long it takes only once it takes long. */
const SHOW_SECONDS_AFTER = 8;
/** Sending the same file again gives the same answer. */
const POINTLESS_TO_RETRY = [413, 415, 422];
/** Until the size of a photo is known. */
const UNKNOWN_SIZE = [4, 3] as const;

export default function InspectPage() {
  const samples = useSamples();
  const [params, setParams] = useSearchParams();
  const unsaved = useUnsaved();
  /** What was left here before, until another photo is chosen. A test photo in the address goes first. */
  const [restored, setRestored] = useState(() => {
    const left = unsaved.read();
    const asked = params.get("sample");
    return left && (asked === null || asked === left.photo) ? left : null;
  });
  const before = restored?.page;
  const [upload, setUpload] = useState<PreparedPhoto | null>(before?.upload ?? null);
  /** A choice made for one photo. Every other photo is cropped automatically. */
  const [cropChoice, setCropChoice] = useState<{ photo: PhotoKey; mode: RailCropMode } | null>(
    restored && before ? { photo: restored.photo, mode: before.railCrop } : null,
  );
  const [view, setView] = useState<View>(before?.view ?? "photo");
  /** Which finding the close-up shows. Null: the main one. */
  const [chosenFocus, setFocus] = useState<number | null>(before?.focus ?? null);
  /** The photo in which someone sees damage that the model missed. */
  const [missedIn, setMissedIn] = useState<PhotoKey | null>(restored && before?.isMissed ? restored.photo : null);
  const analysis = useAnalyze();
  /** The last result, to keep on screen while the same photo is inspected again. */
  const [previous, setPrevious] = useState<LiveResult | null>(before?.result ?? null);
  const uploadUrl = useObjectUrl(upload?.file ?? null);

  // A sample lives in the address (?sample=squats-1), so the landing page can link to one.
  const sampleId = params.get("sample") ?? (typeof restored?.photo === "string" ? restored.photo : null);
  const sample = upload ? null : (samples.data?.find(({ id }) => id === sampleId) ?? null);
  const photo = upload?.file ?? sample;
  const key = photo && keyOf(photo);
  const src = upload ? uploadUrl : sample && sampleUrl(sample.photo);

  // What is on screen stays until there is something newer: a stored result, a result from before, a filled-in form.
  const latest = analysis.data ? { ...analysis.variables, analysis: analysis.data } : previous;
  const live = latest && keyOf(latest.photo) === key ? latest : null;
  const result: InspectionResult | null = live?.analysis ?? sample?.result ?? null;
  const isStored = result !== null && live === null;

  const focus = chosenFocus ?? primaryIndex(result);

  const { headingRef, askForFocus } = useResultFocus(result, analysis.isPending);

  // Where no rail was recognised, the first thing to try is to look anyway.
  const canReportMissed =
    result !== null && result.verdict !== "damage" && result.railDetection !== "no_rail" && !analysis.isPending;
  const isMissed = canReportMissed && missedIn === key;

  const railCrop = cropChoice?.photo === key ? cropChoice.mode : "auto";

  // It was still on its way when the page was left, or it failed: wait for the same answer.
  const { mutate, isPending, isError, variables } = analysis;
  const unanswered = before?.request;
  useEffect(() => {
    if (unanswered) mutate(unanswered);
  }, [unanswered, mutate]);

  const request = isPending || isError ? variables : null;
  useEffect(() => {
    // Looking at the stored result of a test photo leaves nothing behind.
    if (!key || !(upload || live || request)) return;
    const page = { upload, railCrop, view, focus: chosenFocus, isMissed: missedIn === key, result: live, request };
    unsaved.keep(key, { page });
    // `live` is a new object every time, and changes with its analysis.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsaved, key, upload, railCrop, view, chosenFocus, missedIn, live?.analysis, request]);

  const inspect = (next: Photo, mode: RailCropMode) => {
    askForFocus();
    setFocus(null);
    setPrevious(live);
    analysis.start(next, mode);
  };
  const inspectAgain = (mode = railCrop) => {
    if (!photo) return;
    setCropChoice({ photo: keyOf(photo), mode });
    inspect(photo, mode);
  };
  const input = usePhotoInput((next) => {
    setRestored(null);
    setUpload(next);
    setView("photo");
    setParams({}, { replace: true });
    window.scrollTo(0, 0);
    inspect(next.file, "auto");
  });
  const clear = () => {
    setRestored(null);
    setUpload(null);
    setView("photo");
    setFocus(null);
    input.clearProblem();
    setPrevious(null);
    setCropChoice(null);
    analysis.reset();
  };
  const chooseSample = (id: string) => {
    clear();
    askForFocus();
    setParams({ sample: id }, { replace: true });
  };
  const discard = () => {
    if (key) unsaved.forget(key);
    clear();
    setParams({}, { replace: true });
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("h1")?.focus();
  };

  const strip = samples.isError ? (
    <InlineNotice tone="problem" action={{ label: ui.common.retry, onClick: () => void samples.refetch() }}>
      {ui.inspect.samplesMissing}
    </InlineNotice>
  ) : (
    <section>
      <h2 className={cn("mb-2 font-semibold", !src && "text-xl")}>
        {src ? strings.otherTestPhotos : strings.testPhotos}
      </h2>
      <div className={cn("-mx-4 md:mx-0", src ? "h-28" : "h-44 lg:h-60")}>
        {samples.data && (
          <RailStrip
            frames={framesFromSamples(samples.data, ui.inspect.sampleFrame)}
            label={strings.otherTestPhotos}
            onSelect={chooseSample}
            selectedId={sample?.id}
            play={false}
            className="h-full"
          />
        )}
      </div>
    </section>
  );
  const problem = input.problem && <InlineNotice tone="problem">{input.problem}</InlineNotice>;

  return (
    <>
      <PageHeader title={ui.inspect.title} className="empty:hidden" />
      {restored && photo && (
        <InlineNotice action={{ label: strings.discard, onClick: discard }} className="mx-4 mt-4 md:mx-6 md:mt-6">
          {strings.stillHere}
        </InlineNotice>
      )}
      {/* On a phone: verdict, photo, form. On a wide screen the photo takes the left side. */}
      <div className="grid gap-x-8 gap-y-5 p-4 md:p-6 lg:grid-cols-[minmax(0,3fr),minmax(0,2fr)] lg:grid-rows-[auto,1fr]">
        {photo && src ? (
          <>
            <div className="min-w-0 lg:col-start-2">
              {analysis.isPending && <Progress hasResult={result !== null} />}
              {/* In the place of the verdict and not under the photo, which can be as tall as the window. */}
              {analysis.isError && (
                <ErrorNotice
                  error={analysis.error}
                  action="inspect"
                  onRetry={isPointless(analysis.error) ? undefined : () => inspectAgain()}
                  className={result ? "mb-5" : "lg:mb-8"}
                >
                  {slowUpload(analysis.error, "inspect")}
                </ErrorNotice>
              )}
              {result && (
                <Verdict
                  result={result}
                  focus={focus}
                  onFocusChange={(index) => {
                    setFocus(index);
                    setView("closeup");
                  }}
                  headingRef={headingRef}
                />
              )}
              {/* Beside the verdict, because an unusual crop can be the reason for a strange one. */}
              {live && live.railCrop !== "auto" && !analysis.isPending && (
                <div className="mt-4">
                  <PhotoNote
                    text={strings.cropUsed(live.railCrop)}
                    action={strings.cropAutomatic}
                    onAction={() => inspectAgain("auto")}
                  />
                </div>
              )}
              {/* The check that recognises a rail is sometimes wrong, and the person has seen the track. */}
              {live?.analysis.railDetection === "no_rail" && !analysis.isPending && (
                <div className="mt-4">
                  <PhotoNote
                    text={strings.noRail}
                    action={strings.noRailAction}
                    onAction={() => inspectAgain("always")}
                  />
                </div>
              )}
              {canReportMissed && (
                <div className="mt-4">
                  <PhotoNote
                    text={correct.missed.question}
                    action={
                      isMissed ? correct.missed[result.primary ? "cancelJoint" : "cancel"] : correct.missed.action
                    }
                    onAction={() => setMissedIn(isMissed ? null : key)}
                  />
                </div>
              )}
              {!result && !analysis.isPending && (
                <div className="hidden lg:block">
                  <KnownClasses />
                </div>
              )}
            </div>
            <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
              {problem}
              <PhotoView
                src={src}
                title={result?.primary?.displayName ?? sample?.title ?? ui.inspect.viewPhoto}
                size={result?.imageSize ?? upload?.size ?? UNKNOWN_SIZE}
                result={result}
                isInspecting={analysis.isPending}
                view={view}
                onViewChange={setView}
                focus={focus}
                fileLabel={sample ? strings.ownPhoto : ui.inspect.changePhoto}
                onFile={input.accept}
              />
              {isStored && !analysis.isPending && (
                <PhotoNote
                  text={`${ui.inspect.storedLabel}. ${ui.inspect.storedExplanation}`}
                  action={ui.inspect.inspectAgain}
                  onAction={() => inspectAgain()}
                />
              )}
              {result && (
                <HowDecided
                  key={src}
                  src={src}
                  result={result}
                  isStored={isStored}
                  usedCrop={live?.railCrop ?? "auto"}
                  railCrop={railCrop}
                  onRailCropChange={(mode) => setCropChoice({ photo: keyOf(photo), mode })}
                  onInspectAgain={() => inspectAgain()}
                  isInspecting={analysis.isPending}
                />
              )}
              {strip}
            </div>
            {result && (result.primary || isMissed) && (
              <SaveArea>
                <SaveForm
                  // One form per photo: inspecting the same photo again keeps what was typed.
                  key={src}
                  photo={keyOf(photo)}
                  finding={(live?.analysis ?? sample)!}
                  severity={result.primary?.severity ?? null}
                  isJoint={result.verdict === "joint"}
                  isMissed={isMissed}
                  place={sample?.location}
                  origin={upload?.origin}
                  onInspectAgain={() => inspectAgain()}
                  isInspecting={analysis.isPending}
                />
              </SaveArea>
            )}
          </>
        ) : (
          <>
            {/* Most visitors have no rail photo, so the test photos come first. */}
            <div className="min-w-0 lg:col-span-2">{strip}</div>
            <div className="min-w-0 space-y-4">
              {problem}
              <PhotoStart input={input} />
            </div>
            <KnownClasses />
          </>
        )}
      </div>
    </>
  );
}

/** A sentence about the result on screen, with what to do about it. */
function PhotoNote({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <p className="max-w-[62ch] flex-1 basis-72 text-muted-foreground">{text}</p>
      <Button variant="outline" onClick={onAction}>
        {action}
      </Button>
    </div>
  );
}

/** `primary` is a copy of one of the detections. */
const primaryIndex = (result: InspectionResult | null): number =>
  Math.max(0, result?.detections.findIndex(({ box }) => String(box) === String(result.primary?.box)) ?? 0);

const isPointless = (error: unknown) =>
  error instanceof ApiError && error.status !== null && POINTLESS_TO_RETRY.includes(error.status);

function useObjectUrl(file: File | null): string | null {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

/**
 * Moves the focus to the verdict when a result arrives that the visitor asked for on this page. Not when the page opens
 * with a sample: then the focus belongs to the title.
 */
function useResultFocus(result: InspectionResult | null, isPending: boolean) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** Counts the requests, because the answer can be the result that is already on screen. */
  const [asked, setAsked] = useState(0);
  const answered = useRef(0);
  useEffect(() => {
    if (answered.current === asked || !result || isPending) return;
    answered.current = asked;
    headingRef.current?.focus();
  }, [asked, result, isPending]);
  return { headingRef, askForFocus: () => setAsked((count) => count + 1) };
}

/** Before there is a photo. The whole page takes a dropped or pasted one, this only says so. */
function PhotoStart({ input }: { input: ReturnType<typeof usePhotoInput> }) {
  const { maxUploadMb } = useMeta();
  return (
    <section
      className={cn(
        "flex flex-col items-start justify-end gap-4 md:min-h-72 md:border md:border-dashed md:border-input md:bg-card md:p-8",
        input.isDragging && "md:border-solid md:border-ring md:bg-accent",
      )}
    >
      <div>
        <h2 className="hidden text-2xl font-semibold md:block">
          {/* Nobody drops or pastes a photo on a phone. */}
          {ui.inspect.drop}
        </h2>
        <p className="text-muted-foreground md:mt-1">
          {ui.inspect.tip} {ui.inspect.formats(maxUploadMb)}
        </p>
      </div>
      <PhotoButtons onFile={input.accept} disabled={input.isPreparing} />
      <p role="status" className={input.isPreparing ? undefined : "sr-only"}>
        {input.isPreparing && strings.preparing}
      </p>
    </section>
  );
}

/** One honest sentence. The server has no stages to report, so none are made up. */
function Progress({ hasResult }: { hasResult: boolean }) {
  const { status } = useServer();
  const [startedAt] = useState(Date.now);
  const seconds = useElapsed(startedAt);
  const isWaiting = status !== "ready";
  const showSeconds = seconds >= SHOW_SECONDS_AFTER;
  return (
    <div className={cn(hasResult && "mb-4 border-b pb-4")}>
      {/* The seconds are not in the live region: a screen reader would read every one of them. */}
      <p role="status" className="sr-only">
        {ui.inspect.inspecting}
      </p>
      <p aria-hidden="true" className={cn("font-semibold tabular-nums", !hasResult && "text-xl lg:text-2xl")}>
        {showSeconds ? ui.inspect.inspectingFor(seconds) : ui.inspect.inspecting}
      </p>
      {isWaiting && <p className="mt-1 max-w-[56ch]">{ui.server.photoWaiting}</p>}
    </div>
  );
}

/** The form, and on small screens a button that leads to it from the photo until it is in view. */
function SaveArea({ children }: { children: React.ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const [isInView, setInView] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), {
      rootMargin: "0px 0px -25% 0px",
    });
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, []);

  const goToForm = () => {
    const heading = area.current?.querySelector("h2");
    heading?.scrollIntoView();
    heading?.focus({ preventScroll: true });
  };

  return (
    <>
      <div ref={area} className="min-w-0 border-t pt-5 lg:col-start-2">
        {children}
      </div>
      {!isInView && (
        <div className="sticky bottom-0 z-20 -mx-4 border-t bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:-mx-6 lg:hidden">
          <Button size="lg" className="w-full" onClick={goToForm}>
            {ui.inspect.placeOnMap}
          </Button>
        </div>
      )}
    </>
  );
}
