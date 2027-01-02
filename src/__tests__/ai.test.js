import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { getApiConfig, setApiConfig, clearApiConfig, hasAnthropicKey, hasProviderKey } from "../ai/storage.js";
import { DEFAULT_CLAUDE_MODEL, refinePrompt } from "../ai/claude.js";

describe("ai/storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("round-trips api config in the dedicated namespace", () => {
    setApiConfig({ anthropicKey: "sk-ant-test", providerId: "replicate", providerKey: "r8_test" });
    const cfg = getApiConfig();
    expect(cfg.anthropicKey).toBe("sk-ant-test");
    expect(cfg.providerId).toBe("replicate");
    expect(cfg.providerKey).toBe("r8_test");
  });

  it("uses a namespace distinct from prefs and stays out of localStorage", () => {
    setApiConfig({ anthropicKey: "sk-ant-isolated" });
    // Prefs namespace must not leak
    const prefsRaw = window.localStorage.getItem("PixelForge.prefs.v1");
    if (prefsRaw) expect(prefsRaw).not.toContain("sk-ant-isolated");
    const aiRaw = window.sessionStorage.getItem("PixelForge.ai.v1");
    expect(aiRaw).toContain("sk-ant-isolated");
    // Keys are session-scoped: localStorage is origin-wide on GitHub Pages.
    expect(window.localStorage.getItem("PixelForge.ai.v1")).toBeNull();
  });

  it("migrates a legacy localStorage config into sessionStorage and removes it", () => {
    window.localStorage.setItem("PixelForge.ai.v1", JSON.stringify({ anthropicKey: "sk-ant-legacy" }));
    const cfg = getApiConfig();
    expect(cfg.anthropicKey).toBe("sk-ant-legacy");
    expect(window.localStorage.getItem("PixelForge.ai.v1")).toBeNull();
    expect(window.sessionStorage.getItem("PixelForge.ai.v1")).toContain("sk-ant-legacy");
  });

  it("clearApiConfig wipes the namespace", () => {
    setApiConfig({ anthropicKey: "sk-ant-x" });
    clearApiConfig();
    expect(getApiConfig()).toEqual({});
  });

  it("hasAnthropicKey and hasProviderKey reflect stored values", () => {
    expect(hasAnthropicKey()).toBe(false);
    expect(hasProviderKey()).toBe(false);
    setApiConfig({ anthropicKey: "k" });
    expect(hasAnthropicKey()).toBe(true);
    expect(hasProviderKey()).toBe(false);
    setApiConfig({ providerKey: "p" });
    expect(hasProviderKey()).toBe(true);
  });
});

describe("ai/claude.refinePrompt", () => {
  it("uses the installed SDK to serialize and parse the tool exchange without network access", async () => {
    const transport = vi.fn(async (_url, options) => {
      const body = JSON.parse(options.body);
      expect(body.model).toBe("claude-sonnet-4-6");
      expect(body.tool_choice).toEqual({ type: "tool", name: "refined_prompt" });
      expect(body.messages).toEqual([{ role: "user", content: "a fixture dragon" }]);
      return new Response(JSON.stringify({
        id: "fixture-message", type: "message", role: "assistant",
        content: [{ type: "tool_use", id: "fixture-tool", name: "refined_prompt",
          input: { prompt: "fixture dragon", negative_prompt: "blur", suggested_aspect_ratio: "3:2" } }],
        stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 },
      }), { headers: { "content-type": "application/json" } });
    });
    class FixtureAnthropic extends Anthropic {
      constructor(options) {
        super({ ...options, fetch: transport, maxRetries: 0 });
      }
    }
    const result = await refinePrompt("a fixture dragon", "fixture-key", { sdk: { Anthropic: FixtureAnthropic } });
    expect(result).toEqual({ prompt: "fixture dragon", negativePrompt: "blur", aspect: "3:2" });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("throws when the API key is missing", async () => {
    await expect(refinePrompt("dragon", "", { sdk: {} })).rejects.toThrow(/Anthropic API key/);
  });

  it("throws when the prompt is empty", async () => {
    await expect(refinePrompt("   ", "k", { sdk: {} })).rejects.toThrow(/Empty prompt/);
  });

  it("sends cache_control on the system prompt and returns structured output", async () => {
    const createSpy = vi.fn().mockResolvedValue({
      content: [{
        type: "tool_use",
        name: "refined_prompt",
        input: { prompt: "refined dragon", negative_prompt: "blurry", suggested_aspect_ratio: "16:9" },
      }],
    });
    const ctorSpy = vi.fn();
    class AnthropicStub {
      constructor(opts) {
        ctorSpy(opts);
        this.messages = { create: createSpy };
      }
    }
    const sdk = { Anthropic: AnthropicStub };
    const out = await refinePrompt("a dragon", "sk-ant-k", { sdk });
    expect(out.prompt).toBe("refined dragon");
    expect(out.aspect).toBe("16:9");
    expect(out.negativePrompt).toBe("blurry");
    expect(createSpy).toHaveBeenCalledTimes(1);
    const body = createSpy.mock.calls[0][0];
    const sys = Array.isArray(body.system) ? body.system[0] : null;
    expect(sys?.cache_control?.type).toBe("ephemeral");
    expect(body.tool_choice).toEqual({ type: "tool", name: "refined_prompt" });
    expect(ctorSpy).toHaveBeenCalledWith({ apiKey: "sk-ant-k", dangerouslyAllowBrowser: true });
  });

  it("throws if no tool block is returned", async () => {
    class AnthropicStub {
      constructor() {
        this.messages = { create: vi.fn().mockResolvedValue({ content: [{ type: "text", text: "no tool" }] }) };
      }
    }
    const sdk = { Anthropic: AnthropicStub };
    await expect(refinePrompt("hello", "k", { sdk })).rejects.toThrow(/refined prompt/);
  });
});

// A message as the event stream the API sends when `stream` is true.
function sse(message) {
  const events = [
    { type: "message_start", message: { ...message, content: [], stop_reason: null } },
    ...message.content.flatMap((block, index) => [
      { type: "content_block_start", index, content_block: { ...block, input: {} } },
      { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) } },
      { type: "content_block_stop", index },
    ]),
    { type: "message_delta", delta: { stop_reason: message.stop_reason, stop_sequence: null }, usage: message.usage },
    { type: "message_stop" },
  ];
  return events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
}

