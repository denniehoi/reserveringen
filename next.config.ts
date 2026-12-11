import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Draait onder <kassa-adres>/reserveringen (de kassa-site op Netlify stuurt dat pad door naar deze app, ook op Netlify).
  basePath: "/reserveringen",
  async redirects() {
    // Oude adressen (zonder /reserveringen) blijven werken, bijv. links in eerder verstuurde mails.
    return [
      { source: "/", destination: "/reserveringen/dag", permanent: false, basePath: false },
      { source: "/:pad(boek|reservering|dag|tijdlijn|plattegrond|gasten|rapport|login)/:rest*", destination: "/reserveringen/:pad/:rest*", permanent: false, basePath: false },
      { source: "/:pad(boek|reservering|dag|tijdlijn|plattegrond|gasten|rapport|login)", destination: "/reserveringen/:pad", permanent: false, basePath: false },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
