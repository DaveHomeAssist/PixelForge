import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import GuidePage from "../pages/GuidePage.jsx";
import { getRouteFromLocation, ROUTES } from "../routes.js";

describe("GuidePage contents", () => {
  it("keeps contents links on the guide route instead of a bare #section anchor", () => {
    render(<GuidePage navigate={() => {}} />);
    const toc = screen.getByRole("navigation", { name: "Guide contents" });
    const links = within(toc).getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      const href = link.getAttribute("href");
      expect(href).toBe("#/guide");
      expect(getRouteFromLocation({ pathname: "/PixelForge/", hash: href, search: "" })).toBe(ROUTES.guide);
    }
  });

  it("scrolls to the section in place without changing the route", () => {
    window.location.hash = "#/guide";
    render(<GuidePage navigate={() => {}} />);
    const section = document.getElementById("tools");
    section.scrollIntoView = vi.fn();
    const toc = screen.getByRole("navigation", { name: "Guide contents" });
    fireEvent.click(within(toc).getByRole("link", { name: "Tools" }));
    expect(section.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(section);
    expect(window.location.hash).toBe("#/guide");
  });
});

describe("GuidePage AI key storage copy", () => {
  it("matches where the keys really live", () => {
    render(<GuidePage navigate={() => {}} />);
    const section = document.getElementById("ai");
    expect(section.textContent).toMatch(/session storage/i);
    expect(section.textContent).toMatch(/proxy/i);
    expect(section.textContent).not.toMatch(/local storage/i);
  });
});
