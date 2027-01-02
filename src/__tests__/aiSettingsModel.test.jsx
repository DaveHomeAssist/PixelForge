import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import AISettingsModal from "../components/AISettingsModal.jsx";
import { DEFAULT_CLAUDE_MODEL } from "../ai/claude.js";
import { getApiConfig, setApiConfig } from "../ai/storage.js";

const field = () => screen.getByRole("textbox", { name: "Claude model" });

describe("AI Settings: Claude model", () => {
  beforeEach(() => window.sessionStorage.clear());
  afterEach(() => window.sessionStorage.clear());

  it("starts empty and shows the default that will be used", () => {
    render(<AISettingsModal onClose={vi.fn()} />);
    expect(field().value).toBe("");
    expect(field().placeholder).toBe(DEFAULT_CLAUDE_MODEL);
  });

  it("saves any model id, trimmed, and shows it again", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AISettingsModal onClose={vi.fn()} />);
    await user.type(field(), " my-own-model ");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(getApiConfig().claudeModel).toBe("my-own-model");
    unmount();
    render(<AISettingsModal onClose={vi.fn()} />);
    expect(field().value).toBe("my-own-model");
  });

  it("goes back to the default when the field is emptied", async () => {
    const user = userEvent.setup();
    setApiConfig({ claudeModel: "my-own-model" });
    render(<AISettingsModal onClose={vi.fn()} />);
    await user.clear(field());
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(getApiConfig().claudeModel).toBe("");
  });

  it("goes back to the default when Clear keys wipes the settings", async () => {
    const user = userEvent.setup();
    setApiConfig({ anthropicKey: "fixture-key", claudeModel: "my-own-model" });
    render(<AISettingsModal onClose={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Clear keys" }));
    expect(field().value).toBe("");
    expect(getApiConfig()).toEqual({});
  });
});
