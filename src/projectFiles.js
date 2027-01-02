export function supportsFileSave() {
  return typeof window !== "undefined" && typeof window.showSaveFilePicker === "function";
}

// Some browsers read the file after the click returns, so the address has to
// outlive it.
const DOWNLOAD_GRACE_MS = 1000;

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_GRACE_MS);
}

export async function saveProjectPayload(payload, currentHandle, suggestedName = "project.pforge") {
  if (supportsFileSave()) {
    const handle = currentHandle || await window.showSaveFilePicker({
      suggestedName,
      types: [
        {
          description: "PixelForge Project",
          accept: {
            "application/json": [".pforge"],
          },
        },
      ],
    });
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(payload));
    await writable.close();
    return { mode: "file", handle };
  }

  downloadBlob(new Blob([JSON.stringify(payload)], { type: "application/json" }), suggestedName);
  return { mode: "download", handle: null };
}
