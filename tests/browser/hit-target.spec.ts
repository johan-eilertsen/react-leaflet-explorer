import { expect, test, type Locator, type Page } from "@playwright/test";
import { checkInterface } from "../../src/components/ui/check-interface.mjs";
import { buttonLabelProblems } from "../../scripts/check-button-labels.mjs";

const tile = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4LsAAAAASUVORK5CYII=", "base64");

async function expectButtonLabels(buttons: Locator) {
  await expect(buttons.first()).toBeVisible();
  expect(await buttonLabelProblems(buttons)).toEqual([]);
}

async function pointBesideLine(page: Page, offset: number) {
  return page.locator("path.leaflet-interactive:not(.map-explorer__line-hit-area)").first().evaluate((element, distance) => {
    const path = element as SVGPathElement;
    const length = path.getTotalLength();
    const point = path.getPointAtLength(length / 2);
    const before = path.getPointAtLength(length / 2 - 1);
    const after = path.getPointAtLength(length / 2 + 1);
    const matrix = path.getScreenCTM()!;
    const start = new DOMPoint(before.x, before.y).matrixTransform(matrix);
    const end = new DOMPoint(after.x, after.y).matrixTransform(matrix);
    const middle = new DOMPoint(point.x, point.y).matrixTransform(matrix);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const size = Math.hypot(dx, dy);
    return { x: middle.x - dy / size * distance, y: middle.y + dx / size * distance };
  }, offset);
}

test("the interface check rejects an undersized mobile field", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/");
  await expect(page.getByRole("combobox")).toBeVisible();
  await page.addStyleTag({ content: ".map-explorer input { font-size: 12px !important }" });
  await expect(checkInterface(page, { filters: 0, tables: 0 })).rejects.toThrow(/mobile-input-size/);
});

test("the packed component selects beside a thin line, rejects misses and cleans up on remount", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/?browse");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reset filters" })).toHaveCount(0);
  const status = page.getByRole("status");
  await expect(page.getByRole("application", { name: "Test map" })).toBeVisible();
  await expect(page.locator("path.leaflet-interactive")).toHaveCount(2);
  await expect(status).toHaveText("Nothing selected; callbacks: 0");

  const hitArea = page.locator("path.map-explorer__line-hit-area");
  await expect(hitArea).toHaveCSS("stroke-opacity", "0");
  await expect(hitArea).toHaveCSS("fill", "none");

  const miss = await pointBesideLine(page, 12);
  await page.mouse.click(miss.x, miss.y);
  await expect(status).toHaveText("Nothing selected; callbacks: 0");

  const hit = await pointBesideLine(page, 6);
  await page.mouse.click(hit.x, hit.y);
  await expect(status).toHaveText("route; callbacks: 1");
  const clear = page.getByRole("button", { name: "Clear selection", exact: true });
  const toggle = page.getByRole("button", { name: "Toggle map", exact: true });
  await expect(clear).toHaveText("Clear selection");
  await expect(toggle).toHaveText("Toggle map");
  await expectButtonLabels(clear.or(toggle));
  await clear.click();
  await expect(status).toHaveText("Nothing selected; callbacks: 1");
  await page.mouse.click(miss.x, miss.y);
  await expect(status).toHaveText("Nothing selected; callbacks: 1");

  await toggle.click();
  await expect(page.getByRole("application", { name: "Test map" })).toHaveCount(0);
  await toggle.click();
  await expect(page.locator("path.leaflet-interactive")).toHaveCount(2);
  const remountedHit = await pointBesideLine(page, 6);
  await page.mouse.click(remountedHit.x, remountedHit.y);
  await expect(status).toHaveText("route; callbacks: 2");
  expect(errors).toEqual([]);
});

