import { makeConfig } from "./playwright.config";

/** `pnpm e2e:speed`: the browser tests against a production build (see playwright.config.ts). */
export default makeConfig({ production: true });
