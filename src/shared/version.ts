declare const __APP_VERSION__: string | undefined;
declare const __BUILD_ID__: string | undefined;
declare const __GIT_SHA__: string | undefined;

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.6.10";

export const BUILD_ID: string =
  typeof __BUILD_ID__ !== "undefined" ? __BUILD_ID__ : "dev";

export const GIT_SHA: string =
  typeof __GIT_SHA__ !== "undefined" ? __GIT_SHA__ : "dev";
