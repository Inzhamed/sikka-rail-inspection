import { createContext } from "react";

/**
 * The element in the top bar that holds the title of the page. <PageHeader> draws its h1 there, so the title does not
 * cost a row on every screen. Null outside the app's frame.
 */
export const TitleSlot = createContext<HTMLElement | null>(null);
