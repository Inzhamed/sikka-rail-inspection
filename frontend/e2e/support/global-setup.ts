import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { startApi } from "./api";
import { BASE_PATH, publish } from "./environment";
import { buildSite, deleteSite, portOf, serveSite } from "./site";

/** The build contains the address of the API, so its port has to be known before the API starts. */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = portOf(server);
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** Builds the site, serves it, and runs the real API next to it. Returns the function that ends all of it. */
export default async function setup(): Promise<() => Promise<void>> {
  const port = await freePort();
  const apiUrl = `http://127.0.0.1:${port}/api`;
  const site = await serveSite();
  const siteOrigin = `http://127.0.0.1:${portOf(site)}`;
  const admin = { email: "admin@example.com", password: randomBytes(12).toString("base64url") };

  const closeSite = async () => {
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    await deleteSite();
  };
  const [api, build] = await Promise.allSettled([startApi({ port, siteOrigin, admin }), buildSite(apiUrl)]);
  if (api.status === "rejected" || build.status === "rejected") {
    await closeSite();
    if (api.status === "fulfilled") await api.value();
    throw api.status === "rejected" ? api.reason : (build as PromiseRejectedResult).reason;
  }

  publish({ siteUrl: siteOrigin + BASE_PATH, apiUrl, admin });
  return async () => {
    await closeSite();
    await api.value();
  };
}
