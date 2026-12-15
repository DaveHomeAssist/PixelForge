import { afterEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getCanonicalUrl, getSeoForRoute, getShareUrl, setDocumentSeo, SITE_BASE_URL } from "../seo.js";
import { ROUTES } from "../routes.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

describe("SEO route metadata", () => {
  afterEach(() => {
    document.head.innerHTML = "";
    document.title = "";
  });

  it("uses the root page as the one canonical URL and keeps per route share URLs", () => {
    expect(SITE_BASE_URL).toBe("https://davehomeassist.github.io/PixelForge/");
    for (const route of Object.values(ROUTES)) {
      expect(getSeoForRoute(route).canonicalUrl).toBe("https://davehomeassist.github.io/PixelForge/");
    }
    expect(getCanonicalUrl()).toBe("https://davehomeassist.github.io/PixelForge/");
    expect(getShareUrl(ROUTES.guide)).toBe("https://davehomeassist.github.io/PixelForge/guide.html");
    expect(getShareUrl(ROUTES.editor)).toBe("https://davehomeassist.github.io/PixelForge/editor.html");
  });

  it("falls back to home SEO for unknown routes", () => {
    const seo = getSeoForRoute("missing");
    expect(seo.route).toBe(ROUTES.home);
    expect(seo.canonicalUrl).toBe("https://davehomeassist.github.io/PixelForge/");
    expect(seo.title).toContain("PixelForge");
  });

  it("updates document title, canonical, description, and social tags", () => {
    setDocumentSeo(ROUTES.templates);

    expect(document.title).toBe("PixelForge Templates | Canvas Sizes for Pixel, UI, and Game Art");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      "https://davehomeassist.github.io/PixelForge/",
    );
    const description = document.querySelector('meta[name="description"]')?.getAttribute("content");
    expect(description).toContain("blank PixelForge canvas");
    expect(description).not.toMatch(/starter/i);
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe(
      "https://davehomeassist.github.io/PixelForge/templates.html",
    );
    expect(document.querySelector('meta[name="twitter:card"]')?.getAttribute("content")).toBe("summary_large_image");
    expect(document.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe(
      "https://davehomeassist.github.io/PixelForge/og-image.png",
    );
  });
});

describe("static SEO files", () => {
  const stubs = readdirSync(resolve(root, "public")).filter(name => name.endsWith(".html"));

  it("points every redirect stub at the root canonical and keeps it out of the index", () => {
    expect(stubs.length).toBeGreaterThan(0);
    for (const name of stubs) {
      const html = read(`public/${name}`);
      expect(html, name).toContain('<link rel="canonical" href="https://davehomeassist.github.io/PixelForge/">');
      expect(html, name).toContain('<meta name="robots" content="noindex,follow">');
    }
  });

  it("uses one PNG social image and one Twitter card type everywhere", () => {
    for (const path of ["index.html", ...stubs.map(name => `public/${name}`)]) {
      const html = read(path);
      expect(html, path).not.toContain("og-image.svg");
      expect(html, path).toContain("og-image.png");
      expect(html, path).toMatch(/twitter:card" content="summary_large_image"/);
      expect(html, path).not.toMatch(/twitter:card" content="summary"/);
    }
    const png = readFileSync(resolve(root, "public/og-image.png"));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
  });

  it("lists only real pages in the sitemap", () => {
    const locs = [...read("public/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
    expect(locs).toEqual(["https://davehomeassist.github.io/PixelForge/"]);
  });
});
