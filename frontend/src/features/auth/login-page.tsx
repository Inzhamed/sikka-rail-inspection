import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { useSession } from "@/app/services";
import { useMeta } from "@/app/use-meta";
import { InlineNotice } from "@/components/inline-notice";
import { Nameplate } from "@/components/nameplate";
import { ServerNotice } from "@/components/server-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ui } from "@/content/ui";
import { ApiError, errorReason } from "@/lib/api/error";
import { sampleUrl } from "@/lib/images";
import { usePageHeading } from "@/lib/use-page-heading";

const DEFAULT_DESTINATION = "/map";

interface From {
  pathname: string;
  search: string;
  /** Set by the settings page: this session ended because its password changed. */
  state?: { passwordChanged?: boolean } | null;
}

export default function LoginPage() {
  const { user, ended, signIn, startDemo } = useSession();
  const { demoEnabled } = useMeta();
  const heading = usePageHeading();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The page that asked for a session, with its query string: /map?defect=1 opens that defect after signing in.
  const from = (location.state as { from?: From } | null)?.from;
  if (user) return <Navigate to={from ? from.pathname + from.search : DEFAULT_DESTINATION} replace />;

  const submit = async () => {
    setPending(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (reason) {
      const wrong = reason instanceof ApiError && reason.status === 401;
      setError(wrong ? ui.login.wrongCredentials : errorReason(reason));
    } finally {
      setPending(false);
    }
  };

  const changed = from?.state?.passwordChanged === true;
  const notice = changed
    ? ui.login.passwordChanged
    : ended === "expired"
      ? ui.login.signInAgain
      : ended === "demo-disabled"
        ? ui.login.demoDisabled
        : undefined;
  // Someone whose own session ended came for that account, not for the demo.
  const showDemo = demoEnabled && ended !== "demo-disabled" && ended !== "expired";

  return (
    <div className="min-h-dvh bg-card lg:grid lg:grid-cols-[minmax(28rem,2fr),3fr]">
      <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-md flex-col justify-center gap-6 p-4 md:p-8">
        <Link to="/" className="self-start">
          <Nameplate className="h-20" />
        </Link>
        <h1 {...heading} className="text-2xl font-semibold">
          {ui.login.title}
        </h1>
        {notice && <InlineNotice className="bg-background">{notice}</InlineNotice>}
        <ServerNotice className="bg-background" />
        {showDemo && (
          <div className="space-y-2">
            <Button size="lg" className="w-full" onClick={startDemo}>
              {ui.login.openDemo}
            </Button>
            <p className="text-muted-foreground">{ui.login.demoHint}</p>
          </div>
        )}
        <form
          className={showDemo ? "space-y-4 border-t pt-6" : "space-y-4"}
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {showDemo && <h2 className="text-xl font-semibold">{ui.login.staff}</h2>}
          {error && (
            <InlineNotice tone="problem" className="bg-background">
              {error}
            </InlineNotice>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="email">{ui.login.email}</Label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">{ui.login.password}</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <Button type="submit" variant={showDemo ? "outline" : "default"} className="w-full" disabled={pending}>
            {pending ? ui.login.submitting : ui.login.submit}
          </Button>
        </form>
      </main>
      {/* A rail joint: the gap in the bottom line of the name plate. Not loaded where it is hidden. */}
      <img
        src={sampleUrl("field-1.jpg")}
        alt=""
        loading="lazy"
        className="sticky top-0 hidden h-dvh w-full object-cover lg:block"
      />
    </div>
  );
}
