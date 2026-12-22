import { useServer } from "@/app/services";
import { InlineNotice } from "@/components/inline-notice";
import { ui } from "@/content/ui";
import { useElapsed } from "@/lib/use-seconds";

interface ServerNoticeProps {
  /** Text while the server starts, for a page that has something stored to show meanwhile. */
  starting?: string;
  offline?: string;
  className?: string;
}

/** Says that the server is starting or gone. Renders nothing while it answers, and for the first 2 seconds. */
export function ServerNotice({
  starting = ui.server.starting,
  offline = ui.server.offline,
  className,
}: ServerNoticeProps) {
  const { status, waitingSince, retry } = useServer();
  const seconds = useElapsed(status === "waking" ? waitingSince : null);
  if (status === "waking") {
    return (
      <InlineNotice className={className}>
        {starting}{" "}
        <span className="tabular-nums text-muted-foreground" aria-hidden="true">
          {seconds} s
        </span>
      </InlineNotice>
    );
  }
  if (status === "offline") {
    return (
      <InlineNotice tone="problem" className={className} action={{ label: ui.common.retry, onClick: retry }}>
        {offline}
      </InlineNotice>
    );
  }
  return null;
}
