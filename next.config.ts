import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Dev only: lets the dev server's scripts load on http://127.0.0.1:3000 too. Browser
  // tests use that address because its cookies are separate from localhost's, so a test
  // guest never touches your own swipes.
  allowedDevOrigins: ["127.0.0.1"],
  turbopack: {
    rules: {
      "*.css": {
        // Tailwind processes global stylesheets only. Without this condition, `as: "*.css"`
        // turned every *.module.css into a plain stylesheet too, and CSS Modules returned
        // undefined class names (found in M2: the card rendered completely unstyled).
        condition: { not: { path: /\.module\.css$/ } },
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
