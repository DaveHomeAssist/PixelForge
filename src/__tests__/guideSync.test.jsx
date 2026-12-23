import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import GuidePage from "../pages/GuidePage.jsx";
import LauncherPage from "../pages/LauncherPage.jsx";
import { EXPORT_FORMATS, TOOLS } from "../constants.js";
import { version } from "../../package.json";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const userGuide = readFileSync(resolve(root, "docs/USER_GUIDE.md"), "utf8");
const section = (title) => userGuide.split(/\n(?=## )/).find(part => part.startsWith(`## ${title}\n`)) || "";

describe("both guides keep up with the editor", () => {
  afterEach(() => cleanup());

  it("names every tool in the in app guide", () => {
    render(<GuidePage navigate={() => {}} />);
    const tools = document.getElementById("tools").textContent;
    const missing = TOOLS.filter(tool => !tools.includes(tool.label)).map(tool => tool.label);
    expect(missing).toEqual([]);
  });

  it("names every tool, with its shortcut, in the user guide", () => {
    const missing = TOOLS.filter(tool => !section("Tools").includes(`| **${tool.label}** | \`${tool.shortcut}\` |`)).map(tool => tool.label);
    expect(missing).toEqual([]);
  });

  it("says in both guides which tools respect a selection, and how to shape one", () => {
    render(<GuidePage navigate={() => {}} />);
    const inApp = document.getElementById("selection").textContent;
    const written = section("Selection");
    for (const name of ["Brush", "Eraser", "Bucket Fill", "Gradient", "adjustment", "Invert", "Feather", "Expand", "Contract"]) {
      expect(inApp, `in app guide, ${name}`).toContain(name);
      expect(written, `user guide, ${name}`).toContain(name);
    }
  });

  it("names every adjustment and the color picker in both guides", () => {
    render(<GuidePage navigate={() => {}} />);
    const inApp = document.getElementById("images").textContent;
    const written = section("Working with images");
    for (const name of ["Brightness", "Contrast", "Hue", "Saturation", "Lightness", "Threshold", "Posterize", "Gaussian Blur", "Motion Blur", "Noise", "Invert", "Grayscale", "Sepia", "Sharpen", "Levels", "Curves"]) {
      expect(inApp, `in app guide, ${name}`).toContain(name);
      expect(written, `user guide, ${name}`).toContain(name);
    }
    for (const name of ["color picker", "HEX", "HSV", "Save color"]) {
      expect(inApp, `in app guide, ${name}`).toContain(name);
      expect(userGuide, `user guide, ${name}`).toContain(name);
    }
  });

  it("names every export format in both guides", () => {
    render(<GuidePage navigate={() => {}} />);
    const images = document.getElementById("images").textContent;
    const formatLine = section("Working with images").match(/\*\*Format:\*\*.*/)?.[0] || "";
    for (const { label } of EXPORT_FORMATS) {
      expect(images, `in app guide, ${label}`).toContain(label);
      expect(formatLine, `user guide, ${label}`).toContain(label);
    }
  });
});

describe("launcher version badge", () => {
  afterEach(() => cleanup());

  it("shows the version from package.json", () => {
    render(<LauncherPage navigate={() => {}} />);
    expect(screen.getByText(`v${version}`)).toBeTruthy();
    expect(screen.queryByText(/v3\.2/)).toBeNull();
  });
});
