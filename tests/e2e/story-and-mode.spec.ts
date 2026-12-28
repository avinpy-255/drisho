import { expect, test } from "@playwright/test";

test.describe("Story Mode & Mode Switch", () => {
  test("mode switch works across desktop, tablet, and phone viewports with keyboard navigation", async ({
    page,
  }) => {
    // Desktop
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/script");
    const modeSwitch = page.getByTestId("mode-switch");
    await expect(modeSwitch).toBeVisible();
    await expect(page.getByTestId("mode-switch-script")).toHaveAttribute("aria-checked", "true");

    // Keyboard arrow right selects Story mode
    await page.getByTestId("mode-switch-script").focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForURL(/\/story$/);
    await expect(page.getByTestId("mode-switch-story")).toHaveAttribute("aria-checked", "true");

    // Tablet
    await page.setViewportSize({ width: 800, height: 900 });
    await expect(page.getByTestId("mode-switch")).toBeVisible();

    // Phone: touch target >= 44x44px
    await page.setViewportSize({ width: 390, height: 844 });
    const box = await page.getByTestId("mode-switch-script").boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });

  test("creates a story, converts Banglish prose, updates word count, and persists across reload", async ({
    page,
  }) => {
    await page.goto("/story");
    await page.getByTestId("new-story-btn").click();
    await page.waitForURL(/\/story\/.+/);

    const editor = page.getByTestId("story-editor-input");
    await editor.click();
    await page.keyboard.type("ami bhalo ");
    await expect(editor).toContainText("আমি ভালো");

    // Wait for debounced save
    await page.waitForTimeout(700);
    await expect(page.getByTestId("story-word-count")).toContainText("2 w");

    // Reload and confirm content survived
    await page.reload();
    await expect(page.getByTestId("story-editor-input")).toContainText("আমি ভালো");

    // Switch to Script mode and verify title updates
    await page.getByTestId("mode-switch-script").click();
    await page.waitForURL(/\/script/);
    await expect(page).toHaveTitle(/Drisho · Script/i);
  });
});

