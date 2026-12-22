/**
 * The app version, served by the `app-version` Vite plugin (see
 * vite.config.ts) from build/package.json — the same version
 * electron-builder uses for its artifacts. A virtual module rather than a
 * `define` replacement, because Vite 8 does not apply `define` to client
 * modules in dev.
 */
declare module 'virtual:app-version' {
  export const APP_VERSION: string;
}