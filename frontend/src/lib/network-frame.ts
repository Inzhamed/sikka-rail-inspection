/** The part of Algeria drawn by assets/rail-network.svg (build/images/draw-network.ts), and how to place things on it. */
const WEST = -2.8;
const EAST = 9;
const NORTH = 37.35;
const SOUTH = 31.1;
/** A degree of longitude is shorter than one of latitude. One value for the whole picture is close enough here. */
const LNG_SCALE = Math.cos((34.5 * Math.PI) / 180);

export const NETWORK_ASPECT = ((EAST - WEST) * LNG_SCALE) / (NORTH - SOUTH);

/** Position in the picture as shares of its width and height, from the top left. */
export const onNetwork = ({ lat, lng }: { lat: number; lng: number }) => ({
  x: (lng - WEST) / (EAST - WEST),
  y: (NORTH - lat) / (NORTH - SOUTH),
});
