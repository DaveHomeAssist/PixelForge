import { DEFAULT_W, DEFAULT_H, DEFAULT_BG } from "./constants.js";
import { uid, makeCanvas, cloneShapes, clamp } from "./utils.js";

// Hydration limits. The resize/new-document UI already caps canvases at 8192,
// but imported .pforge files bypass the UI, so hydration enforces the same
// ceiling plus sane bounds on payload size to keep an untrusted or corrupt
// project from exhausting the tab.
const MAX_DOC_DIM = 8192;
const MAX_LAYERS = 256;
const MAX_SHAPES_PER_LAYER = 10000;
const MAX_TEXT_CHARS = 20000;
const MAX_LAYER_OFFSET = 65536;
const MAX_RASTER_DATA_CHARS = 64 * 1024 * 1024; // ~48MB of base64 image data

function toDocDim(value, fallback) {
  const n = Math.round(Number(value || fallback));
  if (!Number.isFinite(n) || n < 1 || n > MAX_DOC_DIM) {
    throw new Error(`Bad format: canvas dimensions must be 1-${MAX_DOC_DIM}`);
  }
  return n;
}

// Guides and view settings that a project file can carry. The editor doesn't draw
// guides yet, so a file that has them keeps them through open, edit and save.
const MAX_GUIDES = 200;
const VIEW_PREF_KEYS = ["showGrid", "showRulers", "snapToGrid", "pixelPreview"];

function readGuides(raw) {
  const line = (values) => (Array.isArray(values) ? values : [])
    .filter(value => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= MAX_LAYER_OFFSET)
    .slice(0, MAX_GUIDES);
  return { x: line(raw?.x), y: line(raw?.y) };
}

function readViewPrefs(raw) {
  return Object.fromEntries(VIEW_PREF_KEYS
    .filter(key => typeof raw?.[key] === "boolean")
    .map(key => [key, raw[key]]));
}

// What a document holds besides its layers. Saved files, drafts and undo steps
// all start from this. Empty parts stay out, so most files don't change at all.
export function documentExtras(editorDoc) {
  const guides = readGuides(editorDoc?.guides);
  const viewPrefs = readViewPrefs(editorDoc?.viewPrefs);
  return {
    ...(guides.x.length || guides.y.length ? { guides } : {}),
    ...(Object.keys(viewPrefs).length ? { viewPrefs } : {}),
  };
}

function toLayerOffset(value) {
  const n = Number(value) || 0;
  if (!Number.isFinite(n)) return 0;
  return clamp(n, -MAX_LAYER_OFFSET, MAX_LAYER_OFFSET);
}

export function createDefaultDocument(w, h, bgColor = DEFAULT_BG) {
  const bg = {
    id: uid(),
    name: "Background",
    type: "raster",
    visible: true,
    opacity: 1,
    blend: "source-over",
    locked: false,
    contentHint: "background",
    canvas: makeCanvas(w, h),
    ox: 0,
    oy: 0,
  };
  const bgCtx = bg.canvas.getContext("2d");
  bgCtx.fillStyle = bgColor;
  bgCtx.fillRect(0, 0, w, h);
  const vec = {
    id: uid(),
    name: "Shapes",
    type: "vector",
    visible: true,
    opacity: 1,
    blend: "source-over",
    locked: false,
    shapes: [],
    ox: 0,
    oy: 0,
  };
  return { doc: { layers: { [bg.id]: bg, [vec.id]: vec }, order: [bg.id, vec.id] }, activeId: bg.id };
}

// Every field a layer keeps besides its own content. Saved files and autosaved
// drafts both start from this, so a draft can't lose what a save would keep.
function layerMeta(layer) {
  return {
    id: layer.id,
    name: layer.name,
    type: layer.type,
    visible: layer.visible,
    opacity: layer.opacity,
    blend: layer.blend,
    locked: !!layer.locked,
    ox: layer.ox,
    oy: layer.oy,
    effect: layer.effect || null,
    maskEnabled: !!layer.maskEnabled,
    clipToBelow: !!layer.clipToBelow,
  };
}

export function serializeLayer(layer) {
  const base = layerMeta(layer);
  if (layer.type === "raster") {
    return { ...base, contentHint: layer.contentHint || "edited", data: layer.canvas.toDataURL("image/png") };
  }
  if (layer.type === "text") {
    return {
      ...base,
      text: layer.text,
      fontFamily: layer.fontFamily,
      fontSize: layer.fontSize,
      fontWeight: layer.fontWeight,
      italic: !!layer.italic,
      color: layer.color,
      align: layer.align,
      maxWidth: layer.maxWidth,
    };
  }
  return { ...base, shapes: cloneShapes(layer.shapes) };
}

