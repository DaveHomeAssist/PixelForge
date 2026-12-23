import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

describe("site shell regressions", () => {
  it("lets the CSP reach a user supplied HTTPS proxy and Replicate output hosts", () => {
    const csp = read("index.html").match(/connect-src([^;]*);/)?.[1] || "";
    expect(csp.split(/\s+/)).toContain("https:");
    expect(csp.split(/\s+/)).toContain("'self'");
  });

  it("defines launcher font tokens on the launcher page root", () => {
    const pageRoot = read("src/AppPages.css").match(/\.pf-page \{([\s\S]*?)\n\}/)?.[1] || "";
    expect(pageRoot).toMatch(/--pf-font-ui:\s*"Geist"/);
    expect(pageRoot).toMatch(/--pf-font-mono:\s*"Geist Mono"/);
  });

  it("scopes the editor brand mask to the editor root", () => {
    const css = read("src/PixelForge.css");
    expect(css).not.toMatch(/(^|\n)\.pf-brand-mark::after/);
    expect(css).toMatch(/\.pf \.pf-brand-mark::after/);
  });

  it("shows the editor menu button across the whole compact range", () => {
    const css = read("src/PixelForge.css");
    const blocks = [...css.matchAll(/@media \(max-width: 920px\) \{([\s\S]*?)\n\}/g)].map(m => m[1]);
    expect(blocks.some(block => /\.pf-mobile-menu-btn\s*\{\s*display:\s*inline-flex/.test(block))).toBe(true);
  });

  it("keeps focused editor inputs on the dark fill so typed text stays readable", () => {
    const css = read("src/PixelForge.css");
    const focusRules = [...css.matchAll(/\.pf-input:focus,[\s\S]*?\{([\s\S]*?)\}/g)].map(m => m[1]);
    const last = focusRules.at(-1) || "";
    expect(last).toMatch(/background:\s*#101215/);
  });

  it("locks the editor to one screen at every width and lets the tool rail scroll inside", () => {
    const css = read("src/PixelForge.css");
    // Outside any media query, so phones and tablets are locked too.
    const lock = [...css.matchAll(/\n\.pf \{([^}]*)\}/g)].map(m => m[1]).at(-1) || "";
    expect(lock).toMatch(/height:\s*100dvh/);
    expect(lock).toMatch(/overflow:\s*hidden/);
    const desktop = [...css.matchAll(/@media \(min-width: 921px\) \{([\s\S]*?)\n\}/g)].map(m => m[1]).join("\n");
    expect(desktop).toMatch(/\.pf-toolbar \{[^}]*overflow-y:\s*auto/);
  });

  it("locks every page route to one screen", () => {
    const css = read("src/AppPages.css");
    expect(css).toMatch(/body:has\(\.pf-page\) \{[^}]*height:\s*100dvh;[^}]*overflow:\s*hidden/);
    expect(css.match(/\n?\.pf-page \{([\s\S]*?)\n\}/)?.[1]).toMatch(/overflow-y:\s*auto/);
  });
});
