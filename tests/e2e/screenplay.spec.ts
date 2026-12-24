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
    await expect(page).toHaveTitle(/DRISHO/);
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
    await page.getByRole("link", { name: "Open Print Preview" }).click();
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
});
