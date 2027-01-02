// The Claude model that refines prompts unless AI Settings names another one.
export const DEFAULT_CLAUDE_MODEL = "claude-sonnet-4-6";

const SYSTEM_PROMPT = `You refine user prompts for image generation. Given a short, casual prompt, produce:
1) A detailed positive prompt with subject, composition, lighting, art style hints.
2) A concise negative prompt listing undesirable artifacts.
3) A suggested aspect ratio from: "1:1", "3:2", "2:3", "16:9".

Return output exclusively via the refined_prompt tool.`;

const REFINE_TOOL = {
  name: "refined_prompt",
  description: "Return a refined image-generation prompt.",
  input_schema: {
    type: "object",
    properties: {
      prompt: { type: "string", description: "Refined positive prompt" },
      negative_prompt: { type: "string", description: "Terms to avoid" },
      suggested_aspect_ratio: { type: "string", enum: ["1:1", "3:2", "2:3", "16:9"] },
    },
    required: ["prompt"],
  },
};

// Newer models reject a forced tool call. The API says so in a 400 that names
// the parameter, so no list of models is needed here.
function rejectsForcedTool(err) {
  return err?.status === 400 && /tool_choice/.test(err.apiMessage || "");
}

// An unknown, retired or unavailable model is a 404 on this endpoint. A 400 or
// 403 is about the model only when the API's own message says so.
function rejectsModel(err) {
  if (err?.status === 404) return true;
  return (err?.status === 400 || err?.status === 403) && /\bmodel\b/i.test(err.apiMessage || "");
}

// The API needs max_tokens on every request. The default model keeps its fixed
// value. Any other model gets its own maximum, so PixelForge adds no limit.
async function maxTokensFor(client, modelId, options) {
  if (modelId === DEFAULT_CLAUDE_MODEL) return 512;
  const { max_tokens: maximum } = await client.models.retrieve(modelId, {}, options);
  if (!maximum) {
    throw new Error(`Anthropic did not give a maximum output for the model "${modelId}". Change Claude model in AI Settings.`);
  }
  return maximum;
}

function send(client, request, options) {
  if (request.model === DEFAULT_CLAUDE_MODEL) return client.messages.create(request, options);
  // The SDK refuses a large max_tokens unless the reply is streamed.
  return client.messages.stream(request, options).finalMessage();
}

async function createRefinement(client, modelId, rawPrompt, options) {
  const request = {
    model: modelId,
    max_tokens: await maxTokensFor(client, modelId, options),
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    tools: [REFINE_TOOL],
    tool_choice: { type: "tool", name: "refined_prompt" },
    messages: [{ role: "user", content: rawPrompt }],
  };
  try {
    return await send(client, request, options);
  } catch (err) {
    if (!rejectsForcedTool(err)) throw err;
    // The system prompt already tells Claude to answer only through the tool.
    return send(client, { ...request, tool_choice: { type: "auto" } }, options);
  }
}

export async function refinePrompt(rawPrompt, apiKey, { signal, sdk, model } = {}) {
  if (!apiKey) throw new Error("Missing Anthropic API key");
  if (!rawPrompt || !rawPrompt.trim()) throw new Error("Empty prompt");

  // The SDK is injected at call time so tests can swap it without touching
  // the live package. In production, the caller passes the real Anthropic SDK.
  if (!sdk) throw new Error("Anthropic SDK not provided");

  const client = new sdk.Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const modelId = model?.trim() || DEFAULT_CLAUDE_MODEL;
  let response;
  try {
    response = await createRefinement(client, modelId, rawPrompt, signal ? { signal } : undefined);
  } catch (err) {
    if (!rejectsModel(err)) throw err;
    const reason = err.apiMessage ? ` Anthropic said: ${err.apiMessage}` : "";
    throw new Error(`Anthropic rejected the model "${modelId}". Change Claude model in AI Settings.${reason}`, { cause: err });
  }

  const toolBlock = response.content?.find(b => b.type === "tool_use" && b.name === "refined_prompt");
  if (!toolBlock) throw new Error("Claude did not return a refined prompt");
  const input = toolBlock.input || {};
  return {
    prompt: input.prompt || rawPrompt,
    negativePrompt: input.negative_prompt || "",
    aspect: input.suggested_aspect_ratio || "1:1",
  };
}
