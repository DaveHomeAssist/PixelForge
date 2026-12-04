import * as replicate from "./replicate.js";

export const PROVIDERS = {
  [replicate.id]: replicate,
};

export const DEFAULT_PROVIDER_ID = replicate.id;

export function getProvider(id) {
  return PROVIDERS[id] || PROVIDERS[DEFAULT_PROVIDER_ID];
}

export function listProviders() {
  return Object.values(PROVIDERS).map(p => ({ id: p.id, label: p.label }));
}

export const supportsExternalProxy = import.meta.env.VITE_EXTERNAL_AI_PROXY !== "disabled";
export const unavailableProviderMessage = "Replicate image generation requires an external proxy. Use the standalone PixelForge deployment to configure one.";