export function buildProjectPayload(editorDoc, docW, docH, activeId, selectedShape) {
  return {
    v: 3,
    w: docW,
    h: docH,
    aid: activeId,
    selectedShape,
    ...documentExtras(editorDoc),
    layers: editorDoc.order.map(id => serializeLayer(editorDoc.layers[id])),
  };
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) {
        reject(new Error("Failed to serialize canvas"));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

export async function buildDraftPayload(editorDoc, docW, docH, activeId, selectedShape) {
  const layers = await Promise.all(editorDoc.order.map(async id => {
    const layer = editorDoc.layers[id];
    if (!layer) return null;
    if (layer.type !== "raster") return serializeLayer(layer);
    return {
      ...layerMeta(layer),
      contentHint: layer.contentHint || "edited",
      blob: await canvasToBlob(layer.canvas),
    };
  }));
  return {
    v: 3,
    w: docW,
    h: docH,
    aid: activeId,
    selectedShape,
    ...documentExtras(editorDoc),
    layers: layers.filter(Boolean),
  };
}

function readProjectHeader(data) {
  if (!data || !Array.isArray(data.layers)) throw new Error("Bad format");
  if (data.layers.length > MAX_LAYERS) {
    throw new Error(`Bad format: more than ${MAX_LAYERS} layers`);
  }
  // The first files had no version number.
  const version = data.v ?? 1;
  if (version !== 1 && version !== 2 && version !== 3) throw new Error("Bad format");
  return { version: Math.max(2, version), guides: readGuides(data.guides), viewPrefs: readViewPrefs(data.viewPrefs) };
}

export async function hydrateProject(projectData) {
  const { version, guides, viewPrefs } = readProjectHeader(projectData);
  const width = toDocDim(projectData.w, DEFAULT_W);
  const height = toDocDim(projectData.h, DEFAULT_H);
  const nextDoc = { layers: {}, order: [], guides, viewPrefs };

  for (const rawLayer of projectData.layers) {
    if (rawLayer.type === "raster") {
      const layer = {
        id: rawLayer.id || uid(),
        name: rawLayer.name || "Raster",
        type: "raster",
        visible: rawLayer.visible !== false,
        opacity: rawLayer.opacity ?? 1,
        blend: rawLayer.blend || "source-over",
        locked: !!rawLayer.locked,
        contentHint: rawLayer.contentHint || (rawLayer.name === "Background" ? "background" : "edited"),
        effect: rawLayer.effect || null,
        maskEnabled: !!rawLayer.maskEnabled,
        clipToBelow: !!rawLayer.clipToBelow,
        canvas: makeCanvas(width, height),
        ox: toLayerOffset(rawLayer.ox),
        oy: toLayerOffset(rawLayer.oy),
      };
      if (rawLayer.data) {
        if (typeof rawLayer.data !== "string" || !rawLayer.data.startsWith("data:image/")) {
          throw new Error("Bad format: raster layer data must be a data:image URL");
        }
        if (rawLayer.data.length > MAX_RASTER_DATA_CHARS) {
          throw new Error("Bad format: raster layer image data is too large");
        }
        const img = new window.Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = rawLayer.data;
        });
        layer.canvas.getContext("2d").drawImage(img, 0, 0);
      }
      nextDoc.layers[layer.id] = layer;
      nextDoc.order.push(layer.id);
      continue;
    }

    if (rawLayer.type === "text") {
      const layer = {
        id: rawLayer.id || uid(),
        name: rawLayer.name || "Text",
        type: "text",
        visible: rawLayer.visible !== false,
        opacity: rawLayer.opacity ?? 1,
        blend: rawLayer.blend || "source-over",
        locked: !!rawLayer.locked,
        effect: rawLayer.effect || null,
        maskEnabled: !!rawLayer.maskEnabled,
        clipToBelow: !!rawLayer.clipToBelow,
        ox: toLayerOffset(rawLayer.ox),
        oy: toLayerOffset(rawLayer.oy),
        text: String(rawLayer.text ?? "").slice(0, MAX_TEXT_CHARS),
        fontFamily: rawLayer.fontFamily || "Inter, -apple-system, sans-serif",
        fontSize: rawLayer.fontSize || 48,
        fontWeight: rawLayer.fontWeight || 400,
        italic: !!rawLayer.italic,
        color: rawLayer.color || "#1b2a33",
        align: rawLayer.align || "left",
        maxWidth: rawLayer.maxWidth ?? null,
      };
      nextDoc.layers[layer.id] = layer;
      nextDoc.order.push(layer.id);
      continue;
    }

    const rawShapes = rawLayer.shapes || [];
    if (!Array.isArray(rawShapes)) throw new Error("Bad format: layer shapes must be an array");
    if (rawShapes.length > MAX_SHAPES_PER_LAYER) {
      throw new Error(`Bad format: more than ${MAX_SHAPES_PER_LAYER} shapes in a layer`);
    }
    const layer = {
      id: rawLayer.id || uid(),
      name: rawLayer.name || "Vector",
      type: "vector",
      visible: rawLayer.visible !== false,
      opacity: rawLayer.opacity ?? 1,
      blend: rawLayer.blend || "source-over",
      locked: !!rawLayer.locked,
      effect: rawLayer.effect || null,
      maskEnabled: !!rawLayer.maskEnabled,
      clipToBelow: !!rawLayer.clipToBelow,
      shapes: cloneShapes(rawShapes),
      ox: toLayerOffset(rawLayer.ox),
      oy: toLayerOffset(rawLayer.oy),
    };
    nextDoc.layers[layer.id] = layer;
    nextDoc.order.push(layer.id);
  }

  return {
    doc: nextDoc,
    docW: width,
    docH: height,
    activeId: projectData.aid && nextDoc.layers[projectData.aid] ? projectData.aid : nextDoc.order[0],
    selectedShape: projectData.selectedShape || null,
    version,
    guides,
    viewPrefs,
  };
}

