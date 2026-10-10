import { useEffect, useState } from "react";
import {
  ArrowRight,
  Camera,
  Crop,
  Cpu,
  Github,
  Loader2,
  LogIn,
  MapPinned,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { BrandMark, BrandName } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { endpoints, errorMessage } from "@/lib/api";
import { AUTHOR, METRICS, MODEL_COMPARISON, PER_CLASS, REPO_URL, STACK } from "@/lib/project";

const sample = (path: string) => `${import.meta.env.BASE_URL}samples/${path}`;

const STEPS = [
  {
    icon: Camera,
    title: "Capture",
    text: "Upload a rail photo from the web app or the desktop field tool, taken by an inspection camera or a phone.",
  },
  {
    icon: Crop,
    title: "Find the rail",
    text: "A YOLOv8n model locates the rail in colour photos. The crop is turned upright to match the training images.",
  },
  {
    icon: ScanSearch,
    title: "Detect defects",
    text: "A 3M-parameter YOLOv8n model, served with ONNX Runtime on CPU, finds squats, squat clusters and joints.",
  },
  {
    icon: Wrench,
    title: "Act on it",
    text: "Every defect lands on the network map with its photo. Teams schedule repairs, add notes and file reports.",
  },
];

const V1 = [
  "4,412 rail images labelled in Roboflow (4 classes)",
  "Compared a ResNet-50 classifier with YOLOv8 n / x / l / m detectors",
  "Shipped a 26M-parameter YOLOv8m, a PyQt desktop app and a React dashboard",
];

const V2 = [
  "One deployable system: inference moved into the API, no PyTorch on the server",
  `Re-scored every 2025 model on the untouched test set: the ${MODEL_COMPARISON.deployed.params}-parameter ${MODEL_COMPARISON.deployed.name} beat the shipped ${MODEL_COMPARISON.previous.name} (${MODEL_COMPARISON.deployed.mAP50} vs ${MODEL_COMPARISON.previous.mAP50.toFixed(3)} mAP@50) at 3× the speed`,
  "Fixed train/serve mismatches: grayscale input, validation-tuned padding, rail crop only where it helps",
  "Secured API: JWT roles, rate limits, sandboxed public demo, 50 automated tests",
  "Photos stored with each defect, live map of Algeria's rail network, repair workflow, desktop field client",
];

const SHOWCASE = [
  { file: "squats-1.jpg", caption: "Squat" },
  { file: "ssquats-1.jpg", caption: "Squat cluster" },
  { file: "joint-1.jpg", caption: "Rail joint" },
  { file: "healthy-1.jpg", caption: "Healthy rail" },
];

const DISPLAY: Record<string, string> = {
  SSquats: "Squat cluster",
  Squats: "Squat",
  Joint: "Rail joint",
  Healthy: "Healthy",
};

export default function LandingPage() {
  const { user, loginDemo } = useAuth();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);

  // Free hosting puts the API to sleep; start waking it while the visitor reads.
  useEffect(() => {
    endpoints.health().catch(() => undefined);
  }, []);

  const startDemo = async () => {
    if (user) return navigate("/detect");
    setStarting(true);
    try {
      await loginDemo();
      navigate("/detect");
    } catch (error) {
      toast.error(errorMessage(error, "Could not start the demo"));
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Link to="/" className="flex items-center gap-2">
            <BrandMark />
            <BrandName className="hidden sm:inline" />
          </Link>
          <nav className="ml-6 hidden gap-5 text-sm text-muted-foreground md:flex">
            <a href="#how" className="hover:text-foreground">
              How it works
            </a>
            <a href="#results" className="hover:text-foreground">
              Results
            </a>
            <a href="#story" className="hover:text-foreground">
              Story
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <Button variant="ghost" size="sm" asChild>
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                <Github className="mr-1.5 h-4 w-4" />
                Code
              </a>
            </Button>
            {user ? (
              <Button size="sm" asChild>
                <Link to="/dashboard">Open dashboard</Link>
              </Button>
            ) : (
              <Button variant="outline" size="sm" asChild>
                <Link to="/login">
                  <LogIn className="mr-1.5 h-4 w-4" />
                  Sign in
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:grid-cols-[1.1fr,1fr] lg:py-20">
        <div className="space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border bg-muted/50 px-3 py-1 text-xs text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            PFC internship project at CDTA · rebuilt in 2026
          </div>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Spot rail defects <span className="text-primary">before they become failures.</span>
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">
            Rail View Guardian turns inspection photos into maintenance work. A two-stage computer-vision pipeline finds
            the rail, detects squats and joints, and puts every defect on a map for repair teams.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" onClick={startDemo} disabled={starting}>
              {starting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ScanSearch className="mr-2 h-4 w-4" />}
              {starting ? "Waking up the server…" : "Try the live demo"}
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                <Github className="mr-2 h-4 w-4" />
                View the code
              </a>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            No sign-up. The demo runs the real models on your own photos or on samples.
          </p>
        </div>

        <Card className="overflow-hidden shadow-lg">
          <CardContent className="space-y-3 p-4">
            <div className="grid grid-cols-[1fr,auto,0.45fr] items-center gap-3">
              <figure className="space-y-1">
                <img
                  src={sample("field-1.jpg")}
                  alt="Field photo of a rail joint"
                  className="aspect-square w-full rounded-md object-cover"
                />
                <figcaption className="text-xs text-muted-foreground">Field photo</figcaption>
              </figure>
              <ArrowRight className="h-5 w-5 text-muted-foreground" />
              <figure className="space-y-1">
                <img
                  src={sample("results/field-1.jpg")}
                  alt="Rail crop with the joint detected"
                  className="h-full max-h-[260px] w-full rounded-md bg-muted object-contain"
                />
                <figcaption className="text-xs text-muted-foreground">Rail crop + detection</figcaption>
              </figure>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {SHOWCASE.map((item) => (
                <figure key={item.file} className="space-y-1">
                  <img
                    src={sample(`results/${item.file}`)}
                    alt={`Model output: ${item.caption}`}
                    className="aspect-square w-full rounded object-cover"
                  />
                  <figcaption className="truncate text-[11px] text-muted-foreground">{item.caption}</figcaption>
                </figure>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">Actual model outputs on test images.</p>
          </CardContent>
        </Card>
      </section>

      <section id="how" className="border-y bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-2xl font-bold tracking-tight">How it works</h2>
          <p className="mt-1 text-muted-foreground">From a photo to a repair report in four steps.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <Card key={title}>
                <CardContent className="space-y-2 p-5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">Step {i + 1}</span>
                  </div>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="text-sm text-muted-foreground">{text}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section id="results" className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-2xl font-bold tracking-tight">Results</h2>
        <p className="mt-1 text-muted-foreground">
          Deployed model, measured on {METRICS.testImages} held-out test images with the exact code the API runs.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              value: METRICS.mAP50.toFixed(3),
              label: "mAP@50",
              hint: `${METRICS.defectsOnlyMAP50.toFixed(3)} on defect classes only`,
            },
            {
              value: METRICS.mAP50_95.toFixed(3),
              label: "mAP@50-95",
              hint: `precision ${METRICS.precision.toFixed(2)} · recall ${METRICS.recall.toFixed(2)}`,
            },
            {
              value: `~${METRICS.cpuMs} ms`,
              label: "per image on CPU",
              hint: "defect model on a laptop CPU, no GPU needed",
            },
            {
              value: `${METRICS.modelMb} MB`,
              label: "model size",
              hint: `YOLOv8n, ${METRICS.modelParamsM}M parameters`,
            },
          ].map((m) => (
            <Card key={m.label}>
              <CardContent className="p-5">
                <div className="text-3xl font-bold tracking-tight text-primary">{m.value}</div>
                <div className="font-medium">{m.label}</div>
                <div className="text-xs text-muted-foreground">{m.hint}</div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr,1fr]">
          <Card>
            <CardContent className="space-y-3 p-5">
              <h3 className="font-semibold">Per class (mAP@50)</h3>
              {PER_CLASS.map((c) => (
                <div key={c.label} className="flex items-center gap-3 text-sm">
                  <span className="w-28 shrink-0">{DISPLAY[c.label]}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${c.mAP50 * 100}%` }} />
                  </div>
                  <span className="w-12 text-right tabular-nums">{c.mAP50.toFixed(3)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-2 p-5 text-sm text-muted-foreground">
              <h3 className="font-semibold text-foreground">Read these numbers carefully</h3>
              <p>
                Test images come from the same sources as the training data, so expect lower accuracy on photos from
                other cameras. In this dataset each image source mostly carries one class, which makes the task easier
                than it looks.
              </p>
              <p>
                "Healthy" is labelled as one box covering the whole image, which inflates the average; the defect
                classes alone reach {METRICS.defectsOnlyMAP50.toFixed(3)} mAP@50. Squats are the hardest to outline
                precisely.
              </p>
              <p>The dataset's "SSquats" label is not documented; the app shows it as "Squat cluster".</p>
            </CardContent>
          </Card>
        </div>
      </section>

      <section id="story" className="border-y bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-2xl font-bold tracking-tight">The story</h2>
          <div className="mt-8 grid gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="space-y-3 p-5">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">2025 · v1</div>
                <h3 className="text-lg font-semibold">End-of-cycle project (PFC) at CDTA</h3>
                <p className="text-sm text-muted-foreground">
                  Built during our internship at the Centre de Développement des Technologies Avancées, as a team of
                  five USTHB students.
                </p>
                <ul className="space-y-1.5 text-sm">
                  {V1.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground" />
                      {item}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
            <Card className="border-primary/40">
              <CardContent className="space-y-3 p-5">
                <div className="text-xs font-medium uppercase tracking-wide text-primary">2026 · v2</div>
                <h3 className="text-lg font-semibold">Rebuilt as one production-ready system</h3>
                <p className="text-sm text-muted-foreground">Same data and 2025 models, re-engineered end to end.</p>
                <ul className="space-y-1.5 text-sm">
                  {V2.map((item) => (
                    <li key={item} className="flex gap-2">
                      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      {item}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>

          <div className="mt-8 flex flex-wrap gap-2">
            {STACK.map((tech) => (
              <span key={tech} className="rounded-full border bg-background px-3 py-1 text-xs">
                {tech}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 text-center">
        <h2 className="text-2xl font-bold tracking-tight">See it on your own photos</h2>
        <p className="mx-auto mt-2 max-w-xl text-muted-foreground">
          Run a detection, put the defect on the map and walk it through the repair workflow.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button size="lg" onClick={startDemo} disabled={starting}>
            {starting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MapPinned className="mr-2 h-4 w-4" />}
            Open the demo
          </Button>
        </div>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-muted-foreground md:flex-row md:items-center md:justify-between">
          <span className="flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5" />
            Rail View Guardian by{" "}
            <a href={AUTHOR.github} target="_blank" rel="noreferrer" className="underline">
              {AUTHOR.name}
            </a>
          </span>
          <span>Map and rail network data © OpenStreetMap contributors</span>
        </div>
      </footer>
    </div>
  );
}
