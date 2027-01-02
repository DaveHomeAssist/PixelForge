async (page) => {
  // Real files in, real files out, in a real browser: exports against the
  // canvas, save and reopen, image import, and the first run path that picks a
  // canvas size. Fixtures come from scripts/build-smoke-fixtures.mjs.
  const baseUrl = page.url().split("#")[0];
  const screenshotRoot = "artifacts/smoke-visual";
  const fixtures = "scripts/fixtures";
  const result = { baseUrl, checks: [], failures: [], measurements: {} };
  let area = "files";

  const expect = (condition, check, message, selector = ".pf-viewport canvas") => {
    if (condition) result.checks.push({ viewport: area, check, selector, screenshotPath: "n/a" });
    else result.failures.push({ viewport: area, check, selector, message });
  };

  page.on("dialog", dialog => dialog.accept().catch(() => {}));
  // An error thrown inside the app fails the run, even when no check notices.
  page.on("pageerror", error => result.failures.push({ viewport: area, check: "page error", message: String(error?.stack || error).slice(0, 600) }));

  // Downloads are read from the page itself: every file the app hands to the
  // browser goes through URL.createObjectURL as a Blob.
  const installHelpers = () => page.evaluate(() => {
    if (window.__smoke) return;
    window.showSaveFilePicker = undefined;
    const files = [];
    const createObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      if (!(blob instanceof File)) files.push(blob);
      return createObjectURL(blob);
    };
    // Keeps the exact text of every project the editor opens.
    const opened = [];
    const readText = Blob.prototype.text;
    Blob.prototype.text = async function text() {
      const value = await readText.call(this);
      if (this instanceof File) opened.push(value);
      return value;
    };
    const pixelsOf = (source, width, height) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(source, 0, 0);
      return ctx.getImageData(0, 0, width, height);
    };
    const decode = async (blob) => {
      const bitmap = await createImageBitmap(blob);
      return pixelsOf(bitmap, bitmap.width, bitmap.height);
    };
    // Mean and worst difference per color channel inside a box.
    const diff = (a, b, box, offset = { x: 0, y: 0 }) => {
      let sum = 0;
      let max = 0;
      let over = 0;
      for (let y = box.y; y < box.y + box.h; y += 1) {
        for (let x = box.x; x < box.x + box.w; x += 1) {
          const i = (y * a.width + x) * 4;
          const j = ((y + offset.y) * b.width + x + offset.x) * 4;
          let worst = 0;
          for (let c = 0; c < 4; c += 1) {
            const d = Math.abs(a.data[i + c] - b.data[j + c]);
            sum += d;
            worst = Math.max(worst, d);
          }
          max = Math.max(max, worst);
          if (worst > 8) over += 1;
        }
      }
      const count = box.w * box.h;
      return { mean: +(sum / count / 4).toFixed(3), max, over: +(over / count).toFixed(4) };
    };
    // The document as the editor shows it, borders and all.
    const screen = (docW, docH, zoom) => {
      const viewport = document.querySelector(".pf-viewport");
      const canvas = viewport.querySelector("canvas");
      const w = docW * zoom;
      const h = docH * zoom;
      const left = (viewport.clientWidth - w) / 2;
      const top = (viewport.clientHeight - h) / 2;
      return { left, top, whole: Number.isInteger(left) && Number.isInteger(top), image: canvas.getContext("2d").getImageData(left, top, w, h) };
    };
    const openText = (text, name) => {
      const input = document.querySelector('input[type="file"][accept*=".pforge"]');
      const transfer = new DataTransfer();
      transfer.items.add(new File([text], name, { type: "application/json" }));
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    window.__smoke = { files, opened, decode, pixelsOf, diff, screen, openText };
  });

  const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 60)))));
  const goto = async (hash) => {
    await page.goto(`${baseUrl}${hash}`, { waitUntil: "networkidle" });
    await installHelpers();
  };
  const toast = async (text) => page.locator(".pf-toast", { hasText: text }).waitFor({ state: "visible", timeout: 8000 });
  // Opens a fixture from disk and returns it parsed.
  const openProject = async (name) => {
    await page.locator('input[type="file"][accept*=".pforge"]').setInputFiles(`${fixtures}/${name}`);
    await toast(`Loaded ${name}`);
    await settle();
    return JSON.parse(await page.evaluate(() => window.__smoke.opened.at(-1)));
  };
  // Opens a project from memory. The number keeps each "Loaded" message unique.
  let copies = 0;
  const openCopy = async (project) => {
    copies += 1;
    const name = `copy-${copies}.pforge`;
    await page.evaluate(([text, label]) => window.__smoke.openText(text, label), [JSON.stringify(project), name]);
    await toast(`Loaded ${name}`);
    await settle();
  };
  const fileCount = () => page.evaluate(() => window.__smoke.files.length);
  const waitForFile = async (before) => {
    for (let i = 0; i < 100; i += 1) {
      if (await fileCount() > before) return before;
      await page.waitForTimeout(100);
    }
    throw new Error("No file was handed to the browser");
  };
  // Returns the index of the exported file in window.__smoke.files.
  const exportAs = async ({ format = "png", scale = "1", background = true, region = false } = {}) => {
    const before = await fileCount();
    await page.getByRole("button", { name: "Export", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "Export" });
    await dialog.getByLabel("Format").selectOption(format);
    const listed = ["0.5", "1", "2", "3"].includes(scale);
    await dialog.getByLabel(/^Scale/).selectOption(listed ? scale : "custom");
    if (!listed) await dialog.getByLabel("Custom Scale").fill(scale);
    if (format !== "png") await dialog.getByLabel("Quality").fill("1");
    await dialog.getByLabel("Include Background").setChecked(background);
    if (region || await dialog.getByLabel("Selected Region Only").isEnabled()) await dialog.getByLabel("Selected Region Only").setChecked(region);
    await dialog.getByRole("button", { name: "Export", exact: true }).click();
    return waitForFile(before);
  };
  const describe = (index) => page.evaluate(async (i) => {
    const blob = window.__smoke.files[i];
    const head = Array.from(new Uint8Array(await blob.slice(0, 12).arrayBuffer()));
    const image = await window.__smoke.decode(blob);
    return { type: blob.type, head, width: image.width, height: image.height };
  }, index);
  const colorAt = (index, x, y) => page.evaluate(async ([i, px, py]) => {
    const image = await window.__smoke.decode(window.__smoke.files[i]);
    return Array.from(image.data.slice((py * image.width + px) * 4, (py * image.width + px) * 4 + 4));
  }, [index, x, y]);
  const near = (a, b, tolerance) => a.every((value, i) => Math.abs(value - b[i]) <= tolerance);
  const saveProject = async () => {
    const before = await fileCount();
    await page.keyboard.press("Control+s");
    const index = await waitForFile(before);
    return page.evaluate(i => window.__smoke.files[i].text(), index);
  };
  const comparePixels = (a, b) => page.evaluate(async ([one, two]) => {
    const tools = window.__smoke;
    const [left, right] = [await tools.decode(tools.files[one]), await tools.decode(tools.files[two])];
    return tools.diff(left, right, { x: 0, y: 0, w: left.width, h: left.height });
  }, [a, b]);

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    // The script before this one leaves unsaved work open. Leave the editor before
    // reloading, or the browser asks about it and the run stops at that question.
    await goto("#/home");
    await page.evaluate(() => window.localStorage.removeItem("PixelForge.autosave.v3"));
    await page.reload({ waitUntil: "networkidle" });
    await goto("#/editor");

    /* ---- The export is the canvas ---- */
    area = "export parity";
    const parity = await openProject("export-parity.pforge");
    // Centered at 150% the document has to land on whole pixels to compare.
    const odd = await page.evaluate(() => {
      const box = document.querySelector(".pf-viewport");
      return { w: box.clientWidth % 2, h: box.clientHeight % 2 };
    });
    if (odd.w || odd.h) {
      await page.setViewportSize({ width: 1440 + odd.w, height: 900 + odd.h });
      await openCopy(parity);
    }
    // The hand tool draws no cursor and no outline on the canvas.
    await page.getByRole("button", { name: "Hand", exact: true }).click();
    await page.mouse.move(5, 5);
    const SIZE = 400;
    const ZOOM = 1.5;
    const MARGIN = 14; // skips the frame and corner marks drawn on the canvas edge
    const cellNames = parity.layers.slice(1).map(layer => layer.name);

    const compareCells = async (index, checker) => page.evaluate(async ([i, size, zoom, margin, count, withChecker]) => {
      const tools = window.__smoke;
      const shown = tools.screen(size, size, zoom);
      let exported = await tools.decode(tools.files[i]);
      if (withChecker) {
        // Lay the clear export over the same checkerboard the editor draws.
        const board = document.createElement("canvas");
        board.width = size;
        board.height = size;
        const boardCtx = board.getContext("2d");
        for (let y = 0; y < size; y += 10) {
          for (let x = 0; x < size; x += 10) {
            boardCtx.fillStyle = (x / 10 + y / 10) % 2 === 0 ? "#f8fafc" : "#e7edf1";
            boardCtx.fillRect(x, y, 10, 10);
          }
        }
        const both = document.createElement("canvas");
        both.width = exported.width;
        both.height = exported.height;
        const ctx = both.getContext("2d", { willReadFrequently: true });
        ctx.scale(zoom, zoom);
        ctx.drawImage(board, 0, 0);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(await createImageBitmap(tools.files[i]), 0, 0);
        exported = ctx.getImageData(0, 0, both.width, both.height);
      }
      const cells = Array.from({ length: count }, (_, n) => tools.diff(shown.image, exported, {
        x: (20 + (n % 5) * 72) * zoom, y: (20 + Math.floor(n / 5) * 72) * zoom, w: 72 * zoom, h: 72 * zoom,
      }));
      const m = margin * zoom;
      return {
        whole: shown.whole, ratio: window.devicePixelRatio, width: exported.width,
        cells, all: tools.diff(shown.image, exported, { x: m, y: m, w: size * zoom - m * 2, h: size * zoom - m * 2 }),
      };
    }, [index, SIZE, ZOOM, MARGIN, cellNames.length, checker]);

    // `mean` is the average channel error out of 255 in one layer's cell.
    const matches = (cell) => cell.mean <= 0.25 && cell.over <= 0.005;
    const reportCells = (label, report) => {
      expect(report.whole && report.ratio === 1 && report.width === SIZE * ZOOM, `${label}: canvas and export line up`, JSON.stringify({ ...report, cells: undefined }));
      report.cells.forEach((cell, n) => {
        expect(matches(cell), `${label}: ${cellNames[n]}`, `Export differs from the canvas: ${JSON.stringify(cell)}`);
      });
      expect(matches(report.all), `${label}: whole picture`, `Export differs from the canvas: ${JSON.stringify(report.all)}`);
      result.measurements[label] = { all: report.all, worstMean: Math.max(...report.cells.map(cell => cell.mean)), worstMax: Math.max(...report.cells.map(cell => cell.max)) };
    };

    const full = await exportAs({ scale: "1.5" });
    await page.screenshot({ path: `${screenshotRoot}/export-parity-canvas.png` });
    reportCells("PNG on a photo", await compareCells(full, false));

    // The same comparison has to fail when an effect or blend is missing, or it proves nothing.
    const plain = structuredClone(parity);
    plain.layers.forEach(layer => { layer.effect = null; layer.blend = "source-over"; layer.opacity = 1; layer.maskEnabled = false; });
    await openCopy(plain);
    const flatIndex = await exportAs({ scale: "1.5" });
    const changed = await page.evaluate(async ([a, b, zoom, count]) => {
      const tools = window.__smoke;
      const [one, two] = [await tools.decode(tools.files[a]), await tools.decode(tools.files[b])];
      return Array.from({ length: count }, (_, n) => tools.diff(one, two, {
        x: (20 + (n % 5) * 72) * zoom, y: (20 + Math.floor(n / 5) * 72) * zoom, w: 72 * zoom, h: 72 * zoom,
      }));
    }, [full, flatIndex, ZOOM, cellNames.length]);
    changed.forEach((cell, n) => {
      const name = cellNames[n];
      if (name === "blend source-over" || name === "old clipping" || name === "old mask") return;
      expect(!matches(cell), `Export carries: ${name}`, `Removing it changed nothing: ${JSON.stringify(cell)}`);
    });

    // Clear page: blend modes must not mix with the checkerboard or with white.
    await openCopy({ ...parity, layers: parity.layers.slice(1) });
    await page.getByRole("button", { name: "Hand", exact: true }).click();
    await page.mouse.move(5, 5);
    await settle();
    reportCells("PNG on a clear page", await compareCells(await exportAs({ scale: "1.5", background: false }), true));

    /* ---- Formats, scales and a selected region ---- */
    area = "export formats";
    await openCopy(parity);
    const signatures = {
      png: head => head[0] === 0x89 && head[1] === 0x50,
      jpg: head => head[0] === 0xff && head[1] === 0xd8,
      webp: head => String.fromCharCode(...head.slice(8, 12)) === "WEBP",
    };
    const once = {};
    for (const format of ["png", "jpg", "webp"]) {
      for (const scale of [1, 2]) {
        const index = await exportAs({ format, scale: String(scale) });
        const info = await describe(index);
        expect(signatures[format](info.head) && info.width === SIZE * scale && info.height === SIZE * scale, `${format.toUpperCase()} at ${scale}x is a real ${format} of the right size`, JSON.stringify(info));
        once[`${format}${scale}`] = index;
        if (format === "png") continue;
        const lossy = await comparePixels(once[`png${scale}`], index);
        result.measurements[`${format} ${scale}x against PNG`] = lossy;
        expect(lossy.mean <= 4, `${format.toUpperCase()} at ${scale}x shows the same picture as the PNG`, JSON.stringify(lossy));
      }
    }
    // Shrinking the 2x export by half has to give the 1x export, shadows included.
    const halved = await page.evaluate(async ([small, large, count]) => {
      const tools = window.__smoke;
      const [one, two] = [await tools.decode(tools.files[small]), await tools.decode(tools.files[large])];
      const half = new ImageData(one.width, one.height);
      for (let y = 0; y < one.height; y += 1) {
        for (let x = 0; x < one.width; x += 1) {
          for (let c = 0; c < 4; c += 1) {
            const at = (dx, dy) => two.data[((y * 2 + dy) * two.width + x * 2 + dx) * 4 + c];
            half.data[(y * one.width + x) * 4 + c] = Math.round((at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4);
          }
        }
      }
      return Array.from({ length: count }, (_, n) => tools.diff(one, half, { x: 20 + (n % 5) * 72, y: 20 + Math.floor(n / 5) * 72, w: 72, h: 72 }));
    }, [once.png1, once.png2, cellNames.length]);
    result.measurements["2x halved against 1x"] = { worstMean: Math.max(...halved.map(cell => cell.mean)) };
    halved.forEach((cell, n) => expect(cell.mean <= 3, `2x keeps the size of: ${cellNames[n]}`, `2x and 1x disagree: ${JSON.stringify(cell)}`));

    await page.getByRole("button", { name: "Marquee Select", exact: true }).click();
    const origin = await page.evaluate(([size, zoom]) => {
      const box = document.querySelector(".pf-viewport canvas").getBoundingClientRect();
      const at = window.__smoke.screen(size, size, zoom);
      return { x: box.left + at.left, y: box.top + at.top };
    }, [SIZE, ZOOM]);
    const region = { x: 40, y: 100, w: 200, h: 160 };
    await page.mouse.move(origin.x + region.x * ZOOM, origin.y + region.y * ZOOM);
    await page.mouse.down();
    await page.mouse.move(origin.x + (region.x + region.w) * ZOOM, origin.y + (region.y + region.h) * ZOOM, { steps: 5 });
    await page.mouse.up();
    await settle();
    const cropIndex = await exportAs({ region: true });
    const crop = await page.evaluate(async ([a, b, box]) => {
      const tools = window.__smoke;
      const [part, whole] = [await tools.decode(tools.files[a]), await tools.decode(tools.files[b])];
      const sized = part.width === box.w && part.height === box.h;
      return { width: part.width, height: part.height, ...(sized ? tools.diff(part, whole, { x: 0, y: 0, w: box.w, h: box.h }, { x: box.x, y: box.y }) : {}) };
    }, [cropIndex, once.png1, region]);
    result.measurements["selected region"] = crop;
    expect(crop.width === region.w && crop.height === region.h && matches(crop), "Selected Region Only exports exactly that part", JSON.stringify(crop));

    /* ---- Save, open, save again ---- */
    area = "save and open";
    const original = await openProject("round-trip.pforge");
    const firstText = await saveProject();
    const shownFirst = await exportAs({ scale: "1" });
    const first = JSON.parse(firstText);
    const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
    expect(same([original.v, original.w, original.h, original.aid], [first.v, first.w, first.h, first.aid]), "Page size and active layer survive a save", JSON.stringify([first.v, first.w, first.h, first.aid]));
    expect(first.layers.length === original.layers.length, "No layer is lost in a save", `${first.layers.length} layers`);
    for (const [n, layer] of original.layers.entries()) {
      const saved = first.layers[n] || {};
      const lost = Object.keys(layer).filter(key => key !== "data" && !same(layer[key], saved[key]));
      expect(lost.length === 0, `Every field of the ${layer.type} layer "${layer.id}" survives a save`, `Changed: ${lost.map(key => `${key} ${JSON.stringify(layer[key])} to ${JSON.stringify(saved[key])}`).join("; ")}`);
      if (!layer.data) continue;
      const pixels = await page.evaluate(async (urls) => {
        const tools = window.__smoke;
        const images = [];
        for (const url of urls) {
          const image = new Image();
          image.src = url;
          await image.decode();
          images.push(tools.pixelsOf(image, image.naturalWidth, image.naturalHeight));
        }
        return tools.diff(images[0], images[1], { x: 0, y: 0, w: images[0].width, h: images[0].height });
      }, [layer.data, saved.data]);
      expect(pixels.max === 0, `Every pixel of the raster layer "${layer.id}" survives a save`, JSON.stringify(pixels));
    }
    await openCopy(first);
    const secondText = await saveProject();
    expect(firstText === secondText, "The saved project opens and saves again without a single change", "The second save differs from the first");
    const reopened = await comparePixels(shownFirst, await exportAs({ scale: "1" }));
    expect(reopened.max === 0, "The reopened project exports the same pixels", JSON.stringify(reopened));

    /* ---- Save, autosave and undo while a selection is being moved ---- */
    area = "moving a selection";
    // One photo layer, so the moved pixels and their layer are stacked the same way.
    const photo = { ...parity, layers: parity.layers.slice(0, 1) };
    const selectPart = async () => {
      await openCopy(photo);
      await page.getByRole("button", { name: "Marquee Select", exact: true }).click();
      await page.mouse.move(origin.x + 40 * ZOOM, origin.y + 100 * ZOOM);
      await page.mouse.down();
      await page.mouse.move(origin.x + 160 * ZOOM, origin.y + 200 * ZOOM, { steps: 5 });
      await page.mouse.up();
    };
    const nudge = async (count) => {
      for (let i = 0; i < count; i += 1) await page.keyboard.press("Shift+ArrowRight");
      await settle();
    };
    const samePicture = async (a, b, check) => {
      const pixels = await comparePixels(a, b);
      expect(pixels.max <= 1, check, JSON.stringify(pixels));
    };
    await selectPart();
    const still = await exportAs({ scale: "1" });
    await nudge(9);
    const moved = await exportAs({ scale: "1" });
    const shift = await comparePixels(still, moved);
    expect(shift.over > 0.02, "Arrow keys move the selected pixels", JSON.stringify(shift));
    expect((await page.locator(".pf-status").innerText()).includes("Unsaved draft"), "A move counts as unsaved work", "The status bar does not say so", ".pf-status");
    const midMove = await saveProject();
    await samePicture(moved, await exportAs({ scale: "1" }), "Saving in the middle of a move changes nothing on screen");
    await page.keyboard.press("Control+z");
    await settle();
    await samePicture(still, await exportAs({ scale: "1" }), "Undo in the middle of a move brings the original back");
    await page.keyboard.press("Control+Shift+z");
    await settle();
    await samePicture(moved, await exportAs({ scale: "1" }), "Redo moves the pixels again");
    await openCopy(JSON.parse(midMove));
    await samePicture(moved, await exportAs({ scale: "1" }), "A project saved in the middle of a move opens with the moved pixels");

    await selectPart();
    await nudge(9);
    await page.keyboard.press("Escape");
    await settle();
    await samePicture(moved, await exportAs({ scale: "1" }), "Escape drops the pixels where they are");
    await page.keyboard.press("Control+z");
    await settle();
    await samePicture(still, await exportAs({ scale: "1" }), "Undo after the drop brings the original back");

    await selectPart();
    await nudge(4);
    await page.mouse.move(origin.x + 120 * ZOOM, origin.y + 150 * ZOOM);
    await page.mouse.down();
    await page.mouse.move(origin.x + 170 * ZOOM, origin.y + 150 * ZOOM, { steps: 5 });
    await page.mouse.up();
    await settle();
    await samePicture(moved, await exportAs({ scale: "1" }), "A drag continues from where the arrow keys left off");

    await selectPart();
    await nudge(9);
    const kept = await page.evaluate(i => new Promise(done => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result);
      reader.readAsDataURL(window.__smoke.files[i]);
    }), moved);
    await page.waitForTimeout(2000); // autosave waits 0.9 seconds after the last change
    await goto("#/home");
    await page.reload({ waitUntil: "networkidle" });
    await goto("#/editor");
    await page.getByRole("button", { name: "Recover Draft" }).click();
    await toast("Recovered autosaved draft");
    await settle();
    const recovered = await exportAs({ scale: "1" });
    // The page's security policy blocks fetching a data: address, so decode it by hand.
    const keptIndex = await page.evaluate((url) => {
      const bytes = Uint8Array.from(atob(url.split(",")[1]), char => char.charCodeAt(0));
      return window.__smoke.files.push(new Blob([bytes], { type: "image/png" })) - 1;
    }, kept);
    await samePicture(keptIndex, recovered, "A draft autosaved in the middle of a move recovers with the moved pixels");

    /* ---- Edits stay inside a selection ---- */
    area = "inside a selection";
    // Someone who used the editor before has the old preview flags stored as off.
    // Every adjustment has to be on their menu all the same.
    await goto("#/home");
    await page.evaluate(() => {
      const key = "PixelForge.prefs.v1";
      const prefs = JSON.parse(window.localStorage.getItem(key) || "{}");
      prefs.uiPrefs = { ...prefs.uiPrefs, tier2Flags: { adjustments: false, colorStack: false, serializationV2: false } };
      window.localStorage.setItem(key, JSON.stringify(prefs));
    });
    await page.reload({ waitUntil: "networkidle" });
    await goto("#/editor");
    const tool = (name) => page.getByRole("button", { name, exact: true }).click();
    const drag = async (points) => {
      await page.mouse.move(origin.x + points[0][0] * ZOOM, origin.y + points[0][1] * ZOOM);
      await page.mouse.down();
      for (const [x, y] of points.slice(1)) await page.mouse.move(origin.x + x * ZOOM, origin.y + y * ZOOM, { steps: 4 });
      await page.mouse.up();
      await settle();
    };
    // Bent on purpose: its bounding box holds plenty of pixels that are not selected.
    const outline = [[80, 80], [320, 120], [220, 200], [330, 330], [120, 300]];
    const lasso = async () => {
      await tool("Lasso Select");
      await drag([...outline, outline[0]]);
    };
    const menu = async (name, item) => {
      await page.getByRole("button", { name, exact: true }).click();
      await page.getByRole("menuitem", { name: item, exact: true }).click();
      await settle();
    };
    const undo = async () => {
      await page.keyboard.press("Control+z");
      await settle();
    };
    // Changed pixels in `b`, split by whether `mask` differs from `a` there.
    const split = (a, b, mask) => page.evaluate(async (indexes) => {
      const tools = window.__smoke;
      const [one, two, three] = await Promise.all(indexes.map(i => tools.decode(tools.files[i])));
      const count = { inside: 0, outside: 0, selected: 0 };
      for (let i = 0; i < one.data.length; i += 4) {
        const differs = (image) => [0, 1, 2, 3].some(c => one.data[i + c] !== image.data[i + c]);
        const inside = differs(three);
        if (inside) count.selected += 1;
        if (differs(two)) count[inside ? "inside" : "outside"] += 1;
      }
      return count;
    }, [a, b, mask]);
    const shot = () => exportAs({ scale: "1", background: false });

    // The photo is a smooth blend, which a blur leaves as it is. Squares give it detail.
    const detailed = { ...photo, layers: [{ ...photo.layers[0], data: await page.evaluate(async ([url, size]) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      for (let y = 0; y < size; y += 8) {
        for (let x = 0; x < size; x += 8) {
          ctx.fillStyle = (x + y) % 16 ? "rgba(0, 0, 0, 0.3)" : "rgba(255, 255, 255, 0.3)";
          ctx.fillRect(x, y, 8, 8);
        }
      }
      return canvas.toDataURL();
    }, [photo.layers[0].data, SIZE]) }] };
    await openCopy(detailed);
    const whole = await shot();
    // Cutting the lasso out shows which pixels the app selected.
    await lasso();
    await page.keyboard.press("Delete");
    await settle();
    const hole = await shot();
    await undo();
    const corners = outline.reduce((sum, [x, y], i) => {
      const [nextX, nextY] = outline[(i + 1) % outline.length];
      return sum + x * nextY - nextX * y;
    }, 0);
    const drawnArea = Math.abs(corners) / 2;
    const cut = await split(whole, hole, hole);
    expect(Math.abs(cut.selected - drawnArea) < drawnArea * 0.02, "The lasso selects the shape that was drawn", `${cut.selected} pixels, drew ${drawnArea}`);

    await lasso();
    const staysInside = async (name, act, least = 50) => {
      await act();
      const count = await split(whole, await shot(), hole);
      expect(count.outside === 0 && count.inside >= least, `Stays inside a lasso: ${name}`, JSON.stringify(count));
      await undo();
      const back = await comparePixels(whole, await shot());
      expect(back.max === 0, `One undo takes back: ${name}`, JSON.stringify(back));
      return count;
    };
    const stroke = [[20, 90], [380, 160], [30, 250], [390, 320]];
    await page.getByRole("tab", { name: /^Tool/ }).click();
    for (const preset of ["Soft", "Pencil", "Spray", "Marker"]) {
      await tool("Brush");
      await page.getByRole("button", { name: `${preset} brush`, exact: true }).click();
      await staysInside(`${preset} brush`, () => drag(stroke));
    }
    await tool("Eraser");
    await staysInside("Eraser", () => drag(stroke));
    await tool("Bucket Fill");
    await page.getByLabel("Bucket tolerance").fill("255");
    const bucket = await staysInside("Bucket Fill", () => drag([[200, 160]]), 10000);
    expect(bucket.inside > cut.selected * 0.98, "Bucket Fill reaches the whole lasso", JSON.stringify(bucket));
    await tool("Gradient");
    await staysInside("Gradient", () => drag([[20, 20], [380, 380]]), 10000);

    const dialogs = {
      Brightness: 60, Contrast: 50, Hue: 90, Saturation: -80, Lightness: 30, Threshold: 120, Posterize: 3,
      "Gaussian Blur": 6, "Motion Blur": 12, Noise: 40,
    };
    for (const [name, amount] of Object.entries(dialogs)) {
      await staysInside(name, async () => {
        await menu("Image", `${name}…`);
        await page.getByRole("dialog", { name }).getByRole("slider", { name: "Amount" }).fill(String(amount));
        await page.getByRole("button", { name: "OK", exact: true }).click();
        await page.getByRole("dialog", { name }).waitFor({ state: "detached" });
        await settle();
      });
    }
    for (const name of ["Invert", "Grayscale", "Sepia", "Sharpen"]) await staysInside(name, () => menu("Image", name));
    for (const name of ["Grayscale", "Sharpen", "Blur"]) await staysInside(`Edit menu ${name}`, () => menu("Edit", name));
    for (const name of ["Brightness +18", "Contrast +28", "Saturation +24", "Invert", "Grayscale", "Sepia", "Threshold", "Posterize", "Sharpen"]) {
      await staysInside(`Command palette ${name}`, async () => {
        await page.keyboard.press("Control+k");
        await page.getByRole("dialog", { name: /command/i }).getByRole("option", { name: new RegExp(`^${name.replace("+", "\\+")}(?! Selection)`) }).click();
        await settle();
      });
    }

    area = "levels and curves";
    for (const [name, slider, value] of [["Levels", "Black point", "90"], ["Curves", "Output", "200"]]) {
      const dialog = page.getByRole("dialog", { name });
      // A sum over the preview is enough to see it change while the slider moves.
      const shown = () => dialog.getByLabel(`${name} preview`).evaluate(canvas => {
        const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
        return data.reduce((sum, part) => sum + part, 0);
      });
      await menu("Image", `${name}…`);
      const first = await shown();
      await dialog.getByRole("slider", { name: slider }).fill(value);
      await settle();
      expect(await shown() !== first, `${name} previews before OK`, "Moving the slider changed nothing in the preview", ".pf-adjust-preview");
      await page.screenshot({ path: `${screenshotRoot}/${name.toLowerCase()}-dialog.png` });
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await settle();
      const cancelled = await comparePixels(whole, await shot());
      expect(cancelled.max === 0, `Cancel leaves the picture alone: ${name}`, JSON.stringify(cancelled));
      await staysInside(name, async () => {
        await menu("Image", `${name}…`);
        await dialog.getByRole("slider", { name: slider }).fill(value);
        await dialog.getByRole("button", { name: "OK", exact: true }).click();
        await dialog.waitFor({ state: "detached" });
        await settle();
      });
    }
    // Dragging on the graph adds a point where it starts and moves it.
    await staysInside("Curves, dragged on the graph", async () => {
      await menu("Image", "Curves…");
      const dialog = page.getByRole("dialog", { name: "Curves" });
      const graph = await dialog.getByRole("group", { name: /^Curve/ }).boundingBox();
      await page.mouse.move(graph.x + graph.width * 0.5, graph.y + graph.height * 0.3);
      await page.mouse.down();
      await page.mouse.move(graph.x + graph.width * 0.4, graph.y + graph.height * 0.2, { steps: 4 });
      await page.mouse.up();
      expect(await dialog.getByLabel("Curve point", { exact: true }).locator("option").count() === 3, "A drag on the graph adds one point", "Point count is off", ".pf-tone-curve");
      const at = [Number(await dialog.getByLabel("Input value").innerText()), Number(await dialog.getByLabel("Output value").innerText())];
      expect(Math.abs(at[0] - 102) <= 3 && Math.abs(at[1] - 204) <= 3, "The new point follows the pointer", JSON.stringify(at), ".pf-tone-curve");
      await dialog.getByRole("button", { name: "OK", exact: true }).click();
      await dialog.waitFor({ state: "detached" });
      await settle();
    });
    for (const [width, height] of [[390, 844], [844, 390]]) {
      const size = page.viewportSize();
      await menu("Image", "Curves…");
      await page.setViewportSize({ width, height });
      await settle();
      const fit = await page.evaluate(() => {
        const box = document.querySelector(".pf-modal").getBoundingClientRect();
        const root = document.scrollingElement;
        const inside = box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight;
        return { inside, page: root.scrollHeight - root.clientHeight, side: document.querySelector(".pf-modal").scrollWidth - document.querySelector(".pf-modal").clientWidth };
      });
      expect(fit.inside && fit.page <= 0 && fit.side <= 0, `Curves fits ${width}x${height}`, JSON.stringify(fit), ".pf-modal");
      await page.screenshot({ path: `${screenshotRoot}/curves-${width}x${height}.png` });
      await page.keyboard.press("Escape");
      await page.setViewportSize(size);
      await settle();
    }

    area = "image menu";
    for (const [width, height] of [[1366, 768], [1024, 600]]) {
      const size = page.viewportSize();
      await page.setViewportSize({ width, height });
      await page.getByRole("button", { name: "Image", exact: true }).click();
      await settle();
      const fit = await page.evaluate(() => {
        const box = document.querySelector(".pf-menu-popover").getBoundingClientRect();
        const root = document.scrollingElement;
        return { inside: box.left >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight, page: root.scrollHeight - root.clientHeight };
      });
      expect(fit.inside && fit.page <= 0, `The Image menu fits ${width}x${height}`, JSON.stringify(fit), ".pf-menu-popover");
      await page.screenshot({ path: `${screenshotRoot}/image-menu-${width}x${height}.png` });
      await page.keyboard.press("Escape");
      await page.setViewportSize(size);
      await settle();
    }

    area = "shape a selection";
    const count = async (check) => {
      await openCopy(detailed);
      await lasso();
      await check();
      await menu("Image", "Invert");
      const result = await split(whole, await shot(), hole);
      await undo();
      return result;
    };
    const sized = (kind, pixels) => async () => {
      await menu("Edit", `${kind} Selection…`);
      await page.getByLabel("Pixels").fill(String(pixels));
      await page.getByRole("button", { name: "Apply", exact: true }).click();
      await settle();
    };
    const plainCount = await count(async () => {});
    const inverted = await count(() => menu("Edit", "Invert Selection"));
    expect(inverted.inside === 0 && inverted.outside > 400 * 400 * 0.95 - cut.selected, "Invert Selection edits exactly the other pixels", JSON.stringify(inverted));
    const grown = await count(sized("Expand", 6));
    expect(grown.outside > 3000 && grown.inside === plainCount.inside, "Expand Selection reaches past the lasso on every side", JSON.stringify(grown));
    const shrunk = await count(sized("Contract", 6));
    expect(shrunk.outside === 0 && shrunk.inside < plainCount.inside - 3000, "Contract Selection pulls the edge in", JSON.stringify(shrunk));
    const soft = await count(sized("Feather", 12));
    expect(soft.outside > 3000 && soft.inside > plainCount.inside * 0.9, "Feather Selection spreads across the edge", JSON.stringify(soft));
    await page.screenshot({ path: `${screenshotRoot}/feathered-selection.png` });

    area = "outside a selection";
    await openCopy(detailed);
    await lasso();
    const steps = () => page.locator("#pf-panel-tab-history .pf-tab-meta").allInnerTexts();
    const stepsBefore = JSON.stringify(await steps());
    await tool("Brush");
    await drag([[10, 390], [60, 390]]);
    await toast("outside the selection");
    const missed = await comparePixels(whole, await shot());
    expect(missed.max === 0 && JSON.stringify(await steps()) === stepsBefore, "A stroke outside the selection says so and changes nothing", JSON.stringify(missed));
    await page.keyboard.press("Escape");
    await drag([[10, 390], [60, 390]]);
    const free = await comparePixels(whole, await shot());
    expect(free.over > 0, "After Esc the brush paints anywhere again", JSON.stringify(free));

    /* ---- Color picker ---- */
    area = "color picker";
    await page.keyboard.press("Escape");
    const picker = page.locator("[data-color-picker-popover]");
    const primary = () => page.getByLabel("Primary color hex value").inputValue();
    const palette = () => page.getByRole("tab", { name: /^Properties/ }).click();
    const openPicker = async () => {
      await palette();
      await page.getByRole("button", { name: "Primary color picker", exact: true }).click();
      await picker.waitFor({ state: "visible" });
    };
    await palette();
    const clipped = await page.locator(".pf-hex-row .pf-input").evaluateAll(fields => fields.filter(field => field.scrollWidth > field.clientWidth).map(field => field.value));
    expect(clipped.length === 0, "The whole hex value fits beside each color box", clipped.join(", "), ".pf-hex-row");
    await openPicker();
    await picker.getByLabel("HEX value").fill("#ffffff");
    const rainbow = await picker.getByRole("slider", { name: "Hue", exact: true }).evaluate(slider => getComputedStyle(slider).backgroundImage);
    expect(rainbow.includes("rgb(0, 255, 0)"), "The hue slider shows its colors", rainbow, ".pf-color-picker-hue");
    await picker.getByRole("slider", { name: "Hue", exact: true }).fill("240");
    const pad = await picker.locator(".pf-color-picker-sv").boundingBox();
    await page.mouse.move(pad.x + pad.width * 0.5, pad.y + pad.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(pad.x + pad.width - 1, pad.y + 1, { steps: 8 });
    await page.mouse.up();
    await settle();
    const dragged = await primary();
    const [red, green, blue] = [1, 3, 5].map(at => parseInt(dragged.slice(at, at + 2), 16));
    expect(red < 12 && green < 12 && blue > 240, "The hue holds on white and a drag picks a full blue", dragged, "[data-color-picker-popover]");
    await page.screenshot({ path: `${screenshotRoot}/color-picker.png` });
    await picker.getByLabel("Palette name").fill("Show");
    await picker.getByRole("button", { name: "Save color" }).click();
    await picker.getByLabel("HEX value").fill("#ff8000");
    await picker.getByRole("button", { name: "Save color" }).click();
    expect(await picker.getByRole("button", { name: /^Show #/ }).count() === 2, "A palette holds more than one color", "Colors in Show: not 2", ".pf-color-picker-palettes");
    await page.keyboard.press("Escape");
    expect(await picker.count() === 0 && await primary() === "#ff8000", "Escape closes the picker and keeps the color", await primary());
    await page.waitForTimeout(500);
    await goto("#/home");
    await page.reload({ waitUntil: "networkidle" });
    await goto("#/editor");
    await palette();
    // A new canvas starts with the standard colors. The last ones are a click away.
    expect(await page.getByTitle("#ff8000", { exact: true }).count() === 1, "The last color is in the recent colors on the next visit", "No #ff8000", ".pf-recent-row");
    await openPicker();
    expect(await picker.getByRole("button", { name: /^Show #/ }).count() === 2, "Saved palettes are there on the next visit", "Show is gone", ".pf-color-picker-palettes");
    await picker.getByRole("button", { name: "Delete palette Show" }).click();
    expect(await picker.getByRole("button", { name: /^Show #/ }).count() === 0, "A palette can be deleted", "Show is still there", ".pf-color-picker-palettes");
    await page.keyboard.press("Escape");
    for (const [width, height] of [[1024, 600], [390, 844], [844, 390]]) {
      const size = page.viewportSize();
      await page.setViewportSize({ width, height });
      await settle();
      await openPicker();
      await settle();
      const fit = await page.evaluate(() => {
        const box = document.querySelector("[data-color-picker-popover]").getBoundingClientRect();
        const root = document.scrollingElement;
        return { inside: box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight, page: root.scrollHeight - root.clientHeight };
      });
      expect(fit.inside && fit.page <= 0, `The color picker fits ${width}x${height}`, JSON.stringify(fit), "[data-color-picker-popover]");
      await page.screenshot({ path: `${screenshotRoot}/color-picker-${width}x${height}.png` });
      await page.keyboard.press("Escape");
      await page.setViewportSize(size);
      await settle();
    }

    area = "recolor a shape";
    await openCopy({
      ...detailed, aid: "s1",
      layers: [...detailed.layers, { id: "s1", name: "Shapes", type: "vector", visible: true, opacity: 1, blend: "source-over", locked: false, ox: 0, oy: 0, shapes: [] }],
    });
    // The starter tips sit in the middle of a canvas that nobody has drawn on yet.
    // Hide Starter Tips is remembered, and a later check needs them back.
    const tips = page.locator(".pf-starter-card").getByRole("button", { name: /^Start Painting/ });
    if (await tips.count()) await tips.click();
    await page.getByRole("tab", { name: /Layers/ }).click();
    await page.getByRole("button", { name: /^Select Shapes layer/ }).click();
    await tool("Rectangle");
    const canvasBox = await page.locator(".pf-viewport canvas").boundingBox();
    const middle = { x: canvasBox.x + canvasBox.width / 2, y: canvasBox.y + canvasBox.height / 2 };
    await page.mouse.move(middle.x - 40, middle.y - 40);
    await page.mouse.down();
    await page.mouse.move(middle.x + 40, middle.y + 40, { steps: 4 });
    await page.mouse.up();
    await settle();
    await palette();
    const fillBox = page.getByRole("button", { name: "Fill color picker", exact: true });
    const fillShown = () => fillBox.evaluate(box => box.style.background);
    const inTheShape = async () => colorAt(await shot(), 200, 200);
    const [shownBefore, paintedBefore] = [await fillShown(), await inTheShape()];
    await fillBox.click();
    await picker.getByLabel("HEX value").fill("#00c040");
    await picker.getByRole("slider", { name: "Hue", exact: true }).fill("0");
    await page.keyboard.press("Escape");
    await settle();
    expect(near(await inTheShape(), [192, 0, 0, 255], 4), "The picker recolors the selected shape", JSON.stringify(await inTheShape()));
    await undo();
    expect(near(await inTheShape(), paintedBefore, 1), "One undo takes back the whole recolor", JSON.stringify(await inTheShape()));
    expect(await fillShown() === shownBefore, "The Fill box follows the undo", await fillShown(), ".pf-color-inline");
    await page.keyboard.press("Control+Shift+z");
    await settle();
    expect(await fillShown() !== shownBefore, "The Fill box follows the redo", await fillShown(), ".pf-color-inline");

    /* ---- Older and newer project files ---- */
    area = "project versions";
    // The reload above cleared the earlier pictures, so take this one again.
    await openCopy(detailed);
    const detailedShot = await shot();
    for (const version of [undefined, 1, 2, 3]) {
      const old = { ...detailed };
      if (version === undefined) delete old.v;
      else old.v = version;
      await openCopy(old);
      await samePicture(detailedShot, await shot(), `A file with ${version ? `version ${version}` : "no version number"} opens with the same picture`);
      const saved = await saveProject();
      expect(JSON.parse(saved).v === 3 && !("guides" in JSON.parse(saved)), `${version ? `Version ${version}` : "No version"} saves as version 3`, saved.slice(0, 80));
      await openCopy(JSON.parse(saved));
      await samePicture(detailedShot, await shot(), `${version ? `Version ${version}` : "No version"} looks the same after a save and a reopen`);
    }
    const extras = { guides: { x: [40, 200], y: [120] }, viewPrefs: { showGrid: true } };
    await openCopy({ ...detailed, ...extras });
    await samePicture(detailedShot, await shot(), "A file that carries guides opens with the same picture");
    const carried = JSON.parse(await saveProject());
    expect(JSON.stringify({ guides: carried.guides, viewPrefs: carried.viewPrefs }) === JSON.stringify(extras), "Guides in a file are still there after a save", JSON.stringify(carried.guides));

    /* ---- Import real images ---- */
    area = "import";
    for (const [name, clear4] of [["quadrants.png", true], ["quadrants.jpg", false], ["quadrants.svg", true]]) {
      await goto("#/home");
      await goto("#/editor");
      await settle();
      await page.locator('input[type="file"][accept*="image/"]').setInputFiles(`${fixtures}/${name}`);
      await toast(`Imported ${name}`);
      // Hide the white background layer so clear pixels stay clear.
      await page.getByRole("tab", { name: /Layers/ }).click();
      await page.getByRole("button", { name: "Hide Background layer" }).click();
      const index = await exportAs({ background: false });
      const info = await describe(index);
      // A 120x80 picture lands centered at its own size on the 1200x800 page.
      const points = [[570, 380], [630, 380], [570, 420], [630, 420]];
      const colors = [];
      for (const [x, y] of points) colors.push(await colorAt(index, x, y));
      const wanted = [[208, 32, 48, 255], [32, 160, 80, 255], [40, 80, 208, 255], clear4 ? [0, 0, 0, 0] : [255, 255, 255, 255]];
      expect(info.width === 1200 && colors.every((color, n) => near(color, wanted[n], 4)), `${name} imports with its own colors and place`, JSON.stringify(colors));
    }

    /* ---- Trim keeps every kind of layer ---- */
    area = "trim";
    const layerBase = { visible: true, opacity: 1, blend: "source-over", locked: false, ox: 0, oy: 0, effect: null, maskEnabled: false, clipToBelow: false };
    const boxShape = { type: "rect", fill: "#2060d0", stroke: "#102040", strokeWidth: 12 };
    const words = { ...layerBase, type: "text", text: "Trim me", fontFamily: "system-arial", fontSize: 30, fontWeight: 700, italic: false, color: "#224466", align: "left", maxWidth: 0 };
    const dot = await page.evaluate((size) => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      canvas.getContext("2d").fillRect(190, 190, 20, 20);
      return canvas.toDataURL();
    }, SIZE);
    const dotLayer = { ...layerBase, id: "dot", name: "Dot", type: "raster", contentHint: "edited", data: dot };
    // Opaque pixels, and where they start and end.
    const inked = async (index) => page.evaluate(async (i) => {
      const { data, width, height } = await window.__smoke.decode(window.__smoke.files[i]);
      const seen = { width, height, pixels: 0, left: width, top: height, right: 0, bottom: 0 };
      for (let at = 0; at < data.length; at += 4) {
        if (!data[at + 3]) continue;
        const x = (at / 4) % width;
        const y = Math.floor(at / 4 / width);
        seen.pixels += 1;
        seen.left = Math.min(seen.left, x);
        seen.top = Math.min(seen.top, y);
        seen.right = Math.max(seen.right, x + 1);
        seen.bottom = Math.max(seen.bottom, y + 1);
      }
      return seen;
    }, index);
    for (const [name, layers] of [
      ["a shape", [dotLayer, { ...layerBase, id: "box", name: "Box", type: "vector", shapes: [{ ...boxShape, id: "b", x: 50, y: 60, w: 60, h: 50 }] }]],
      ["a shape with a shadow", [dotLayer, { ...layerBase, id: "box", name: "Box", type: "vector", effect: "shadow", shapes: [{ ...boxShape, id: "b", x: 260, y: 240, w: 60, h: 50 }] }]],
      ["text", [dotLayer, { ...words, id: "words", name: "Words", ox: 60, oy: 300 }]],
      ["text and shapes with no pixels", [{ ...words, id: "words", name: "Words", ox: 60, oy: 300 }, { ...layerBase, id: "box", name: "Box", type: "vector", shapes: [{ ...boxShape, id: "b", x: 50, y: 60, w: 60, h: 50 }] }]],
    ]) {
      await openCopy({ v: 3, w: SIZE, h: SIZE, aid: layers[0].id, selectedShape: null, layers });
      const untrimmed = await shot();
      const before = await inked(untrimmed);
      await menu("Image", "Trim Canvas");
      const after = await inked(await shot());
      expect(after.pixels === before.pixels, `Trim keeps ${name}`, JSON.stringify({ before, after }));
      expect(after.width === before.right - before.left && after.height === before.bottom - before.top, `Trim leaves no clear edge around ${name}`, JSON.stringify({ before, after }));
      await undo();
      const back = await comparePixels(untrimmed, await shot());
      expect(back.max === 0, `One undo takes back a trim around ${name}`, JSON.stringify(back));
    }

    /* ---- Keys pressed in a dialog or a field stay there ---- */
    area = "keys in dialogs and fields";
    await openCopy(detailed);
    await lasso();
    for (const name of ["Levels", "Gaussian Blur"]) {
      await menu("Image", `${name}…`);
      // A slider has the focus first, and a button once someone has pressed Tab.
      if (name === "Levels") await page.getByRole("dialog", { name }).getByRole("button", { name: "Cancel" }).focus();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog", { name }).waitFor({ state: "detached" });
      await settle();
    }
    const intact = await shot();
    await page.keyboard.press("Delete");
    await settle();
    const removed = await split(intact, await shot(), await shot());
    expect(Math.abs(removed.selected - drawnArea) < drawnArea * 0.02, "Escape closes a dialog and keeps the selection", `${removed.selected} pixels deleted, selected ${drawnArea}`);
    await undo();
    await page.keyboard.press("Escape");
    await tool("Brush");
    await drag(stroke);
    const painted = await shot();
    await palette();
    const hexField = page.getByLabel("Primary color hex value");
    await hexField.fill("#12");
    await page.keyboard.press("Control+z");
    await settle();
    const typed = await comparePixels(painted, await shot());
    expect(typed.max === 0, "Undo while typing in a field leaves the canvas alone", JSON.stringify(typed));
    await page.getByRole("tab", { name: /^Tool/ }).click();
    await page.getByLabel("Brush size").focus();
    await undo();
    const slid = await comparePixels(intact, await shot());
    expect(slid.max === 0, "Undo with a slider in focus still undoes the canvas", JSON.stringify(slid));

    /* ---- First run ---- */
    area = "first run";
    for (const [name, width, height] of [["Square", 2048, 2048], ["HD 1080p", 1920, 1080], ["Story", 1080, 1920], ["Portrait", 1080, 1350]]) {
      await goto("#/onboarding");
      await page.getByRole("button", { name: "Get started" }).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
      await page.getByRole("button", { name: "Start creating" }).click();
      await page.getByRole("button", { name: "Open Editor" }).click();
      await page.locator(".pf-viewport canvas").waitFor({ state: "visible" });
      await settle();
      const shown = (await page.locator(".pf-status > span").first().innerText()).trim();
      expect(shown === `${width} × ${height}`, `Onboarding opens ${name} at ${width} x ${height}`, `Editor opened ${shown}`, ".pf-status");
      const saved = await exportAs();
      const info = await describe(saved);
      expect(info.width === width && info.height === height, `A new ${name} canvas exports at ${width} x ${height}`, JSON.stringify(info));
    }

    area = "starter tips";
    for (const label of ["Start Painting", "Add Shape", "Hide Starter Tips"]) {
      await goto("#/home");
      await goto("#/editor");
      await settle();
      await page.locator(".pf-starter-card").getByRole("button", { name: new RegExp(`^${label}`) }).click();
      await settle();
      const undoMarks = await page.locator("#pf-panel-tab-history .pf-tab-meta").count();
      const index = await exportAs();
      const marks = await page.evaluate(async (i) => {
        const image = await window.__smoke.decode(window.__smoke.files[i]);
        return image.data.reduce((sum, value) => sum + (value !== 255 ? 1 : 0), 0);
      }, index);
      expect(marks === 0 && undoMarks === 0, `${label} leaves the canvas and the undo history alone`, `${marks} changed values, undo steps shown: ${undoMarks}`, ".pf-starter-card");
    }
  } catch (error) {
    result.failures.push({ viewport: area, check: "script", message: String(error?.stack || error).slice(0, 900) });
    await page.screenshot({ path: `${screenshotRoot}/file-smoke-error.png` }).catch(() => {});
  }

  console.log("PIXELFORGE_VISUAL_RESULT " + JSON.stringify(result));
  return result;
}
