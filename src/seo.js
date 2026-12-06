import { normalizeRoute, ROUTES } from "./routes.js";

const MIRROR_CANONICAL_URL = import.meta.env.VITE_MIRROR_CANONICAL_URL;
export const SITE_BASE_URL = MIRROR_CANONICAL_URL || "https://davehomeassist.github.io/PixelForge/";

const ROUTE_PATHS = {
  [ROUTES.home]: "",
  [ROUTES.templates]: "templates.html",
  [ROUTES.guide]: "guide.html",
  [ROUTES.onboarding]: "onboarding.html",
  [ROUTES.brand]: "brand.html",
  [ROUTES.editor]: "editor.html",
};

export const SEO_ROUTES = {
  [ROUTES.home]: {
    title: "PixelForge | Browser Pixel Art and Image Editor",
    description: "Create pixel art, layered raster edits, vector shapes, text, and AI-generated imagery in PixelForge, a browser-based editor for quick creative work.",
  },
  [ROUTES.templates]: {
    title: "PixelForge Templates | Canvas Sizes for Pixel, UI, and Game Art",
    description: "Start a blank PixelForge canvas at a size made for pixel character sheets, retro UI layouts, tilesets, album covers, stream overlays, or emotes.",
  },
  [ROUTES.guide]: {
    title: "PixelForge Guide | Tools, Layers, Export, and Shortcuts",
    description: "Learn PixelForge basics, including raster tools, vector shapes, text layers, image import, selections, AI generation, saving, export, and keyboard shortcuts.",
  },
  [ROUTES.onboarding]: {
    title: "PixelForge Onboarding | Set Up Your Creative Workspace",
    description: "Walk through PixelForge workspace setup, appearance choices, layer basics, AI features, and first-canvas options before opening the editor.",
  },
  [ROUTES.brand]: {
    title: "PixelForge Brand System | Pixel P Logo and Color Tokens",
    description: "Review the PixelForge Pixel P mark, lockups, wordmark treatments, app-icon usage, and color tokens used across the browser editor.",
  },
  [ROUTES.editor]: {
    title: "PixelForge Editor | Layered Raster, Vector, Text, and AI Canvas",
    description: "Open the PixelForge browser editor for layered painting, raster edits, vector shapes, text, image import, AI generation, project save, and image export.",
  },
};

function absoluteUrl(path) {
  return new URL(path, SITE_BASE_URL).href;
}

// Every route renders from the one root page through a hash route, and the
// route .html files are redirect stubs back to that page. Crawlers ignore the
// hash, so the root page is the only canonical URL. The per route stub URL is
// still used as og:url, because that is the address people share.
export function getCanonicalUrl() {
  return MIRROR_CANONICAL_URL || SITE_BASE_URL;
}

export function getShareUrl(route) {
  const normalized = normalizeRoute(route);
  return MIRROR_CANONICAL_URL || absoluteUrl(ROUTE_PATHS[normalized] ?? ROUTE_PATHS[ROUTES.home]);
}

export const SOCIAL_IMAGE = {
  url: absoluteUrl("og-image.png"),
  width: "1200",
  height: "630",
};

export function getSeoForRoute(route) {
  const normalized = normalizeRoute(route);
  return {
    ...SEO_ROUTES[normalized],
    route: normalized,
    canonicalUrl: getCanonicalUrl(),
    shareUrl: getShareUrl(normalized),
  };
}

function upsertMeta(selector, attributes) {
  let element = document.head.querySelector(selector);
  if (!element) {
    element = document.createElement("meta");
    document.head.appendChild(element);
  }
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  return element;
}

function setMetaName(name, content) {
  upsertMeta(`meta[name="${name}"]`, { name, content });
}

function setMetaProperty(property, content) {
  upsertMeta(`meta[property="${property}"]`, { property, content });
}

function setCanonical(href) {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    document.head.appendChild(link);
  }
  link.setAttribute("href", href);
}

export function setDocumentSeo(route) {
  if (typeof document === "undefined") return;
  const seo = getSeoForRoute(route);
  document.title = seo.title;
  setCanonical(seo.canonicalUrl);
  setMetaName("description", seo.description);
  setMetaName("robots", "index,follow");
  setMetaName("twitter:card", "summary_large_image");
  setMetaName("twitter:title", seo.title);
  setMetaName("twitter:description", seo.description);
  setMetaName("twitter:image", SOCIAL_IMAGE.url);
  setMetaProperty("og:site_name", "PixelForge");
  setMetaProperty("og:type", "website");
  setMetaProperty("og:title", seo.title);
  setMetaProperty("og:description", seo.description);
  setMetaProperty("og:url", seo.shareUrl);
  setMetaProperty("og:image", SOCIAL_IMAGE.url);
  setMetaProperty("og:image:width", SOCIAL_IMAGE.width);
  setMetaProperty("og:image:height", SOCIAL_IMAGE.height);
}
