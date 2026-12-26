import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://www.twelfthman.tech/",
      changeFrequency: "hourly",
      priority: 1,
    },
    {
      url: "https://www.twelfthman.tech/matches/demo",
      changeFrequency: "always",
      priority: 0.9,
    },
  ];
}

