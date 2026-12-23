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
