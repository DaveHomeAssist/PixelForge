import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OnboardingPage from "../pages/OnboardingPage.jsx";
import { consumeLaunchIntent } from "../launchIntent.js";
import { PREFS_KEY } from "../constants.js";
import { ROUTES } from "../routes.js";

function walkTo(lastStepLabel) {
  fireEvent.click(screen.getByRole("button", { name: /get started/i }));
  return lastStepLabel;
}

describe("OnboardingPage hands its choices to the editor", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  afterEach(() => cleanup());

  it("offers only choices the editor applies", () => {
    render(<OnboardingPage navigate={() => {}} />);
    walkTo();
    expect(screen.getByRole("group", { name: "Appearance" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Accent" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Units" })).toBeNull();
  });

  it("saves the appearance and opens the editor at the chosen size", () => {
    const navigate = vi.fn();
    render(<OnboardingPage navigate={navigate} />);
    walkTo();
    fireEvent.click(screen.getByRole("button", { name: "light" }));
    expect(screen.getByRole("button", { name: "light" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    fireEvent.click(screen.getByRole("button", { name: /story/i }));
    fireEvent.click(screen.getByRole("button", { name: /start creating/i }));

    expect(JSON.parse(window.localStorage.getItem(PREFS_KEY)).uiPrefs.darkMode).toBe(false);
    expect(screen.getByText(/story canvas \(1080 x 1920\) opens in light mode/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /open editor/i }));
    expect(navigate).toHaveBeenCalledWith(ROUTES.editor);
    expect(consumeLaunchIntent()).toMatchObject({ width: 1080, height: 1920, backgroundSupported: true });
  });

  it("keeps other stored preferences when it saves the appearance", () => {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ uiPrefs: { showGrid: true, darkMode: false }, toolPrefs: { brushSize: 33 } }));
    render(<OnboardingPage navigate={() => {}} />);
    walkTo();
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    fireEvent.click(screen.getByRole("button", { name: /start creating/i }));
    const stored = JSON.parse(window.localStorage.getItem(PREFS_KEY));
    expect(stored.uiPrefs).toMatchObject({ showGrid: true, darkMode: true });
    expect(stored.toolPrefs.brushSize).toBe(33);
  });
});