// The installed SDK with an in memory transport: real request bodies, real
// stream parsing and real SDK error classes, no network. Each reply to a
// message request is { status, body }; `lookup` answers the model lookup.
const modelInfo = maxTokens => ({ body: { type: "model", id: "fixture-model", max_tokens: maxTokens } });

function fixtureSdk(replies, lookup = modelInfo(64000)) {
  const requests = [];
  const lookups = [];
  const json = ({ status = 200, body }) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const transport = async (url, options) => {
    const { pathname } = new URL(url);
    if (pathname.startsWith("/v1/models/")) {
      lookups.push(decodeURIComponent(pathname.slice("/v1/models/".length)));
      return json(lookup);
    }
    const request = JSON.parse(options.body);
    requests.push(request);
    const reply = replies[requests.length - 1];
    if (!request.stream || reply.status) return json(reply);
    return new Response(sse(reply.body), { headers: { "content-type": "text/event-stream" } });
  };
  class FixtureAnthropic extends Anthropic {
    constructor(options) {
      super({ ...options, fetch: transport, maxRetries: 0 });
    }
  }
  return { sdk: { Anthropic: FixtureAnthropic }, requests, lookups };
}

const refinedReply = {
  body: {
    id: "fixture-message", type: "message", role: "assistant",
    content: [{ type: "tool_use", id: "fixture-tool", name: "refined_prompt", input: { prompt: "fixture dragon" } }],
    stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 },
  },
};

const errorReply = (status, type, message) => ({ status, body: { type: "error", error: { type, message } } });

