import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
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
