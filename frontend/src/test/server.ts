/** A small stand-in for the API and the files stored with the site. Tests override single handlers. */
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import * as data from "@/test/fixtures";
import { API_URL } from "@/lib/api/client";

export const url = (path: string) => `${API_URL}${path}`;
export const stored = (path: string) => `${window.location.origin}/samples/${path}`;

export const failure = (status: number, detail = "", headers: Record<string, string> = {}) =>
  HttpResponse.json({ detail }, { status, headers });

export const server = setupServer(
  http.get(url("/ready"), () => HttpResponse.json({ ready: true, database: true, models: true })),
  http.get(url("/meta"), () => HttpResponse.json(data.meta)),
  http.get(url("/auth/me"), () => HttpResponse.json(data.demoUser)),
  http.post(url("/auth/demo"), () =>
    HttpResponse.json({ accessToken: "demo-token", tokenType: "bearer", user: data.demoUser }),
  ),
  http.get(url("/defects"), () => HttpResponse.json(data.page(data.defectA, data.defectB))),
  http.get(url("/defects/:id"), ({ params }) => {
    const defect = [data.defectA, data.defectB].find(({ id }) => id === params.id);
    return defect ? HttpResponse.json(defect) : failure(404, "Defect not found");
  }),
  http.get(url("/reports"), () => HttpResponse.json([data.report])),
  http.post(url("/analyses"), () => HttpResponse.json(data.analysis, { status: 201 })),
  http.get(stored("manifest.json"), () => HttpResponse.json(data.samples)),
  http.get(stored("demo.json"), () => HttpResponse.json(data.demoSnapshot)),
  http.get(stored(":photo"), () => HttpResponse.arrayBuffer(new ArrayBuffer(8))),
  http.get(`${window.location.origin}/rail-network.geojson`, () =>
    HttpResponse.json({ type: "FeatureCollection", features: [] }),
  ),
);

/** The server is asleep: requests fail at the network level. */
export const asleep = http.all(url("/*"), () => HttpResponse.error());
