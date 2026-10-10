import { AlertTriangle, CheckCircle2, Layers, Wrench } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { defectStats } from "@/lib/defects";
import type { Defect } from "@/lib/types";

export function DashboardStats({ defects, isLoading }: { defects: Defect[]; isLoading: boolean }) {
  const stats = defectStats(defects);
  const cards = [
    {
      label: "Open defects",
      value: stats.open,
      hint: `${stats.total} recorded in total`,
      icon: Layers,
      tone: "text-foreground",
    },
    {
      label: "Need attention",
      value: stats.urgent,
      hint: `${stats.critical} critical, open`,
      icon: AlertTriangle,
      tone: "text-red-600 dark:text-red-400",
    },
    {
      label: "Repairs planned",
      value: stats.inProgress,
      hint: "Scheduled or in progress",
      icon: Wrench,
      tone: "text-violet-600 dark:text-violet-400",
    },
    {
      label: "Resolved",
      value: stats.resolvedLast30Days,
      hint: "In the last 30 days",
      icon: CheckCircle2,
      tone: "text-emerald-600 dark:text-emerald-400",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(({ label, value, hint, icon: Icon, tone }) => (
        <Card key={label}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              {label}
              <Icon className={`h-4 w-4 ${tone}`} />
            </div>
            {isLoading ? (
              <Skeleton className="mt-2 h-8 w-12" />
            ) : (
              <div className={`mt-1 text-2xl font-bold ${tone}`}>{value}</div>
            )}
            <p className="text-xs text-muted-foreground">{hint}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
