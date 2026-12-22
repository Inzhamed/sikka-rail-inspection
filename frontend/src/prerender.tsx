/**
 * Renders the landing page to HTML after a build (build/prerender.ts), so its text and photos appear before any
 * script has loaded. main.tsx then takes over the same tree, which is why everything here goes through <App>.
 */
import { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToPipeableStream } from "react-dom/server";
import { StaticRouter } from "react-router";
import { Writable } from "node:stream";
import { App } from "@/app/app";
import { NOT_ASKED } from "@/app/server-monitor";
import type { Services } from "@/app/services";
import { NOBODY } from "@/app/session-store";

const nothing = () => undefined;
const never = () => new Promise<never>(nothing);

/** Nobody is signed in and no request is made while the page is rendered. */
const services: Services = {
  queryClient: new QueryClient(),
  server: { get: () => NOT_ASKED, subscribe: () => nothing, check: nothing, whenReady: never, stop: nothing },
  session: {
    get: () => NOBODY,
    subscribe: () => nothing,
    startDemo: nothing,
    signIn: never,
    signOut: nothing,
    acknowledgeRenewal: nothing,
    updateUser: nothing,
    changePassword: never,
    whenSignedIn: never,
    onUnauthorized: never,
    dispose: nothing,
  },
};

export function render(): Promise<string> {
  const Router = ({ basename, children }: { basename: string; children: ReactNode }) => (
    <StaticRouter basename={basename} location={import.meta.env.BASE_URL}>
      {children}
    </StaticRouter>
  );
  return new Promise((resolve, reject) => {
    let html = "";
    const output = new Writable({
      write(chunk, _encoding, done) {
        html += chunk;
        done();
      },
      final(done) {
        resolve(html);
        done();
      },
    });
    const stream = renderToPipeableStream(<App services={services} Router={Router} />, {
      // Pages are loaded on demand, so wait for the page itself and not only for its loading text.
      onAllReady: () => stream.pipe(output),
      onError: reject,
    });
  });
}