describe("ai/claude model setting", () => {
  it("keeps today's default model and request when no model is set", async () => {
    expect(DEFAULT_CLAUDE_MODEL).toBe("claude-sonnet-4-6");
    for (const model of [undefined, "", "   "]) {
      const { sdk, requests, lookups } = fixtureSdk([refinedReply]);
      await refinePrompt("dragon", "fixture-key", { sdk, model });
      expect(lookups).toEqual([]);
      expect(requests[0].model).toBe("claude-sonnet-4-6");
      expect(requests[0].max_tokens).toBe(512);
      expect(requests[0].tool_choice).toEqual({ type: "tool", name: "refined_prompt" });
    }
  });

  it("sends any model id it is given, trimmed", async () => {
    const { sdk, requests } = fixtureSdk([refinedReply]);
    await refinePrompt("dragon", "fixture-key", { sdk, model: "  some-future-model " });
    expect(requests[0].model).toBe("some-future-model");
  });

  it.each([8192, 128000])("gives an override that model's own maximum, %i, and no limit of ours", async maxTokens => {
    const { sdk, requests, lookups } = fixtureSdk([refinedReply], modelInfo(maxTokens));
    const result = await refinePrompt("dragon", "fixture-key", { sdk, model: "some-future-model" });
    expect(lookups).toEqual(["some-future-model"]);
    expect(requests[0].max_tokens).toBe(maxTokens);
    expect(result.prompt).toBe("fixture dragon");
  });

  it("says so when Anthropic gives no maximum for the model", async () => {
    const { sdk, requests } = fixtureSdk([refinedReply], modelInfo(null));
    const error = await refinePrompt("dragon", "fixture-key", { sdk, model: "some-future-model" }).catch(e => e);
    expect(error.message).toContain('"some-future-model"');
    expect(error.message).toContain("Claude model in AI Settings");
    expect(requests).toEqual([]);
  });

  it("names the setting when the model lookup finds no such model", async () => {
    const { sdk, requests } = fixtureSdk([], errorReply(404, "not_found_error", "model: claude-typo"));
    const error = await refinePrompt("dragon", "fixture-key", { sdk, model: "claude-typo" }).catch(e => e);
    expect(error.message).toContain('"claude-typo"');
    expect(error.message).toContain("Claude model in AI Settings");
    expect(requests).toEqual([]);
  });

  it("asks again without forcing the tool when the model does not support that", async () => {
    const { sdk, requests } = fixtureSdk([
      errorReply(400, "invalid_request_error", 'tool_choice: type "tool" and "any" are not supported for this model.'),
      refinedReply,
    ]);
    const result = await refinePrompt("dragon", "fixture-key", { sdk, model: "claude-opus-5-6" });
    expect(result.prompt).toBe("fixture dragon");
    expect(requests.map(r => r.tool_choice.type)).toEqual(["tool", "auto"]);
    expect(requests[1].model).toBe("claude-opus-5-6");
  });

  it.each([
    ["an unknown override", "claude-typo", "claude-typo", 404, "not_found_error"],
    ["a retired default", undefined, "claude-sonnet-4-6", 404, "not_found_error"],
    ["a model the key may not use", "claude-private", "claude-private", 403, "permission_error"],
    ["a model that refuses the request", "claude-old", "claude-old", 400, "invalid_request_error"],
  ])("names the setting and the model for %s", async (_case, model, shown, status, type) => {
    const { sdk } = fixtureSdk([errorReply(status, type, `model: ${shown}`)]);
    const error = await refinePrompt("dragon", "fixture-key", { sdk, model }).catch(e => e);
    expect(error.message).toContain(`"${shown}"`);
    expect(error.message).toContain("Claude model in AI Settings");
    expect(error.cause.status).toBe(status);
  });

  it.each([
    [401, "authentication_error", "invalid x-api-key"],
    [400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API."],
    [529, "overloaded_error", "Overloaded"],
  ])("does not blame the model for a %s %s", async (status, type, message) => {
    const { sdk } = fixtureSdk([errorReply(status, type, message)]);
    const error = await refinePrompt("dragon", "fixture-key", { sdk }).catch(e => e);
    expect(error.message).toContain(message);
    expect(error.message).not.toContain("AI Settings");
  });
});

describe("ai/index passes the saved Claude model", () => {
  beforeEach(() => window.sessionStorage.clear());
  afterEach(() => window.sessionStorage.clear());

  it.each(["generateLayer", "generateInpaint"])("%s uses the override from AI Settings", async name => {
    const ai = await import("../ai/index.js");
    setApiConfig({ anthropicKey: "fixture-key", providerKey: "fixture-key", claudeModel: "claude-custom" });
    const { sdk, requests } = fixtureSdk([refinedReply]);
    const blob = new Blob(["img"]);
    const providerOverride = { generate: async () => blob, inpaint: async () => blob };
    const options = { sdkOverride: sdk, providerOverride };
    const result = name === "generateLayer"
      ? await ai.generateLayer("dragon", options)
      : await ai.generateInpaint("dragon", blob, blob, options);
    expect(result.blob).toBe(blob);
    expect(requests[0].model).toBe("claude-custom");
  });
});

describe("ai/providers/replicate CORS handling", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });

  it("maps opaque network/CORS TypeErrors to an actionable message", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const { generate } = await import("../ai/providers/replicate.js");
    await expect(generate({ prompt: "p", apiKey: "r8_k" })).rejects.toThrow(/CORS proxy URL in AI Settings/);
  });

  it("routes requests through a configured proxy base URL", async () => {
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ urls: { get: "https://api.replicate.com/v1/predictions/abc" } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: "succeeded", output: ["https://replicate.delivery/img.png"] }),
      })
      .mockResolvedValueOnce({ ok: true, blob: async () => new Blob(["img"]) });
    const { generate } = await import("../ai/providers/replicate.js");
    await generate({ prompt: "p", apiKey: "r8_k", apiBase: "https://proxy.example.dev/" });
    expect(globalThis.fetch.mock.calls[0][0]).toBe("https://proxy.example.dev/v1/predictions");
    expect(globalThis.fetch.mock.calls[1][0]).toBe("https://proxy.example.dev/v1/predictions/abc");
    // Output download goes to the delivery CDN untouched.
    expect(globalThis.fetch.mock.calls[2][0]).toBe("https://replicate.delivery/img.png");
  });
});

describe("ai key isolation from project serialization", () => {
  afterEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); });
  it("does not include API keys in serialized project payload", async () => {
    const { createDefaultDocument, buildProjectPayload } = await import("../serialization.js");
    setApiConfig({ anthropicKey: "sk-ant-SECRET", providerKey: "r8_SECRET" });
    const { doc, activeId } = createDefaultDocument(32, 32);
    const payload = buildProjectPayload(doc, 32, 32, activeId, null);
    const str = JSON.stringify(payload);
    expect(str).not.toContain("sk-ant-SECRET");
    expect(str).not.toContain("r8_SECRET");
    expect(str).not.toContain("anthropicKey");
    expect(str).not.toContain("providerKey");
  });
});
