import { useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Bell } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { useDefects } from "@/hooks/use-api";
import { SEVERITY_COLOR, isOpen, locationLabel } from "@/lib/defects";

const SEEN_KEY = "rvg.alerts-seen-at";
const WINDOW_DAYS = 7;

/** Open high/critical defects detected in the last week. */
export function AlertsPanel() {
  const { data: defects = [] } = useDefects();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [seenAt, setSeenAt] = useState(() => Number(localStorage.getItem(SEEN_KEY) ?? 0));

  const alerts = useMemo(() => {
    const since = Date.now() - WINDOW_DAYS * 24 * 3600 * 1000;
    return defects
      .filter((d) => isOpen(d) && (d.severity === "critical" || d.severity === "high"))
      .filter((d) => new Date(d.detectedAt).getTime() > since)
      .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
  }, [defects]);
  const unread = alerts.filter((d) => new Date(d.detectedAt).getTime() > seenAt).length;

  const markRead = () => {
    const now = Date.now();
    localStorage.setItem(SEEN_KEY, String(now));
    setSeenAt(now);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Alerts (${unread} new)`}>
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
              {unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end">
        <div className="flex items-center justify-between p-3 pb-2">
          <div>
            <h3 className="text-sm font-medium">Alerts</h3>
            <p className="text-xs text-muted-foreground">Open high-severity defects, last {WINDOW_DAYS} days</p>
          </div>
          {unread > 0 && (
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={markRead}>
              Mark read
            </Button>
          )}
        </div>
        <Separator />
        <div className="max-h-80 overflow-auto">
          {alerts.length ? (
            alerts.slice(0, 12).map((defect) => (
              <button
                key={defect.id}
                type="button"
                className="block w-full p-3 text-left hover:bg-muted/60"
                onClick={() => {
                  setOpen(false);
                  navigate(`/dashboard?defect=${defect.id}`);
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <span className="h-2 w-2 rounded-full" style={{ background: SEVERITY_COLOR[defect.severity] }} />
                    {defect.displayName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDistanceToNow(new Date(defect.detectedAt), { addSuffix: true })}
                  </span>
                </div>
                <div className="pl-4 text-xs text-muted-foreground">{locationLabel(defect)}</div>
              </button>
            ))
          ) : (
            <div className="p-6 text-center text-sm text-muted-foreground">No urgent defects this week.</div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
