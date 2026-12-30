import { expect, test } from "@playwright/test";

test.describe("DRISHO E2E Flows", () => {
  test("creates a script, writes a Bengali screenplay scene with Banglish, and persists across reload", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/");
    await page.getByTestId("new-script-btn").click();
    await page.waitForURL(/\/script\/.+/);

    const editor = page.getByTestId("screenplay-editor-input");
    const strip = isMobile
      ? page.getByTestId("mobile-toolbar").getByTestId("suggestion-strip")
      : page.getByTestId("suggestion-strip").first();

    await editor.click();

    // Scene heading defaults to EN
    await page.keyboard.type("INT. ghor - rat");
    await page.keyboard.press("Enter");

    // Enter from Scene creates Action, defaulting to বাং
    await page.keyboard.type("ami ");
    await expect(editor).toContainText("আমি");

    // Immediate Backspace restores Roman text
    await page.keyboard.press("Backspace");
    await expect(editor).toContainText("ami");
    await expect(strip).toContainText("আমি");

    // Re-commit with space and finish Action line
    await page.keyboard.type(" bhalo ");
    await expect(editor).toContainText("আমি ভালো");

    // Pick alternative candidate 'ভাল' from suggestion strip -> updates text & saves to dictionary
    await strip.getByRole("button", { name: "ভাল", exact: true }).click();
    await expect(editor).toContainText("আমি ভাল");

    // Enter on Action creates Action; press Tab to cycle to Character
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.type("raju ");
    await expect(editor).toContainText("রাজু");

    // Enter on Character creates Dialogue
    await page.keyboard.press("Enter");
    await page.keyboard.type("jabo.");
    await page.keyboard.press("Enter");

    // Enter on Dialogue creates Character; Enter on empty Character converts it to Action
    await expect(editor.locator('[data-element-type="character"]')).toHaveCount(2);
    await page.keyboard.press("Enter");
    await expect(editor.locator('[data-element-type="character"]')).toHaveCount(1);

    await expect(editor).toContainText("যাবো।");

    // Wait > 600ms for IndexedDB debounced save
    await page.waitForTimeout(800);

    // Reload and verify content survives
    await page.reload();
    await expect(page.getByTestId("screenplay-editor-input")).toContainText("INT. ghor - rat");
    await expect(page.getByTestId("screenplay-editor-input")).toContainText("আমি ভাল");
    await expect(page.getByTestId("screenplay-editor-input")).toContainText("রাজু");
    await expect(page.getByTestId("screenplay-editor-input")).toContainText("যাবো।");

    // Verify picking candidate 'ভাল' saved to Personal Dictionary
    await page.goto("/dictionary");
    await expect(page.getByText("bhalo")).toBeVisible();
    await expect(page.getByText("ভাল")).toBeVisible();
  });

  test("supports ( parenthetical shortcut, scene navigator, find & replace, and offline saving", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await page.getByTestId("new-script-btn").click();
    await page.waitForURL(/\/script\/.+/);

    const editor = page.getByTestId("screenplay-editor-input");
    await editor.click();

    await page.keyboard.type("INT. STATION - RAT");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab"); // Action -> Character
    await page.keyboard.type("RAJU");
    await page.keyboard.press("Enter"); // Character -> Dialogue

    // "(" at start of Dialogue converts block to Parenthetical
    await page.keyboard.type("(aste)");
    await expect(editor.locator('[data-element-type="parenthetical"]')).toHaveCount(1);
    await page.keyboard.press("Enter"); // Parenthetical -> Dialogue
    await page.keyboard.type("cholo ");

    // Scene navigator (Ctrl+K)
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByTestId("scene-navigator")).toBeVisible();
    await page.getByTestId("scene-navigator").getByText("INT. STATION - RAT").click();

    // Find & replace (Ctrl+F)
    await page.keyboard.press("ControlOrMeta+f");
    await expect(page.getByTestId("find-replace-bar")).toBeVisible();

    // Simulate offline / airplane mode: edits still save to IndexedDB cleanly
    await context.setOffline(true);
    await editor.click();
    await page.keyboard.type("ekhon ");
    await expect(editor).toContainText("এখন");
    await page.waitForTimeout(700);
    await expect(page.getByTestId("sync-status")).toHaveText(/Offline|Saved on device/);
    await context.setOffline(false);
  });

  test("dictionary, three dark themes, brand assets, exports, and PWA manifest work", async ({
    page,
  }) => {
    // Check PWA manifest, service worker, brand SVGs, and icons are served
    const manifestRes = await page.request.get("/manifest.webmanifest");
    expect(manifestRes.ok()).toBe(true);
    const manifest = await manifestRes.json();
    expect(manifest.name).toContain("DRISHO");
    expect(manifest.short_name).toBe("DRISHO");
    expect(manifest.icons.some((i: { sizes: string }) => i.sizes === "192x192")).toBe(true);
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);

    for (const assetPath of [
      "/sw.js",
      "/brand/drisho-wordmark.svg",
      "/brand/drisho-mark.svg",
      "/icons/favicon-16x16.png",
      "/icons/favicon-32x32.png",
      "/icons/favicon-48x48.png",
      "/icons/icon-192x192.png",
      "/icons/icon-512x512.png",
      "/icons/icon-maskable-512x512.png",
      "/opengraph-image",
    ]) {
      const res = await page.request.get(assetPath);
      expect(res.ok(), `Expected ${assetPath} to return 200 OK`).toBe(true);
    }

    // Dictionary add
    await page.goto("/dictionary");
    await page.getByPlaceholder("Banglish (e.g. bhalo)").fill("bondhu");
    await page.getByPlaceholder("Bengali (e.g. ভালো)").fill("বন্ধু");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText("bondhu")).toBeVisible();
    await expect(page.getByText("বন্ধু")).toBeVisible();

    // Settings: switch across all 3 dark themes + reduced motion
    await page.goto("/settings");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dracula");
    await page.getByTestId("theme-option-cyberpunk").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "cyberpunk");
    await page.getByTestId("theme-option-matte").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "matte");
    await page.getByTestId("theme-option-dracula").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dracula");
    await expect(page.locator("html")).toHaveClass(/dark/);

    await page.getByTestId("reduced-motion-toggle").check();
    await expect(page.locator("html")).toHaveAttribute("data-reduced-motion", "true");

    // Login screen carries DRISHO identity & accessible landmark
    await page.goto("/login");
    await expect(page.getByRole("img", { name: "DRISHO" })).toBeVisible();
    await expect(page.locator("#main-content")).toBeVisible();

    // Quick guide dialog & Try Sample Script onboarding on home
    await page.goto("/");
    await expect(page.locator("#main-content")).toBeVisible();
    await page.getByTestId("quick-guide-btn").click();
    await expect(page.getByTestId("quick-guide-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("quick-guide-dialog")).toHaveCount(0);

    await page.getByTestId("try-sample-btn").click();
    await page.waitForURL(/\/script\/.+/);
    await expect(page.getByTestId("screenplay-editor-input")).toContainText("INT. চা-দোকান - সন্ধ্যা");
    await expect(page.getByTestId("screenplay-editor-input")).toContainText("রাজু");

    // Create script and check export downloads + print preview
    await page.goto("/");
    await expect(page).toHaveTitle(/DRISHO/i);
    await page.getByTestId("new-script-btn").click();
    await page.waitForURL(/\/script\/.+/);
    const editor = page.getByTestId("screenplay-editor-input");
    await editor.click();
    await page.keyboard.type("INT. GHOR - NIGHT");
    await page.keyboard.press("Enter");
    await page.keyboard.type("brishti ");
    await page.waitForTimeout(700);

    // Export Markdown download
    await page.getByTestId("export-menu-button").click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export Markdown (.md)" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.md$/);

    // Print preview route shows DRISHO header
    await page.getByTestId("export-menu-button").click();
    await page.getByRole("button", { name: "Open Print Preview" }).click();
    await page.waitForURL(/\/script\/.+\/print/);
    await expect(page.getByTestId("print-brand-header")).toContainText("DRISHO");
    await expect(page.getByText("INT. GHOR - NIGHT")).toBeVisible();
    await expect(page.getByText("বৃষ্টি")).toBeVisible();
  });

  test("mobile toolbar renders with >=44px tap targets", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Mobile-only layout check");
    await page.goto("/");
    await page.getByTestId("new-script-btn").click();
    await page.waitForURL(/\/script\/.+/);

    const toolbar = page.getByTestId("mobile-toolbar");
    await expect(toolbar).toBeVisible();

    const firstButton = toolbar.getByRole("button").first();
    const box = await firstButton.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
  });

  test("supports focus mode, typewriter scroll, roman view, smart punctuation, corkboard, stats, version compare and single-scene restore", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Desktop workspace modals & shortcuts check");
    await page.goto("/");
    await page.getByTestId("new-script-btn").click();
    await page.waitForURL(/\/script\/.+/);

    const editor = page.getByTestId("screenplay-editor-input");
    await editor.click();

    // Scene 1
    await page.keyboard.type("INT. GHOR - NIGHT");
    await page.keyboard.press("Enter");
    await page.keyboard.type('"ami--jabo...');
    await expect(editor).toContainText("“আমি—যাবো…");

    // Roman view toggle adds .sp-show-roman-view
    await page.getByTestId("roman-view-toggle").click();
    await expect(page.getByTestId("editor-page-canvas")).toHaveClass(/sp-show-roman-view/);
    await page.getByTestId("roman-view-toggle").click();

    // Typewriter scroll toggle
    await page.getByTestId("typewriter-toggle").click();
    await expect(page.getByTestId("typewriter-toggle")).toHaveAttribute("aria-pressed", "true");

    // Focus mode toggle hides chrome & adds .sp-focus-mode, Escape exits
    await page.getByTestId("focus-mode-button").click();
    await expect(page.getByTestId("editor-page-canvas")).toHaveClass(/sp-focus-mode/);
    await expect(page.getByTestId("exit-focus-btn")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("editor-page-canvas")).not.toHaveClass(/sp-focus-mode/);
    await expect(editor).toBeFocused();

    // Add Scene 2 + Character + Dialogue
    await page.keyboard.press("Enter");
    await page.keyboard.type("EXT. RASTA - DAY");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab"); // Action -> Character
    await page.keyboard.type("RAJU");
    await page.keyboard.press("Enter");
    await page.keyboard.type("cholo.");

    // Save snapshot 1 via Versions dialog
    await page.getByTestId("versions-button").click();
    await expect(page.getByTestId("versions-dialog")).toBeVisible();
    await page.getByRole("button", { name: "Save Snapshot Now" }).click();
    await expect(page.getByRole("button", { name: "Restore All" }).first()).toBeVisible();
    await page.keyboard.press("Escape");

    // Edit Scene 1 action text, then compare & restore Scene 1 from snapshot
    await editor.locator('[data-element-type="action"]').first().click();
    await page.keyboard.type(" ekhon");
    await page.waitForTimeout(350);

    await page.getByTestId("versions-button").click();
    await page.getByTestId("versions-compare-tab").click();
    await expect(page.getByTestId("diff-row-modified")).toHaveCount(1);

    await page.getByTestId("versions-scene-tab").click();
    await page.getByTestId("restore-single-scene-btn").first().click();
    await expect(editor).not.toContainText("এখন");

    // Corkboard: reorder Scene 2 before Scene 1 & edit scene note
    await page.getByTestId("corkboard-button").click();
    await expect(page.getByTestId("corkboard-panel")).toBeVisible();
    await expect(page.getByTestId("corkboard-card")).toHaveCount(2);

    await page.getByTestId("corkboard-card").nth(1).getByTestId("corkboard-move-up").click();
    await expect(page.getByTestId("corkboard-card").first()).toContainText("EXT. RASTA - DAY");

    // Edit status & private scene note in Corkboard
    await page.getByTestId("corkboard-card").first().getByRole("button", { name: "Edit details" }).click();
    await page.getByTestId("corkboard-card").first().locator("select").selectOption("done");
    await page.getByTestId("corkboard-card").first().locator("textarea").fill("SECRET_SCENE_NOTE");
    await page.getByTestId("corkboard-card").first().getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("corkboard-card").first()).toContainText("Done");

    await page.keyboard.press("Escape");
    await expect(editor.locator('[data-element-type="scene"]').first()).toContainText("EXT. RASTA - DAY");

    // Statistics modal
    await page.getByTestId("stats-button").click();
    await expect(page.getByTestId("stats-modal")).toBeVisible();
    await expect(page.getByTestId("stats-modal")).toContainText("রাজু");
    await expect(page.getByTestId("stats-modal")).toContainText("GHOR");
    await expect(page.getByTestId("stats-modal")).toContainText("RASTA");
    await page.keyboard.press("Escape");

    // Verify per-scene note never exports into Print Preview
    await page.getByTestId("export-menu-button").click();
    await page.getByRole("button", { name: "Open Print Preview" }).click();
    await page.waitForURL(/\/script\/.+\/print/);
    await expect(page.getByText("EXT. RASTA - DAY")).toBeVisible();
    await expect(page.getByText("SECRET_SCENE_NOTE")).toHaveCount(0);
  });

  test("v3 guided setup wizard, storage badge, settings sections, and ZIP backup work", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Desktop v3 onboarding & ZIP check");
    await page.goto("/");

    // Storage status badge visible in header
    await expect(page.getByTestId("storage-status-badge")).toContainText("Saving to:");

    // First-run wizard visible on empty library
    const wizard = page.getByTestId("onboarding-wizard");
    await expect(wizard).toBeVisible();
    await page.getByTestId("wizard-lang-bn").click();
    await page.getByTestId("wizard-next-btn").click();
    await expect(wizard).toContainText("Where should your scripts live?");
    await page.getByTestId("wizard-next-btn").click();
    await expect(wizard).toContainText("Choose your writing theme");
    await page.getByTestId("wizard-theme-matte").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "matte");
    await page.getByTestId("wizard-next-btn").click();
    await page.getByTestId("wizard-next-btn").click();
    await page.getByTestId("wizard-open-sample-btn").click();
    await page.waitForURL(/\/script\/.+/);

    // Settings has Storage, Integrations, AI sections & ZIP download
    await page.goto("/settings");
    await expect(page.getByTestId("settings-storage-section")).toBeVisible();
    await expect(page.getByTestId("settings-integrations-section")).toBeVisible();
    await expect(page.getByTestId("settings-ai-section")).toBeVisible();

    const zipDownloadPromise = page.waitForEvent("download");
    await page.getByTestId("download-all-zip").click();
    const zipDownload = await zipDownloadPromise;
    expect(zipDownload.suggestedFilename()).toMatch(/\.zip$/);

    // Enable BYOK AI & inspect What-will-be-sent preview in editor
    await page.getByTestId("ai-enabled-toggle").check();
    await page.getByTestId("ai-api-key-input").fill("dummy-local-test-key");
    await page.getByTestId("ai-save-key-btn").click();

    await page.getByTestId("privacy-note-link").click();
    await page.waitForURL(/\/privacy/);
    await expect(page.getByText("Offline-First by Default")).toBeVisible();

    await page.goto("/");
    await page.getByTestId("script-card").first().locator("a").click();
    await page.waitForURL(/\/script\/.+/);
    await page.getByTestId("ai-assistant-btn").click();
    await expect(page.getByTestId("ai-assistant-dialog")).toBeVisible();
    await expect(page.getByTestId("ai-what-will-be-sent")).toContainText("What will be sent");
  });
});
