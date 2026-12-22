import type { DefectQuery } from "@/lib/api/types";

/** First part of the key of files that ship with the site. They stay cached when someone else signs in. */
export const STATIC_KEY = "static";

export const queryKeys = {
  samples: [STATIC_KEY, "samples"],
  demoSnapshot: [STATIC_KEY, "demo-snapshot"],
  railNetwork: [STATIC_KEY, "rail-network"],
  meta: ["meta"],
  defectLists: ["defects", "list"],
  defectList: (query: DefectQuery) => ["defects", "list", query],
  defect: (id: string) => ["defects", "detail", id],
  defects: ["defects"],
  reports: ["reports"],
  users: ["users"],
} as const;
