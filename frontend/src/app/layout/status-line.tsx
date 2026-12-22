import { useServer, useSession } from "@/app/services";
import { useMeta } from "@/app/use-meta";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ui } from "@/content/ui";
import { useElapsed } from "@/lib/use-seconds";
import { cn } from "@/lib/utils";

/**
 * One line about where the data comes from: the state of the server while it is not answering, otherwise what is real
 * in the demo. The only place in the app that says either, so they never pile up.
 */
export function StatusLine({ className }: { className?: string }) {
  const { isDemo } = useSession();
  const { status, waitingSince, retry } = useServer();
  const seconds = useElapsed(status === "waking" ? waitingSince : null);
  const away = status === "waking" || status === "offline";
  if (!away && !isDemo) return null;

  return (
    <div className={cn("flex min-w-0 items-center gap-2 text-sm text-muted-foreground", className)}>
      <p role="status" className={cn("truncate", !away && "sr-only")}>
        {status === "waking" && (
          <>
            <span className={cn(isDemo && "lg:hidden")}>{ui.server.starting}</span>
            {isDemo && <span className="max-lg:hidden">{ui.server.startingWithRecords}</span>}{" "}
            <span className="tabular-nums" aria-hidden="true">
              {seconds} s
            </span>
          </>
        )}
        {status === "offline" && (
          <span className="font-semibold text-foreground">
            <span className={cn(isDemo && "lg:hidden")}>{ui.server.offline}</span>
            {isDemo && <span className="max-lg:hidden">{ui.server.offlineWithRecords}</span>}
          </span>
        )}
      </p>
      {status === "offline" && (
        <button type="button" onClick={retry} className="h-9 shrink-0 px-1 font-semibold text-link underline">
          {ui.common.retry}
        </button>
      )}
      {!away && <DemoNote />}
    </div>
  );
}

function DemoNote() {
  const { demoTtlHours } = useMeta();
  return (
    <Popover>
      <p className="truncate max-lg:hidden">{ui.demo.notice(demoTtlHours)}</p>
      <p className="truncate lg:hidden">{ui.demo.noticeShort}.</p>
      <PopoverTrigger className="h-9 shrink-0 text-link underline">{ui.demo.aboutLink}</PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-80 max-w-[calc(100vw-1.5rem)] space-y-2">
        <p>{ui.demo.about}</p>
        <p className="text-muted-foreground lg:hidden">{ui.demo.notice(demoTtlHours)}</p>
      </PopoverContent>
    </Popover>
  );
}
