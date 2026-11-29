const SITE = "https://saans-abhitejachn-8733s-projects.vercel.app";

export default function sitemap() {
  return ["/", "/air", "/setup", "/tips"].map((path) => ({
    url: `${SITE}${path}`,
    changeFrequency: "hourly" as const,
    priority: path === "/" ? 1 : 0.6,
  }));
}
