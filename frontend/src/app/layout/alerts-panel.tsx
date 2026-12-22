import { Bell } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { SeverityMark } from "@/components/severity-mark";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ui } from "@/content/ui";
import { useDefects } from "@/features/defects/queries";
import { isWithinDays, relativeTime } from "@/lib/dates";
import { placeName } from "@/lib/cities";
import { byUrgency } from "@/lib/defects";
import { MARKS, isOpen } from "@/lib/severity";
import { local } from "@/lib/storage";

const SEEN_KEY = "sikka.alerts-seen-at";
const WINDOW_DAYS = 7;
const MAX_LISTED = 12;

/** Open critical and high defects found in the last week. */
export function AlertsPanel() {
  const { data } = useDefects();
  const [open, setOpen] = useState(false);
  const [seenAt, setSeenAt] = useState(() => Number(local.get(SEEN_KEY) ?? 0));

  const alerts = (data?.items ?? [])
    .filter((d) => isOpen(d) && (d.severity === "critical" || d.severity === "high"))
    .filter((d) => isWithinDays(d.detectedAt, WINDOW_DAYS))
    .sort(byUrgency);
  const unread = alerts.filter((d) => new Date(d.detectedAt).getTime() > seenAt).length;

  const markRead = () => {
    const now = Date.now();
    local.set(SEEN_KEY, String(now));
    setSeenAt(now);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" className="px-3" aria-label={ui.map.alertsUnread(unread)}>
          <Bell aria-hidden="true" />
          {unread > 0 && <span className="tabular-nums">{unread}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-1rem)] p-0" align="end">
        <div className="flex min-h-11 items-center justify-between gap-2 border-b px-3">
          <h2 className="font-semibold">{ui.map.alerts}</h2>
          {unread > 0 && (
            <Button variant="ghost" size="sm" onClick={markRead}>
              {ui.map.alertsMarkRead}
            </Button>
          )}
        </div>
        {alerts.length ? (
          <ul className="max-h-80 overflow-y-auto py-1">
            {alerts.slice(0, MAX_LISTED).map((defect) => (
              <li key={defect.id}>
                <Link
                  to={`/map?defect=${defect.id}`}
                  onClick={() => setOpen(false)}
                  className="flex items-start gap-3 px-3 py-2 hover:bg-accent"
                >
                  <SeverityMark mark={defect.severity} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="block font-semibold">{defect.displayName}</span>
                    <span className="block text-sm text-muted-foreground">
                      {MARKS[defect.severity].label}, {placeName(defect.location)}, {relativeTime(defect.detectedAt)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-4 text-muted-foreground">{ui.map.alertsEmpty}</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
