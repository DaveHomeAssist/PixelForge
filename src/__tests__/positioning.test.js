import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getSeoForRoute } from "../seo.js";
import { ROUTES } from "../routes.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

// One positioning line, used everywhere PixelForge describes itself.
const LINE = "A layered image editor in your browser: paint, edit images, add shapes and text, and export PNG, JPG or WebP. Nothing to install.";

describe("positioning", () => {
  it("uses the same line on every surface that pitches PixelForge", () => {
    expect(getSeoForRoute(ROUTES.home).description).toBe(LINE);
    for (const path of ["index.html", "public/home.html", "src/pages/LauncherPage.jsx", "src/pages/GuidePage.jsx", "src/pages/OnboardingPage.jsx"]) {
      expect(read(path), path).toContain(LINE);
    }
    expect(read("README.md")).toContain("layered image editor in your browser: paint, edit images, add shapes and text, and export PNG, JPG or WebP. Nothing to install.");
  });

  it("drops the older competing pitches", () => {
    for (const path of ["index.html", "src/seo.js", "src/pages/LauncherPage.jsx", "src/pages/GuidePage.jsx", "src/pages/OnboardingPage.jsx", "README.md"]) {
      const text = read(path);
      expect(text, path).not.toMatch(/show graphics|drawing studio|drawing surface|Browser Pixel Art and Image Editor|pixels, vectors, type/);
    }
  });
});
