async (page) => {
  const baseUrl = page.url() || "http://127.0.0.1:4173/PixelForge/";
  const screenshotRoot = "artifacts/smoke-visual";

  const viewports = [
    { key: "desktop", width: 1440, height: 900 },
    { key: "tablet", width: 1024, height: 768 },
    { key: "tablet-portrait", width: 820, height: 1180 },
    { key: "tablet-short", width: 820, height: 700 },
    { key: "phone-portrait", width: 390, height: 844 },
    { key: "phone-landscape", width: 844, height: 390 },
  ];
  const designedPages = [
    { key: "home", hash: "#/home", selector: ".pf-route-home", text: "Canvas presets" },
    { key: "templates", hash: "#/templates", selector: ".pf-route-templates", text: "Canvas sizes" },
    { key: "guide", hash: "#/guide", selector: ".pf-route-guide", text: "The friendly guide to PixelForge" },
    { key: "onboarding", hash: "#/onboarding", selector: ".pf-route-onboarding", text: "Welcome to" },
    { key: "brand", hash: "#/brand", selector: ".pf-route-brand", text: "PixelForge brand system" },
  ];

  const result = { baseUrl, checks: [], failures: [] };

  const fail = (viewport, check, message, selector) => {
    result.failures.push({ viewport, check, message, selector });
  };

  const pass = (viewport, check, selector, screenshotPath, recommendedFix = "None") => {
    result.checks.push({ viewport, check, selector, screenshotPath, recommendedFix });
  };

  const expect = (condition, info) => {
    if (condition) {
      pass(info.viewport, info.check, info.selector, info.screenshotPath, info.recommendedFix);
    } else {
      fail(info.viewport, info.check, info.message, info.selector);
    }
  };

  const hasHorizontalOverflow = async () => page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth > doc.clientWidth + 1;
  });
  // The page never scrolls: whatever does not fit scrolls inside a panel.
  // The root box is checked too, because it could clip content without a scrollbar.
  const verticalOverflow = async (selector) => page.evaluate((root) => {
    const doc = document.documentElement;
    const box = document.querySelector(root);
    return { page: doc.scrollHeight - window.innerHeight, root: box.getBoundingClientRect().height - window.innerHeight, clipped: root === ".pf" ? box.scrollHeight - box.clientHeight : 0 };
  }, selector);
  const fitsOneScreen = async (selector) => {
    const extra = await verticalOverflow(selector);
    return { ok: extra.page <= 1 && extra.root <= 1 && extra.clipped <= 1, extra };
  };
  // Scrolls each control into view the way a person would, inside its panel,
  // then checks that it is on screen, on top, and that the page stayed put.
  const unreachableControls = async (selector) => page.evaluate((root) => {
    const box = document.querySelector(root);
    const lost = [];
    for (const control of box.querySelectorAll("button, a[href], select, input:not([type=file])")) {
      const style = getComputedStyle(control);
      if (!control.getClientRects().length || style.visibility === "hidden" || style.pointerEvents === "none") continue;
      control.scrollIntoView({ block: "center", inline: "center" });
      const rect = control.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      const label = control.closest("label");
      const onTop = !!hit && (control.contains(hit) || hit.contains(control) && hit === label || label?.contains(hit));
      const moved = window.scrollY !== 0 || document.body.scrollTop !== 0 || (root === ".pf" && box.scrollTop !== 0);
      if (!onTop || moved) lost.push(`${control.getAttribute("aria-label") || control.textContent.trim().slice(0, 30) || control.tagName}${moved ? " (page moved)" : ""}`);
      window.scrollTo(0, 0);
      document.body.scrollTop = 0;
      if (root === ".pf") box.scrollTop = 0;
    }
    return lost;
  }, selector);
  const urlFor = (suffix = "") => `${baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`}${suffix}`;

  try {
    for (const designedPage of designedPages) {
      const viewportLabel = `designed-page desktop ${designedPage.key}`;
      await page.setViewportSize({ width: 1366, height: 900 });
      await page.goto(urlFor(designedPage.hash), { waitUntil: "networkidle" });
      const screenshotPath = `${screenshotRoot}/page-${designedPage.key}.png`;
      const target = page.locator(designedPage.selector).first();
      await target.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
      const visible = await target.isVisible().catch(() => false);
      const body = await page.locator("body").innerText().catch(() => "");
      const textVisible = body.toLowerCase().includes(designedPage.text.toLowerCase());
      expect(visible && textVisible, {
        viewport: viewportLabel,
        check: "Designed page route renders",
        selector: designedPage.selector,
        screenshotPath,
        message: `Expected ${designedPage.selector} with text ${designedPage.text}`,
        recommendedFix: "Confirm the route table and page component are wired.",
      });
      expect(!(await hasHorizontalOverflow()), {
        viewport: viewportLabel,
        check: "Designed page has no horizontal overflow",
        selector: "html",
        screenshotPath,
        message: "Detected horizontal overflow",
        recommendedFix: "Audit route page responsive constraints.",
      });
      await page.screenshot({ path: screenshotPath, fullPage: true });

      for (const viewport of viewports) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        const small = `designed-page ${viewport.width}x${viewport.height} ${designedPage.key}`;
        const smallShot = `${screenshotRoot}/page-${designedPage.key}-${viewport.width}x${viewport.height}.png`;
        await page.screenshot({ path: smallShot });
        const fit = await fitsOneScreen(designedPage.selector);
        expect(fit.ok, {
          viewport: small,
          check: "Page does not scroll",
          selector: designedPage.selector,
          screenshotPath: smallShot,
          message: `Page is taller than the screen: ${JSON.stringify(fit.extra)}`,
          recommendedFix: "Keep the 100dvh lock on .pf-page and scroll inside a panel.",
        });
        const lost = await unreachableControls(designedPage.selector);
        expect(lost.length === 0, {
          viewport: small,
          check: "Every control can be reached",
          selector: designedPage.selector,
          screenshotPath: smallShot,
          message: `Out of reach: ${lost.join(", ")}`,
          recommendedFix: "Let the panel that holds these controls scroll.",
        });
      }
    }

    // Every onboarding step fits one screen, not just the first.
    for (const viewport of [...viewports, { width: 1200, height: 800 }]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(urlFor("#/home"), { waitUntil: "networkidle" });
      await page.goto(urlFor("#/onboarding"), { waitUntil: "networkidle" });
      for (const [step, button] of ["Get started", "Continue", "Continue", "Start creating", null].entries()) {
        const label = `onboarding ${viewport.width}x${viewport.height} step ${step + 1}`;
        const stepShot = `${screenshotRoot}/onboarding-${viewport.width}x${viewport.height}-${step + 1}.png`;
        await page.screenshot({ path: stepShot });
        const extra = await page.evaluate(() => {
          const root = document.querySelector(".pf-onboarding");
          return { page: document.documentElement.scrollHeight - window.innerHeight, root: root.scrollHeight - root.clientHeight, sideways: root.scrollWidth - root.clientWidth };
        });
        const lost = await unreachableControls(".pf-onboarding");
        expect(extra.page <= 1 && extra.root <= 1 && extra.sideways <= 1 && lost.length === 0, {
          viewport: label,
          check: "Onboarding step fits one screen with every control in reach",
          selector: ".pf-onboarding",
          screenshotPath: stepShot,
          message: `${JSON.stringify(extra)}, out of reach: ${lost.join(", ") || "none"}`,
          recommendedFix: "Let .pf-ob-content scroll, never .pf-onboarding.",
        });
        if (button) await page.getByRole("button", { name: button }).click();
      }
    }

    for (const viewport of viewports) {
      const viewportLabel = `${viewport.key} ${viewport.width}x${viewport.height}`;
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(urlFor("#/editor"), { waitUntil: "networkidle" });

      await page.locator(".pf").first().waitFor({ state: "visible" });
      const screenshotPath = `${screenshotRoot}/${viewport.key}-${viewport.width}x${viewport.height}.png`;

      expect(await page.locator(".pf").first().isVisible(), {
        viewport: viewportLabel,
        check: "Editor shell renders",
        selector: ".pf",
        screenshotPath,
        message: "Main editor shell did not render",
        recommendedFix: "Confirm app root mounts and .pf container is visible at this viewport.",
      });

      const canvas = page.locator(".pf-viewport canvas").first();
      const canvasVisible = await canvas.isVisible();
      let canvasUsable = false;
      if (canvasVisible) {
        const box = await canvas.boundingBox();
        canvasUsable = !!box && box.width > 32 && box.height > 32;
      }
      expect(canvasUsable, {
        viewport: viewportLabel,
        check: "Canvas is visible",
        selector: ".pf-viewport canvas",
        screenshotPath,
        message: "Canvas was hidden or collapsed",
        recommendedFix: "Ensure .pf-viewport min-height and canvas sizing logic hold for this breakpoint.",
      });

      const toolbarButtons = page.locator(".pf-toolbar .pf-tbtn");
      const toolbarCount = await toolbarButtons.count();
      const fileButton = page.getByRole("button", { name: "File", exact: true });
      const mobileMenuButton = page.getByRole("button", { name: "Open menu", exact: true });
      const fileVisible = await fileButton.isVisible().catch(() => false);
      const mobileMenuVisible = await mobileMenuButton.isVisible().catch(() => false);
      if (fileVisible) await fileButton.scrollIntoViewIfNeeded();
      if (!fileVisible && mobileMenuVisible) await mobileMenuButton.scrollIntoViewIfNeeded();
      const toolbarReachable = toolbarCount >= 6 && (fileVisible || mobileMenuVisible || viewport.width <= 920);
      expect(toolbarReachable, {
        viewport: viewportLabel,
        check: "Primary toolbar controls are reachable",
        selector: ".pf-toolbar .pf-tbtn, button:has-text('File'), button[aria-label='Open menu']",
        screenshotPath,
        message: `Expected >=6 tool buttons and visible menu control, got count=${toolbarCount}`,
        recommendedFix: "Adjust toolbar/menu wrapping so core actions remain reachable.",
      });

      const overflow = await hasHorizontalOverflow();
      expect(!overflow, {
        viewport: viewportLabel,
        check: "No horizontal page overflow",
        selector: "html",
        screenshotPath,
        message: "Detected horizontal overflow",
        recommendedFix: "Audit fixed-width containers and overflow-x settings for this breakpoint.",
      });

      const fit = await fitsOneScreen(".pf");
      expect(fit.ok, {
        viewport: viewportLabel,
        check: "Page does not scroll",
        selector: ".pf",
        screenshotPath,
        message: `Editor is taller than the screen: ${JSON.stringify(fit.extra)}`,
        recommendedFix: "Keep the 100dvh lock on .pf and scroll inside the panel.",
      });
      for (const tab of ["Tool", "Layers", "Properties", "History"]) {
        await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
        const lost = await unreachableControls(".pf");
        expect(lost.length === 0, {
          viewport: viewportLabel,
          check: `Every control can be reached with the ${tab} tab open`,
          selector: ".pf",
          screenshotPath,
          message: `Out of reach: ${lost.join(", ")}`,
          recommendedFix: "Let the panel that holds these controls scroll.",
        });
      }
      await page.getByRole("tab", { name: /^Tool/ }).click();

      if (viewport.width <= 920) {
        const tabs = page.locator(".pf-panel-tabs");
        const tabsVisible = await tabs.isVisible();
        let tabsUsable = false;
        if (tabsVisible) {
          await page.getByRole("tab", { name: /Layers/ }).click();
          const layersVisible = await page.locator(".pf-layers-list").isVisible();
          await page.getByRole("tab", { name: /Properties/ }).click();
          const propertiesActive = await page.getByRole("tab", { name: /Properties/ }).getAttribute("aria-selected");
          tabsUsable = layersVisible && propertiesActive === "true";
        }
        expect(tabsVisible && tabsUsable, {
          viewport: viewportLabel,
          check: "Mobile/compact panels remain usable",
          selector: ".pf-panel-tabs, .pf-layers-list",
          screenshotPath,
          message: "Compact panel tabs were hidden or panel content did not switch correctly",
          recommendedFix: "Verify right-panel tab visibility and section toggling rules at <=920px.",
        });
      } else {
        const rightPanelVisible = await page.locator(".pf-rpanel").isVisible();
        expect(rightPanelVisible, {
          viewport: viewportLabel,
          check: "Desktop right panel remains usable",
          selector: ".pf-rpanel",
          screenshotPath,
          message: "Right panel not visible on non-mobile viewport",
          recommendedFix: "Check .pf-body flex layout and .pf-rpanel width constraints.",
        });
      }

      await page.screenshot({ path: screenshotPath, fullPage: true });
    }
    // Messages and the draft recovery box: 4.5 to 1 against what is really behind the text.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(urlFor("#/editor"), { waitUntil: "networkidle" });
    const contrast = await page.evaluate(() => {
      const parse = (value) => {
        const parts = value.match(/[\d.]+/g).map(Number);
        return { rgb: parts.slice(0, 3), a: parts[3] ?? 1 };
      };
      const over = (top, under) => top.rgb.map((c, i) => c * top.a + under[i] * (1 - top.a));
      const luminance = (rgb) => {
        const [r, g, b] = rgb.map(c => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
      const editor = document.querySelector(".pf");
      const wasDark = editor.classList.contains("pf-dark");
      const rows = [];
      for (const dark of [false, true]) {
        editor.classList.toggle("pf-dark", dark);
        const holder = document.createElement("div");
        holder.innerHTML = `
          <div class="pf-toast success" style="animation:none">Exported PNG</div>
          <div class="pf-toast info" style="animation:none">Canvas ready</div>
          <div class="pf-toast error" style="animation:none">Export failed</div>
          <div class="pf-draft-banner"><strong>Autosaved draft available</strong><p>A browser draft is available.</p>
            <div class="pf-draft-actions"><button class="pf-mbtn">Discard</button><button class="pf-mbtn pf-feedback-error" style="animation:none">Recover Draft</button></div></div>
          <span class="pf-layer-type">PX</span>`;
        editor.append(holder);
        for (const node of holder.querySelectorAll(".pf-toast, .pf-draft-banner strong, .pf-draft-banner p, .pf-draft-banner button, .pf-layer-type")) {
          // A message can float over a white picture or over the dark editor.
          for (const behind of [[255, 255, 255], [11, 12, 14]]) {
            const chain = [];
            for (let at = node; at && at !== editor; at = at.parentElement) chain.unshift(parse(getComputedStyle(at).backgroundColor));
            const back = chain.reduce((under, layer) => over(layer, under), behind);
            const text = over(parse(getComputedStyle(node).color), back);
            rows.push({ what: `${node.className || node.tagName} ${node.textContent}`, dark, behind: behind[0], ratio: +ratio(text, back).toFixed(2) });
          }
        }
        holder.remove();
      }
      editor.classList.toggle("pf-dark", wasDark);
      return rows;
    });
    const faint = contrast.filter(row => row.ratio < 4.5);
    result.lowestContrast = Math.min(...contrast.map(row => row.ratio));
    expect(contrast.length === 32 && faint.length === 0, {
      viewport: "desktop 1440x900",
      check: "Messages, the draft box and layer badges pass 4.5 to 1 contrast in light and dark",
      selector: ".pf-toast, .pf-draft-banner",
      screenshotPath: `${screenshotRoot}/desktop-1440x900.png`,
      message: `${contrast.length} measured, too faint: ${JSON.stringify(faint)}`,
      recommendedFix: "Look for an older rule that still sets a pale background on these boxes.",
    });

    // SVG export, end to end: draw a shape, read the dialog's note, download the file.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(urlFor("#/editor"), { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Rectangle", exact: true }).click();
    // Start on the starter card's own text: only its buttons may stop a stroke.
    const cardText = await page.locator(".pf-starter-title").boundingBox();
    const [fromX, fromY] = [cardText.x + 20, cardText.y + cardText.height / 2];
    await page.mouse.move(fromX, fromY);
    await page.mouse.down();
    await page.mouse.move(fromX + 160, fromY + 100, { steps: 4 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Export", exact: true }).first().click();
    const exportDialog = page.getByRole("dialog", { name: "Export" });
    await exportDialog.getByLabel("Format").selectOption("svg");
    const svgScreenshot = `${screenshotRoot}/export-svg.png`;
    await page.screenshot({ path: svgScreenshot });
    const svgNote = await exportDialog.getByRole("status").innerText();
    expect(/1 shape exports/.test(svgNote) && /Left out: Background \(pixels\)/.test(svgNote), {
      viewport: "desktop 1440x900",
      check: "SVG export names what it keeps and leaves out",
      selector: ".pf-export-note",
      screenshotPath: svgScreenshot,
      message: `Unexpected SVG export note: ${svgNote}`,
      recommendedFix: "Check buildSvgExport and SvgExportNote.",
    });
    const [svgDownload] = await Promise.all([
      page.waitForEvent("download"),
      exportDialog.getByRole("button", { name: "Export", exact: true }).click(),
    ]);
    await svgDownload.saveAs(`${screenshotRoot}/pixelforge-export.svg`);
    expect(svgDownload.suggestedFilename() === "pixelforge-export.svg", {
      viewport: "desktop 1440x900",
      check: "SVG export downloads an .svg file",
      selector: ".pf-export-note",
      screenshotPath: svgScreenshot,
      message: `Unexpected download name: ${svgDownload.suggestedFilename()}`,
      recommendedFix: "Check the SVG branch of handleExport.",
    });
  } catch (error) {
    result.failures.push({ viewport: "runtime", check: "script", message: error.message });
  }

  console.log("PIXELFORGE_VISUAL_RESULT " + JSON.stringify(result));
  return result;
}