for (const [layout, viewport] of Object.entries({ desktop: { width: 1000, height: 700 }, narrow: { width: 390, height: 844 } })) {
  test(`the packed explorer searches, filters, selects and resets on ${layout}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (entry) => { if (entry.type() === "error") errors.push(entry.text()); });
    await page.setViewportSize(viewport);
    await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
    await page.goto("/");
    const search = page.getByRole("combobox", { name: "Search map features" });
    const selection = page.getByRole("status").filter({ hasText: "callbacks:" });
    await expect(page.getByText("3 results", { exact: true })).toBeVisible();
    const root = page.getByRole("region", { name: "Test map" });
    await expect(root.locator(".map-explorer__frame")).toHaveCSS("min-height", layout === "desktop" ? "640px" : "464px");
    const mapButtons = root.getByRole("button", { name: /^(?:Zoom in|Zoom out|Open map in fullscreen)$/ });
    await expect(mapButtons).toHaveCount(3);
    await expectButtonLabels(mapButtons);
    await checkInterface(page, { filters: 0, tables: 0, roles: { background: "#eeeee8", ring: "#2346a2" } });
    const field = root.locator(".map-explorer__search");
    await expect(field).toHaveCSS("background-color", "rgb(238, 238, 232)");
    await expect(field).toHaveCSS("min-height", "44px");
    await expect(root.locator(".map-explorer__fullscreen")).toHaveCSS("background-color", "rgb(234, 246, 239)");
    await search.click();
    await expect(search).toBeFocused();
    await expect(field).toHaveCSS("outline-color", "rgb(35, 70, 162)");
    await search.fill("absent");
    await expect(page.getByText("No features match your search.", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("option")).toHaveCount(0);
    await search.fill("SURVEY");
    await expect(page.getByRole("option")).toHaveCount(2);
    await expect(page.getByText("No features match your search.", { exact: true })).toBeHidden();
    const filters = page.locator(".map-explorer__filters").getByRole("button");
    await expect(filters).toHaveText(["All types", "route", "Areas", "Points"]);
    await expect(filters.first()).toHaveCSS("min-height", "32px");
    await expectButtonLabels(filters);
    await page.getByRole("button", { name: "Areas", exact: true }).click();
    await expect(page.getByRole("button", { name: "Areas", pressed: true })).toBeVisible();
    await expect(page.getByRole("option")).toHaveCount(1);
    await expect(search).toBeFocused();
    await search.press("ArrowDown");
    await expect(search).toHaveAttribute("aria-activedescendant", /.+/);
    await expect(page.getByRole("option", { name: "Test area Areas" })).toBeVisible();
    await expect(page.getByText("No features match your search.", { exact: true })).toBeHidden();
    await search.press("Enter");
    await expect(selection).toHaveText("area; callbacks: 1");
    await expect(page.getByRole("heading", { name: "Test area" })).toBeVisible();
    await expect(page.getByText("<b>Plain text</b>", { exact: true })).toBeVisible();
    const reset = page.getByRole("button", { name: "Reset filters", exact: true });
    const close = page.getByRole("complementary", { name: "Selected feature" }).getByRole("button");
    await expect(close).toHaveAccessibleName("Close selected feature");
    await expect(reset).toHaveCSS("width", "36px");
    await expect(close).toHaveCSS("width", "32px");
    await expectButtonLabels(reset.or(close));
    await page.getByRole("button", { name: "Reset filters" }).click();
    await expect(selection).toHaveText("Nothing selected; callbacks: 2");
    await expect(page.getByRole("heading", { name: "Test area" })).toHaveCount(0);
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    await expect(page.getByText("3 results", { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("keyboard reset returns focus to search without changing host focus on updates", async ({ page }) => {
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search map features" });
  const reset = page.getByRole("button", { name: "Reset filters" });
  const selection = page.getByRole("status").filter({ hasText: "callbacks:" });

  await search.focus();
  await page.keyboard.type("Test area");
  await expect(page.getByRole("option", { name: "Test area Areas" })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(selection).toHaveText("area; callbacks: 1");

  await page.keyboard.press("Tab");
  await expect(reset).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(selection).toHaveText("Nothing selected; callbacks: 2");
  await expect(reset).toHaveCount(0);
  await expect(search).toBeFocused({ timeout: 1500 });

  await page.keyboard.type("Test point");
  await expect(search).toHaveValue("Test point");
  await expect(page.getByRole("option", { name: "Test point Points" })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(selection).toHaveText("point; callbacks: 3");

  const clear = page.getByRole("button", { name: "Clear selection" });
  await clear.click();
  await expect(reset).toHaveCount(0);
  await expect(clear).toBeFocused();
  await expect(selection).toHaveText("Nothing selected; callbacks: 3");
});

test("a smaller configured hit area does not select at the wider hit distance", async ({ page }) => {
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/?browse&narrow-hit");
  await expect(page.locator("path.leaflet-interactive")).toHaveCount(2);
  const status = page.getByRole("status");
  const miss = await pointBesideLine(page, 6);
  await page.mouse.click(miss.x, miss.y);
  await expect(status).toHaveText("Nothing selected; callbacks: 0");
  const hit = await pointBesideLine(page, 0);
  await page.mouse.click(hit.x, hit.y);
  await expect(status).toHaveText("route; callbacks: 1");
});

test("browse mode can zoom, pan and leave fullscreen without selecting", async ({ page }) => {
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/?browse");
  const line = page.locator("path.leaflet-interactive:not(.map-explorer__line-hit-area)");
  await expect(line).toBeAttached();
  const width = () => line.evaluate((path) => path.getBoundingClientRect().width);
  const initialWidth = await width();
  await page.getByRole("button", { name: "Zoom in" }).press("Enter");
  await expect.poll(width).toBeGreaterThan(initialWidth);
  const midpoint = await pointBesideLine(page, 0);
  const map = page.getByRole("application", { name: "Test map" });
  const dragStart = await map.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x + 100, y: Math.max(rect.y, 0) + 100 };
  });
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down();
  await page.mouse.move(dragStart.x + 70, dragStart.y, { steps: 6 });
  await expect.poll(async () => (await pointBesideLine(page, 0)).x).toBeGreaterThan(midpoint.x + 30);
  await page.mouse.up();
  await page.getByRole("button", { name: "Open map in fullscreen" }).click();
  await expect(page.getByRole("button", { name: "Exit fullscreen" })).toBeVisible();
  await page.getByRole("button", { name: "Exit fullscreen" }).click();
  await expect(page.getByRole("button", { name: "Open map in fullscreen" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Nothing selected; callbacks: 0");
});

test("pointer zoom animates while keyboard zoom stays immediate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/?browse");
  const pane = page.getByRole("application", { name: "Test map" }).locator(".leaflet-map-pane");
  const line = page.locator("path.leaflet-interactive:not(.map-explorer__line-hit-area)");
  await expect(line).toBeAttached();
  const width = () => line.evaluate((path) => path.getBoundingClientRect().width);
  await pane.evaluate((element) => {
    new MutationObserver((changes) => {
      if (element.classList.contains("leaflet-zoom-anim") || changes.some((change) => change.oldValue?.includes("leaflet-zoom-anim"))) {
        element.setAttribute("data-observed-zoom", "true");
      }
    }).observe(element, { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
  });
  const initialWidth = await width();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(pane).toHaveAttribute("data-observed-zoom", "true");
  await expect(pane).not.toHaveClass(/leaflet-zoom-anim/);
  await expect.poll(width).toBeGreaterThan(initialWidth);
  await pane.evaluate((element) => { element.removeAttribute("data-observed-zoom"); });
  await page.getByRole("button", { name: "Zoom out" }).press("Enter");
  await expect.poll(width).toBeCloseTo(initialWidth, 0);
  await expect(pane).not.toHaveAttribute("data-observed-zoom", "true");
});

test("empty data and an unknown controlled ID do not open a selection", async ({ page }) => {
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/?empty");
  await expect(page.getByText("0 results", { exact: true })).toBeVisible();
  await expect(page.getByText("No features match your search.", { exact: true })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Selected feature" })).toHaveCount(0);
  await page.goto("/?unknown-selection");
  await expect(page.getByText("3 results", { exact: true })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Selected feature" })).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("missing; callbacks: 0");
});

test("panning across the map edge updates visible IDs and restores them on return", async ({ page }) => {
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/?viewport");
  const ids = page.getByRole("status", { name: "Visible IDs" });
  await expect(ids).toHaveText("area, point, route");
  await expect(page.getByText("3 results", { exact: true })).toBeVisible();
  const map = page.getByRole("application", { name: "Test map" });
  await map.hover();
  await page.mouse.wheel(900, 0);
  await expect(ids).toHaveText("");
  await expect(page.getByText("0 results", { exact: true })).toBeVisible();
  await page.mouse.wheel(-900, 0);
  await expect(ids).toHaveText("area, point, route");
  await expect(page.getByText("3 results", { exact: true })).toBeVisible();
});

test.describe("touch browse", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("touch selects an unnamed line, zooms and toggles fullscreen under reduced motion", async ({ page }) => {
    await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
    await page.goto("/?browse");
    await expect(page.getByRole("combobox")).toHaveCount(0);
    const surface = page.getByRole("region", { name: "Test map" });
    await expect.poll(() => surface.evaluate((element) => getComputedStyle(element).getPropertyValue("--map-explorer-duration-map-zoom").trim())).toBe("0ms");
    const hit = await pointBesideLine(page, 6);
    await page.touchscreen.tap(hit.x, hit.y);
    await expect(page.getByRole("status")).toHaveText("route; callbacks: 1");
    const line = page.locator("path.leaflet-interactive:not(.map-explorer__line-hit-area)");
    const width = () => line.evaluate((path) => path.getBoundingClientRect().width);
    const initialWidth = await width();
    await page.getByRole("button", { name: "Zoom in" }).tap();
    await expect.poll(width).toBeGreaterThan(initialWidth);
    await page.getByRole("button", { name: "Open map in fullscreen" }).tap();
    await expect(page.getByRole("button", { name: "Exit fullscreen" })).toBeVisible();
    await page.getByRole("button", { name: "Exit fullscreen" }).tap();
    await expect(page.getByRole("button", { name: "Open map in fullscreen" })).toBeVisible();
  });
});

test("keyboard selection works for an alias without a type filter", async ({ page }) => {
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search map features" });
  await search.fill("SURVEY");
  await expect(page.getByRole("option")).toHaveCount(2);
  await search.press("ArrowDown");
  await expect(search).toHaveAttribute("aria-activedescendant", /.+/);
  await search.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "callbacks:" })).toHaveText("area; callbacks: 1");
  await expect(page.getByRole("heading", { name: "Test area" })).toBeVisible();
});

test("map labels and hover labels display literal text", async ({ page }) => {
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/?labels");
  const label = page.locator(".map-explorer__feature-label");
  await expect(label).toHaveText("<b>Route label</b>");
  const point = await pointBesideLine(page, 0);
  await page.mouse.move(point.x, point.y);
  await expect(page.locator(".map-explorer__hover-tooltip--visible")).toHaveText("<b>Route label</b>");
});

for (const explicit of [false, true]) {
  test(`a host update keeps ${explicit ? "explicit" : "derived"} type choices consistent`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
    await page.goto(explicit ? "/?update-data&explicit-types" : "/?update-data");
    const search = page.getByRole("combobox", { name: "Search map features" });
    const events = page.getByRole("status", { name: "Selection events" });
    const active = page.locator(".map-explorer__active-filter");
    const count = page.locator(".map-explorer__result-count");
    await expect(count).toHaveText("2 results");
    await search.fill("Test tree");
    await page.getByRole("button", { name: "Trees", exact: true }).click();
    await page.getByRole("option", { name: "Test tree Trees" }).click();
    await expect(page.getByRole("heading", { name: "Test tree" })).toBeVisible();
    await expect(events).toHaveText('["tree"]');

    const rename = page.getByRole("button", { name: "Rename tree", exact: true });
    const remove = page.getByRole("button", { name: "Remove tree", exact: true });
    await expect(rename).toHaveText("Rename tree");
    await expect(remove).toHaveText("Remove tree");
    await expectButtonLabels(rename.or(remove));
    await rename.click();
    await expect(page.getByRole("heading", { name: "Renamed tree" })).toBeVisible();
    await expect(active).toHaveText("Trees");
    await expect(count).toHaveText("1 results");
    await search.click();
    await expect(page.getByRole("button", { name: "Trees", exact: true, pressed: true })).toBeVisible();
    await expect(page.getByRole("option", { name: "Renamed tree Trees" })).toBeVisible();
    await search.press("Escape");
    await expect(events).toHaveText('["tree"]');

    await remove.click();
    await expect(page.getByRole("complementary", { name: "Selected feature" })).toHaveCount(0);
    await expect(events).toHaveText('["tree"]');
    await expect(active).toHaveText(explicit ? "Trees" : "All types");
    await expect(count).toHaveText(explicit ? "0 results" : "1 results");
    await search.click();
    await expect(page.getByRole("button", { name: explicit ? "Trees" : "All types", exact: true, pressed: true })).toBeVisible();
    const benchOption = page.getByRole("option", { name: "Test bench Benches" });
    if (explicit) {
      await expect(benchOption).toHaveCount(0);
      await expect(page.getByText("No features match your search.", { exact: true }).first()).toBeVisible();
      await search.press("Escape");
      await page.getByRole("button", { name: "Reset filters" }).click();
      await expect(events).toHaveText('["tree",null]');
      await expect(active).toHaveText("All types");
      await expect(count).toHaveText("1 results");
      await search.click();
    } else {
      await expect(page.getByRole("button", { name: "Trees", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Reset filters" })).toHaveCount(0);
    }
    await expect(benchOption).toBeVisible();
    await benchOption.click();
    await expect(page.getByRole("heading", { name: "Test bench" })).toBeVisible();
    await expect(events).toHaveText(explicit ? '["tree",null,"bench"]' : '["tree","bench"]');
    expect(errors).toEqual([]);
  });
}


test("the packed combobox uses the real list and keeps scroll fades, root sizing and scoped classes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.route("**/tiles/**", (route) => route.fulfill({ contentType: "image/png", body: tile }));
  await page.goto("/?many");
  const root = page.locator(".map-explorer");
  await expect(root).toHaveCSS("height", "480px");
  await expect(root).toHaveCSS("max-width", "800px");
  await expect(root).toHaveClass("map-explorer fixture-map");
  if (process.env.MAP_EXPLORER_TEST_REACT) {
    await expect(page.locator("html")).toHaveAttribute("data-react-version", process.env.MAP_EXPLORER_TEST_REACT);
  }
  const zoomIn = root.getByRole("button", { name: "Zoom in" });
  await expect(zoomIn).toHaveAttribute("data-slot", "button");
  await expect(zoomIn).toHaveClass("");
  await expect(zoomIn).toHaveCSS("width", "44px");
  if (process.env.MAP_EXPLORER_TEST_TAILWIND === "1") {
    const rules = await page.locator('link[href="/tailwind.css"]').evaluate((element) =>
      Array.from((element as HTMLLinkElement).sheet?.cssRules ?? [], (rule) => rule.cssText).join("\n"));
    expect(rules).toContain(".h-8");
  }
  const search = page.getByRole("combobox");
  await search.fill("Test route");
  const list = root.getByRole("listbox");
  const shell = root.locator(".map-explorer__list-shell");
  await expect(list).toHaveClass("map-explorer__list");
  const popup = root.locator("[data-slot=combobox-content]");
  await expect(popup).toHaveClass("map-explorer__popup map-explorer__search-popup");
  await expect(popup).toHaveCSS("background-color", "rgb(234, 246, 239)");
  await expect(shell).toHaveAttribute("data-fade-bottom", "true");
  await expect(shell).not.toHaveAttribute("data-fade-top", "true");
  await list.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(shell).not.toHaveAttribute("data-fade-bottom", "true");
  await expect(shell).toHaveAttribute("data-fade-top", "true");
  await search.press("Escape");
  await expect(list).toBeHidden();
  await expect(search).toBeFocused();
  await search.press("ControlOrMeta+A");
  await search.press("Backspace");
  await expect(search).toHaveValue("");
  await expect(root.locator(".map-explorer__result-count")).toHaveText("24 results");
  expect(errors).toEqual([]);
});