export async function hydrateDraftPayload(data) {
  if (!data?.layers?.length) throw new Error("Bad format");
  const nextData = {
    ...data,
    layers: await Promise.all(data.layers.map(async layer => {
      if (layer.type !== "raster" || !layer.blob) return layer;
      return {
        ...layer,
        data: await blobToDataURL(layer.blob),
      };
    })),
  };
  return hydrateProject(nextData);
}

export function captureLayerSnapshot(layer) {
  if (!layer) return null;
  if (layer.type === "raster") {
    return {
      id: layer.id,
      name: layer.name,
      type: layer.type,
      visible: layer.visible,
      opacity: layer.opacity,
      blend: layer.blend,
      locked: !!layer.locked,
      contentHint: layer.contentHint || "edited",
      effect: layer.effect || null,
      maskEnabled: !!layer.maskEnabled,
      clipToBelow: !!layer.clipToBelow,
      ox: layer.ox,
      oy: layer.oy,
      imageData: layer.canvas.getContext("2d").getImageData(0, 0, layer.canvas.width, layer.canvas.height),
    };
  }
  if (layer.type === "text") {
    return {
      id: layer.id,
      name: layer.name,
      type: "text",
      visible: layer.visible,
      opacity: layer.opacity,
      blend: layer.blend,
      locked: !!layer.locked,
      effect: layer.effect || null,
      maskEnabled: !!layer.maskEnabled,
      clipToBelow: !!layer.clipToBelow,
      ox: layer.ox,
      oy: layer.oy,
      text: layer.text,
      fontFamily: layer.fontFamily,
      fontSize: layer.fontSize,
      fontWeight: layer.fontWeight,
      italic: !!layer.italic,
      color: layer.color,
      align: layer.align,
      maxWidth: layer.maxWidth,
    };
  }
  return {
    id: layer.id,
    name: layer.name,
    type: layer.type,
    visible: layer.visible,
    opacity: layer.opacity,
    blend: layer.blend,
    locked: !!layer.locked,
    effect: layer.effect || null,
    maskEnabled: !!layer.maskEnabled,
    clipToBelow: !!layer.clipToBelow,
    ox: layer.ox,
    oy: layer.oy,
    shapes: cloneShapes(layer.shapes),
  };
}

export function restoreLayerSnapshot(layerSnapshot, width, height) {
  if (layerSnapshot.type === "raster") {
    const canvas = makeCanvas(width, height);
    canvas.getContext("2d").putImageData(layerSnapshot.imageData, 0, 0);
    return {
      id: layerSnapshot.id,
      name: layerSnapshot.name,
      type: "raster",
      visible: layerSnapshot.visible,
      opacity: layerSnapshot.opacity,
      blend: layerSnapshot.blend,
      locked: !!layerSnapshot.locked,
      contentHint: layerSnapshot.contentHint || "edited",
      effect: layerSnapshot.effect || null,
      maskEnabled: !!layerSnapshot.maskEnabled,
      clipToBelow: !!layerSnapshot.clipToBelow,
      canvas,
      ox: layerSnapshot.ox,
      oy: layerSnapshot.oy,
    };
  }
  if (layerSnapshot.type === "text") {
    return {
      id: layerSnapshot.id,
      name: layerSnapshot.name,
      type: "text",
      visible: layerSnapshot.visible,
      opacity: layerSnapshot.opacity,
      blend: layerSnapshot.blend,
      locked: !!layerSnapshot.locked,
      effect: layerSnapshot.effect || null,
      maskEnabled: !!layerSnapshot.maskEnabled,
      clipToBelow: !!layerSnapshot.clipToBelow,
      ox: layerSnapshot.ox,
      oy: layerSnapshot.oy,
      text: layerSnapshot.text,
      fontFamily: layerSnapshot.fontFamily,
      fontSize: layerSnapshot.fontSize,
      fontWeight: layerSnapshot.fontWeight,
      italic: !!layerSnapshot.italic,
      color: layerSnapshot.color,
      align: layerSnapshot.align,
      maxWidth: layerSnapshot.maxWidth,
    };
  }
  return {
    id: layerSnapshot.id,
    name: layerSnapshot.name,
    type: "vector",
    visible: layerSnapshot.visible,
    opacity: layerSnapshot.opacity,
    blend: layerSnapshot.blend,
    locked: !!layerSnapshot.locked,
    effect: layerSnapshot.effect || null,
    maskEnabled: !!layerSnapshot.maskEnabled,
    clipToBelow: !!layerSnapshot.clipToBelow,
    shapes: cloneShapes(layerSnapshot.shapes),
    ox: layerSnapshot.ox,
    oy: layerSnapshot.oy,
  };
}
