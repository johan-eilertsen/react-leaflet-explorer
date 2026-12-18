// 07f9918d1113a6cfbe1e61e2dd875fcefc0fdb8e
import { expect, test } from "@playwright/test";
const tile = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4LsAAAAASUVORK5CYII=", "base64");
async function pointBesideLine(page, offset) {
  return page.locator("path.leaflet-interactive:not(.map-explorer__line-hit-area)").first().evaluate((element, distance) => {
    const path = element;
    const length = path.getTotalLength();
    const point = path.getPointAtLength(length / 2);
    const before = path.getPointAtLength(length / 2 - 1);
    const after = path.getPointAtLength(length / 2 + 1);
    const matrix = path.getScreenCTM();
    const start = new DOMPoint(before.x, before.y).matrixTransform(matrix);
    const end = new DOMPoint(after.x, after.y).matrixTransform(matrix);
    const middle = new DOMPoint(point.x, point.y).matrixTransform(matrix);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const size = Math.hypot(dx, dy);
    return {
      x: middle.x - dy / size * distance,
      y: middle.y + dx / size * distance
    };
  }, offset);
}
test("the packed component selects beside a thin line, rejects misses and cleans up on remount", async ({
  page
}) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/tiles/**", route => route.fulfill({
    contentType: "image/png",
    body: tile
  }));
  await page.goto("/?browse");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByRole("button", {
    name: "Reset filters"
  })).toHaveCount(0);
  const status = page.getByRole("status");
  await expect(page.getByRole("application", {
    name: "Test map"
  })).toBeVisible();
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
  await page.getByRole("button", {
    name: "Clear selection"
  }).click();
  await expect(status).toHaveText("Nothing selected; callbacks: 1");
  await page.mouse.click(miss.x, miss.y);
  await expect(status).toHaveText("Nothing selected; callbacks: 1");
  await page.getByRole("button", {
    name: "Toggle map"
  }).click();
  await expect(page.getByRole("application", {
    name: "Test map"
  })).toHaveCount(0);
  await page.getByRole("button", {
    name: "Toggle map"
  }).click();
  await expect(page.locator("path.leaflet-interactive")).toHaveCount(2);
  const remountedHit = await pointBesideLine(page, 6);
  await page.mouse.click(remountedHit.x, remountedHit.y);
  await expect(status).toHaveText("route; callbacks: 2");
  expect(errors).toEqual([]);
});
for (const [layout, viewport] of Object.entries({
  desktop: {
    width: 1000,
    height: 700
  },
  narrow: {
    width: 390,
    height: 844
  }
})) {
  test(`the packed explorer searches, filters, selects and resets on ${layout}`, async ({
    page
  }) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", entry => {
      if (entry.type() === "error") errors.push(entry.text());
    });
    await page.setViewportSize(viewport);
    await page.route("**/tiles/**", route => route.fulfill({
      contentType: "image/png",
      body: tile
    }));
    await page.goto("/");
    const search = page.getByRole("combobox", {
      name: "Search map features"
    });
    const selection = page.getByRole("status").filter({
      hasText: "callbacks:"
    });
    await expect(page.getByText("3 results", {
      exact: true
    })).toBeVisible();
    await search.click();
    await expect(search).toBeFocused();
    await search.fill("absent");
    await expect(page.getByText("No features match your search.", {
      exact: true
    }).first()).toBeVisible();
    await expect(page.getByRole("option")).toHaveCount(0);
    await search.fill("SURVEY");
    await expect(page.getByRole("option")).toHaveCount(2);
    await expect(page.getByText("No features match your search.", {
      exact: true
    })).toBeHidden();
    await page.getByRole("button", {
      name: "Areas",
      exact: true
    }).click();
    await expect(page.getByRole("button", {
      name: "Areas",
      pressed: true
    })).toBeVisible();
    await expect(page.getByRole("option")).toHaveCount(1);
    await expect(search).toBeFocused();
    await search.press("ArrowDown");
    await expect(search).toHaveAttribute("aria-activedescendant", /.+/);
    await expect(page.getByRole("option", {
      name: "Test area Areas"
    })).toBeVisible();
    await expect(page.getByText("No features match your search.", {
      exact: true
    })).toBeHidden();
    await search.press("Enter");
    await expect(selection).toHaveText("area; callbacks: 1");
    await expect(page.getByRole("heading", {
      name: "Test area"
    })).toBeVisible();
    await expect(page.getByText("<b>Plain text</b>", {
      exact: true
    })).toBeVisible();
    await page.getByRole("button", {
      name: "Reset filters"
    }).click();
    await expect(selection).toHaveText("Nothing selected; callbacks: 2");
    await expect(page.getByRole("heading", {
      name: "Test area"
    })).toHaveCount(0);
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    await expect(page.getByText("3 results", {
      exact: true
    })).toBeVisible();
    expect(errors).toEqual([]);
  });
}
test("keyboard reset returns focus to search without changing host focus on updates", async ({
  page
}) => {
  await page.route("**/tiles/**", route => route.fulfill({
    contentType: "image/png",
    body: tile
  }));
  await page.goto("/");
  const search = page.getByRole("combobox", {
    name: "Search map features"
  });
  const reset = page.getByRole("button", {
    name: "Reset filters"
  });
  const selection = page.getByRole("status").filter({
    hasText: "callbacks:"
  });
  await search.focus();
  await page.keyboard.type("Test area");
  await expect(page.getByRole("option", {
    name: "Test area Areas"
  })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(selection).toHaveText("area; callbacks: 1");
  await page.keyboard.press("Tab");
  await expect(reset).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(selection).toHaveText("Nothing selected; callbacks: 2");
  await expect(reset).toHaveCount(0);
  await expect(search).toBeFocused({
    timeout: 1500
  });
  await page.keyboard.type("Test point");
  await expect(search).toHaveValue("Test point");
  await expect(page.getByRole("option", {
    name: "Test point Points"
  })).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(selection).toHaveText("point; callbacks: 3");
  const clear = page.getByRole("button", {
    name: "Clear selection"
  });
  await clear.click();
  await expect(reset).toHaveCount(0);
  await expect(clear).toBeFocused();
  await expect(selection).toHaveText("Nothing selected; callbacks: 3");
});
test("a smaller configured hit area does not select at the wider hit distance", async ({
  page
}) => {
  await page.route("**/tiles/**", route => route.fulfill({
    contentType: "image/png",
    body: tile
  }));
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
test("browse mode can zoom, pan and leave fullscreen without selecting", async ({
  page
}) => {
  await page.route("**/tiles/**", route => route.fulfill({
    contentType: "image/png",
    body: tile
  }));
  await page.goto("/?browse");
  const line = page.locator("path.leaflet-interactive:not(.map-explorer__line-hit-area)");
  await expect(line).toBeAttached();
  const width = () => line.evaluate(path => path.getBoundingClientRect().width);
  const initialWidth = await width();
  await page.getByRole("button", {
    name: "Zoom in"
  }).press("Enter");
  await expect.poll(width).toBeGreaterThan(initialWidth);
  const midpoint = await pointBesideLine(page, 0);
  await page.mouse.move(midpoint.x, midpoint.y + 50);
  await page.mouse.down();
  await page.mouse.move(midpoint.x + 70, midpoint.y + 50, {
    steps: 6
  });
  await page.mouse.up();
  await expect.poll(async () => (await pointBesideLine(page, 0)).x).toBeGreaterThan(midpoint.x + 30);
  await page.getByRole("button", {
    name: "Open map in fullscreen"
  }).click();
  await expect(page.getByRole("button", {
    name: "Exit fullscreen"
  })).toBeVisible();
  await page.getByRole("button", {
    name: "Exit fullscreen"
  }).click();
  await expect(page.getByRole("button", {
    name: "Open map in fullscreen"
  })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Nothing selected; callbacks: 0");
});
test("empty data and an unknown controlled ID do not open a selection", async ({
  page
}) => {
  await page.route("**/tiles/**", route => route.fulfill({
    contentType: "image/png",
    body: tile
  }));
  await page.goto("/?empty");
  await expect(page.getByText("0 results", {
    exact: true
  })).toBeVisible();
  await expect(page.getByText("No features match your search.", {
    exact: true
  })).toBeVisible();
  await expect(page.getByRole("complementary", {
    name: "Selected feature"
  })).toHaveCount(0);
  await page.goto("/?unknown-selection");
  await expect(page.getByText("3 results", {
    exact: true
  })).toBeVisible();
  await expect(page.getByRole("complementary", {
    name: "Selected feature"
  })).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("missing; callbacks: 0");
});
test("panning across the map edge updates visible IDs and restores them on return", async ({
  page
}) => {
  await page.route("**/tiles/**", route => route.fulfill({
    contentType: "image/png",
    body: tile
  }));
  await page.goto("/?viewport");
  const ids = page.getByRole("status", {
    name: "Visible IDs"
  });
  await expect(ids).toHaveText("area, point, route");
  await expect(page.getByText("3 results", {
    exact: true
  })).toBeVisible();
  const map = page.getByRole("application", {
    name: "Test map"
  });
  await map.hover();
  await page.mouse.wheel(900, 0);
  await expect(ids).toHaveText("");
  await expect(page.getByText("0 results", {
    exact: true
  })).toBeVisible();
  await page.mouse.wheel(-900, 0);
  await expect(ids).toHaveText("area, point, route");
  await expect(page.getByText("3 results", {
    exact: true
  })).toBeVisible();
});
test.describe("touch browse", () => {
  test.use({
    viewport: {
      width: 390,
      height: 844
    },
    hasTouch: true,
    isMobile: true
  });
  test("tapping an unnamed line selects it under reduced motion", async ({
    page
  }) => {
    await page.route("**/tiles/**", route => route.fulfill({
      contentType: "image/png",
      body: tile
    }));
    await page.goto("/?browse");
    await expect(page.getByRole("combobox")).toHaveCount(0);
    const surface = page.getByRole("region", {
      name: "Test map"
    });
    await expect.poll(() => surface.evaluate(element => getComputedStyle(element).getPropertyValue("--map-explorer-duration-map-zoom").trim())).toBe("0ms");
    const hit = await pointBesideLine(page, 6);
    await page.touchscreen.tap(hit.x, hit.y);
    await expect(page.getByRole("status")).toHaveText("route; callbacks: 1");
  });
});
test("keyboard selection works for an alias without a type filter", async ({
  page
}) => {
  await page.route("**/tiles/**", route => route.fulfill({
    contentType: "image/png",
    body: tile
  }));
  await page.goto("/");
  const search = page.getByRole("combobox", {
    name: "Search map features"
  });
  await search.fill("SURVEY");
  await expect(page.getByRole("option")).toHaveCount(2);
  await search.press("ArrowDown");
  await expect(search).toHaveAttribute("aria-activedescendant", /.+/);
  await search.press("Enter");
  await expect(page.getByRole("status").filter({
    hasText: "callbacks:"
  })).toHaveText("area; callbacks: 1");
  await expect(page.getByRole("heading", {
    name: "Test area"
  })).toBeVisible();
});
test("map labels and hover labels display literal text", async ({
  page
}) => {
  await page.route("**/tiles/**", route => route.fulfill({
    contentType: "image/png",
    body: tile
  }));
  await page.goto("/?labels");
  const label = page.locator(".map-explorer__feature-label");
  await expect(label).toHaveText("<b>Route label</b>");
  const point = await pointBesideLine(page, 0);
  await page.mouse.move(point.x, point.y);
  await expect(page.locator(".map-explorer__hover-tooltip--visible")).toHaveText("<b>Route label</b>");
});
for (const explicit of [false, true]) {
  test(`a host update keeps ${explicit ? "explicit" : "derived"} type choices consistent`, async ({
    page
  }) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/tiles/**", route => route.fulfill({
      contentType: "image/png",
      body: tile
    }));
    await page.goto(explicit ? "/?update-data&explicit-types" : "/?update-data");
    const search = page.getByRole("combobox", {
      name: "Search map features"
    });
    const events = page.getByRole("status", {
      name: "Selection events"
    });
    const active = page.locator(".map-explorer__active-filter");
    const count = page.locator(".map-explorer__result-count");
    await expect(count).toHaveText("2 results");
    await search.fill("Test tree");
    await page.getByRole("button", {
      name: "Trees",
      exact: true
    }).click();
    await page.getByRole("option", {
      name: "Test tree Trees"
    }).click();
    await expect(page.getByRole("heading", {
      name: "Test tree"
    })).toBeVisible();
    await expect(events).toHaveText('["tree"]');
    await page.getByRole("button", {
      name: "Rename tree"
    }).click();
    await expect(page.getByRole("heading", {
      name: "Renamed tree"
    })).toBeVisible();
    await expect(active).toHaveText("Trees");
    await expect(count).toHaveText("1 results");
    await search.click();
    await expect(page.getByRole("button", {
      name: "Trees",
      exact: true,
      pressed: true
    })).toBeVisible();
    await expect(page.getByRole("option", {
      name: "Renamed tree Trees"
    })).toBeVisible();
    await search.press("Escape");
    await expect(events).toHaveText('["tree"]');
    await page.getByRole("button", {
      name: "Remove tree"
    }).click();
    await expect(page.getByRole("complementary", {
      name: "Selected feature"
    })).toHaveCount(0);
    await expect(events).toHaveText('["tree"]');
    await expect(active).toHaveText(explicit ? "Trees" : "All types");
    await expect(count).toHaveText(explicit ? "0 results" : "1 results");
    await search.click();
    await expect(page.getByRole("button", {
      name: explicit ? "Trees" : "All types",
      exact: true,
      pressed: true
    })).toBeVisible();
    const benchOption = page.getByRole("option", {
      name: "Test bench Benches"
    });
    if (explicit) {
      await expect(benchOption).toHaveCount(0);
      await expect(page.getByText("No features match your search.", {
        exact: true
      }).first()).toBeVisible();
      await search.press("Escape");
      await page.getByRole("button", {
        name: "Reset filters"
      }).click();
      await expect(events).toHaveText('["tree",null]');
      await expect(active).toHaveText("All types");
      await expect(count).toHaveText("1 results");
      await search.click();
    } else {
      await expect(page.getByRole("button", {
        name: "Trees",
        exact: true
      })).toHaveCount(0);
      await expect(page.getByRole("button", {
        name: "Reset filters"
      })).toHaveCount(0);
    }
    await expect(benchOption).toBeVisible();
    await benchOption.click();
    await expect(page.getByRole("heading", {
      name: "Test bench"
    })).toBeVisible();
    await expect(events).toHaveText(explicit ? '["tree",null,"bench"]' : '["tree","bench"]');
    expect(errors).toEqual([]);
  });
}
//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJuYW1lcyI6WyJleHBlY3QiLCJ0ZXN0IiwidGlsZSIsIkJ1ZmZlciIsImZyb20iLCJwb2ludEJlc2lkZUxpbmUiLCJwYWdlIiwib2Zmc2V0IiwibG9jYXRvciIsImZpcnN0IiwiZXZhbHVhdGUiLCJlbGVtZW50IiwiZGlzdGFuY2UiLCJwYXRoIiwibGVuZ3RoIiwiZ2V0VG90YWxMZW5ndGgiLCJwb2ludCIsImdldFBvaW50QXRMZW5ndGgiLCJiZWZvcmUiLCJhZnRlciIsIm1hdHJpeCIsImdldFNjcmVlbkNUTSIsInN0YXJ0IiwiRE9NUG9pbnQiLCJ4IiwieSIsIm1hdHJpeFRyYW5zZm9ybSIsImVuZCIsIm1pZGRsZSIsImR4IiwiZHkiLCJzaXplIiwiTWF0aCIsImh5cG90IiwiZXJyb3JzIiwib24iLCJlcnJvciIsInB1c2giLCJtZXNzYWdlIiwicm91dGUiLCJmdWxmaWxsIiwiY29udGVudFR5cGUiLCJib2R5IiwiZ290byIsImdldEJ5Um9sZSIsInRvSGF2ZUNvdW50IiwibmFtZSIsInN0YXR1cyIsInRvQmVWaXNpYmxlIiwidG9IYXZlVGV4dCIsImhpdEFyZWEiLCJ0b0hhdmVDU1MiLCJtaXNzIiwibW91c2UiLCJjbGljayIsImhpdCIsInJlbW91bnRlZEhpdCIsInRvRXF1YWwiLCJsYXlvdXQiLCJ2aWV3cG9ydCIsIk9iamVjdCIsImVudHJpZXMiLCJkZXNrdG9wIiwid2lkdGgiLCJoZWlnaHQiLCJuYXJyb3ciLCJlbnRyeSIsInR5cGUiLCJ0ZXh0Iiwic2V0Vmlld3BvcnRTaXplIiwic2VhcmNoIiwic2VsZWN0aW9uIiwiZmlsdGVyIiwiaGFzVGV4dCIsImdldEJ5VGV4dCIsImV4YWN0IiwidG9CZUZvY3VzZWQiLCJmaWxsIiwidG9CZUhpZGRlbiIsInByZXNzZWQiLCJwcmVzcyIsInRvSGF2ZUF0dHJpYnV0ZSIsInRvSGF2ZVZhbHVlIiwicmVzZXQiLCJmb2N1cyIsImtleWJvYXJkIiwidGltZW91dCIsImNsZWFyIiwibGluZSIsInRvQmVBdHRhY2hlZCIsImdldEJvdW5kaW5nQ2xpZW50UmVjdCIsImluaXRpYWxXaWR0aCIsInBvbGwiLCJ0b0JlR3JlYXRlclRoYW4iLCJtaWRwb2ludCIsIm1vdmUiLCJkb3duIiwic3RlcHMiLCJ1cCIsImlkcyIsIm1hcCIsImhvdmVyIiwid2hlZWwiLCJkZXNjcmliZSIsInVzZSIsImhhc1RvdWNoIiwiaXNNb2JpbGUiLCJzdXJmYWNlIiwiZ2V0Q29tcHV0ZWRTdHlsZSIsImdldFByb3BlcnR5VmFsdWUiLCJ0cmltIiwidG9CZSIsInRvdWNoc2NyZWVuIiwidGFwIiwibGFiZWwiLCJleHBsaWNpdCIsImV2ZW50cyIsImFjdGl2ZSIsImNvdW50IiwiYmVuY2hPcHRpb24iXSwic291cmNlcyI6WyJoaXQtdGFyZ2V0LnNwZWMudHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgZXhwZWN0LCB0ZXN0LCB0eXBlIFBhZ2UgfSBmcm9tIFwiQHBsYXl3cmlnaHQvdGVzdFwiO1xuXG5jb25zdCB0aWxlID0gQnVmZmVyLmZyb20oXCJpVkJPUncwS0dnb0FBQUFOU1VoRVVnQUFBQUVBQUFBQkNBUUFBQUMxSEF3Q0FBQUFDMGxFUVZSNDJtUDgveDhBQXdNQ0FPK2E0THNBQUFBQVNVVk9SSzVDWUlJPVwiLCBcImJhc2U2NFwiKTtcblxuYXN5bmMgZnVuY3Rpb24gcG9pbnRCZXNpZGVMaW5lKHBhZ2U6IFBhZ2UsIG9mZnNldDogbnVtYmVyKSB7XG4gIHJldHVybiBwYWdlLmxvY2F0b3IoXCJwYXRoLmxlYWZsZXQtaW50ZXJhY3RpdmU6bm90KC5tYXAtZXhwbG9yZXJfX2xpbmUtaGl0LWFyZWEpXCIpLmZpcnN0KCkuZXZhbHVhdGUoKGVsZW1lbnQsIGRpc3RhbmNlKSA9PiB7XG4gICAgY29uc3QgcGF0aCA9IGVsZW1lbnQgYXMgU1ZHUGF0aEVsZW1lbnQ7XG4gICAgY29uc3QgbGVuZ3RoID0gcGF0aC5nZXRUb3RhbExlbmd0aCgpO1xuICAgIGNvbnN0IHBvaW50ID0gcGF0aC5nZXRQb2ludEF0TGVuZ3RoKGxlbmd0aCAvIDIpO1xuICAgIGNvbnN0IGJlZm9yZSA9IHBhdGguZ2V0UG9pbnRBdExlbmd0aChsZW5ndGggLyAyIC0gMSk7XG4gICAgY29uc3QgYWZ0ZXIgPSBwYXRoLmdldFBvaW50QXRMZW5ndGgobGVuZ3RoIC8gMiArIDEpO1xuICAgIGNvbnN0IG1hdHJpeCA9IHBhdGguZ2V0U2NyZWVuQ1RNKCkhO1xuICAgIGNvbnN0IHN0YXJ0ID0gbmV3IERPTVBvaW50KGJlZm9yZS54LCBiZWZvcmUueSkubWF0cml4VHJhbnNmb3JtKG1hdHJpeCk7XG4gICAgY29uc3QgZW5kID0gbmV3IERPTVBvaW50KGFmdGVyLngsIGFmdGVyLnkpLm1hdHJpeFRyYW5zZm9ybShtYXRyaXgpO1xuICAgIGNvbnN0IG1pZGRsZSA9IG5ldyBET01Qb2ludChwb2ludC54LCBwb2ludC55KS5tYXRyaXhUcmFuc2Zvcm0obWF0cml4KTtcbiAgICBjb25zdCBkeCA9IGVuZC54IC0gc3RhcnQueDtcbiAgICBjb25zdCBkeSA9IGVuZC55IC0gc3RhcnQueTtcbiAgICBjb25zdCBzaXplID0gTWF0aC5oeXBvdChkeCwgZHkpO1xuICAgIHJldHVybiB7IHg6IG1pZGRsZS54IC0gZHkgLyBzaXplICogZGlzdGFuY2UsIHk6IG1pZGRsZS55ICsgZHggLyBzaXplICogZGlzdGFuY2UgfTtcbiAgfSwgb2Zmc2V0KTtcbn1cblxudGVzdChcInRoZSBwYWNrZWQgY29tcG9uZW50IHNlbGVjdHMgYmVzaWRlIGEgdGhpbiBsaW5lLCByZWplY3RzIG1pc3NlcyBhbmQgY2xlYW5zIHVwIG9uIHJlbW91bnRcIiwgYXN5bmMgKHsgcGFnZSB9KSA9PiB7XG4gIGNvbnN0IGVycm9yczogc3RyaW5nW10gPSBbXTtcbiAgcGFnZS5vbihcInBhZ2VlcnJvclwiLCAoZXJyb3IpID0+IGVycm9ycy5wdXNoKGVycm9yLm1lc3NhZ2UpKTtcbiAgYXdhaXQgcGFnZS5yb3V0ZShcIioqL3RpbGVzLyoqXCIsIChyb3V0ZSkgPT4gcm91dGUuZnVsZmlsbCh7IGNvbnRlbnRUeXBlOiBcImltYWdlL3BuZ1wiLCBib2R5OiB0aWxlIH0pKTtcbiAgYXdhaXQgcGFnZS5nb3RvKFwiLz9icm93c2VcIik7XG4gIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcImNvbWJvYm94XCIpKS50b0hhdmVDb3VudCgwKTtcbiAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwiYnV0dG9uXCIsIHsgbmFtZTogXCJSZXNldCBmaWx0ZXJzXCIgfSkpLnRvSGF2ZUNvdW50KDApO1xuICBjb25zdCBzdGF0dXMgPSBwYWdlLmdldEJ5Um9sZShcInN0YXR1c1wiKTtcbiAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwiYXBwbGljYXRpb25cIiwgeyBuYW1lOiBcIlRlc3QgbWFwXCIgfSkpLnRvQmVWaXNpYmxlKCk7XG4gIGF3YWl0IGV4cGVjdChwYWdlLmxvY2F0b3IoXCJwYXRoLmxlYWZsZXQtaW50ZXJhY3RpdmVcIikpLnRvSGF2ZUNvdW50KDIpO1xuICBhd2FpdCBleHBlY3Qoc3RhdHVzKS50b0hhdmVUZXh0KFwiTm90aGluZyBzZWxlY3RlZDsgY2FsbGJhY2tzOiAwXCIpO1xuXG4gIGNvbnN0IGhpdEFyZWEgPSBwYWdlLmxvY2F0b3IoXCJwYXRoLm1hcC1leHBsb3Jlcl9fbGluZS1oaXQtYXJlYVwiKTtcbiAgYXdhaXQgZXhwZWN0KGhpdEFyZWEpLnRvSGF2ZUNTUyhcInN0cm9rZS1vcGFjaXR5XCIsIFwiMFwiKTtcbiAgYXdhaXQgZXhwZWN0KGhpdEFyZWEpLnRvSGF2ZUNTUyhcImZpbGxcIiwgXCJub25lXCIpO1xuXG4gIGNvbnN0IG1pc3MgPSBhd2FpdCBwb2ludEJlc2lkZUxpbmUocGFnZSwgMTIpO1xuICBhd2FpdCBwYWdlLm1vdXNlLmNsaWNrKG1pc3MueCwgbWlzcy55KTtcbiAgYXdhaXQgZXhwZWN0KHN0YXR1cykudG9IYXZlVGV4dChcIk5vdGhpbmcgc2VsZWN0ZWQ7IGNhbGxiYWNrczogMFwiKTtcblxuICBjb25zdCBoaXQgPSBhd2FpdCBwb2ludEJlc2lkZUxpbmUocGFnZSwgNik7XG4gIGF3YWl0IHBhZ2UubW91c2UuY2xpY2soaGl0LngsIGhpdC55KTtcbiAgYXdhaXQgZXhwZWN0KHN0YXR1cykudG9IYXZlVGV4dChcInJvdXRlOyBjYWxsYmFja3M6IDFcIik7XG4gIGF3YWl0IHBhZ2UuZ2V0QnlSb2xlKFwiYnV0dG9uXCIsIHsgbmFtZTogXCJDbGVhciBzZWxlY3Rpb25cIiB9KS5jbGljaygpO1xuICBhd2FpdCBleHBlY3Qoc3RhdHVzKS50b0hhdmVUZXh0KFwiTm90aGluZyBzZWxlY3RlZDsgY2FsbGJhY2tzOiAxXCIpO1xuICBhd2FpdCBwYWdlLm1vdXNlLmNsaWNrKG1pc3MueCwgbWlzcy55KTtcbiAgYXdhaXQgZXhwZWN0KHN0YXR1cykudG9IYXZlVGV4dChcIk5vdGhpbmcgc2VsZWN0ZWQ7IGNhbGxiYWNrczogMVwiKTtcblxuICBhd2FpdCBwYWdlLmdldEJ5Um9sZShcImJ1dHRvblwiLCB7IG5hbWU6IFwiVG9nZ2xlIG1hcFwiIH0pLmNsaWNrKCk7XG4gIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcImFwcGxpY2F0aW9uXCIsIHsgbmFtZTogXCJUZXN0IG1hcFwiIH0pKS50b0hhdmVDb3VudCgwKTtcbiAgYXdhaXQgcGFnZS5nZXRCeVJvbGUoXCJidXR0b25cIiwgeyBuYW1lOiBcIlRvZ2dsZSBtYXBcIiB9KS5jbGljaygpO1xuICBhd2FpdCBleHBlY3QocGFnZS5sb2NhdG9yKFwicGF0aC5sZWFmbGV0LWludGVyYWN0aXZlXCIpKS50b0hhdmVDb3VudCgyKTtcbiAgY29uc3QgcmVtb3VudGVkSGl0ID0gYXdhaXQgcG9pbnRCZXNpZGVMaW5lKHBhZ2UsIDYpO1xuICBhd2FpdCBwYWdlLm1vdXNlLmNsaWNrKHJlbW91bnRlZEhpdC54LCByZW1vdW50ZWRIaXQueSk7XG4gIGF3YWl0IGV4cGVjdChzdGF0dXMpLnRvSGF2ZVRleHQoXCJyb3V0ZTsgY2FsbGJhY2tzOiAyXCIpO1xuICBleHBlY3QoZXJyb3JzKS50b0VxdWFsKFtdKTtcbn0pO1xuXG5mb3IgKGNvbnN0IFtsYXlvdXQsIHZpZXdwb3J0XSBvZiBPYmplY3QuZW50cmllcyh7IGRlc2t0b3A6IHsgd2lkdGg6IDEwMDAsIGhlaWdodDogNzAwIH0sIG5hcnJvdzogeyB3aWR0aDogMzkwLCBoZWlnaHQ6IDg0NCB9IH0pKSB7XG4gIHRlc3QoYHRoZSBwYWNrZWQgZXhwbG9yZXIgc2VhcmNoZXMsIGZpbHRlcnMsIHNlbGVjdHMgYW5kIHJlc2V0cyBvbiAke2xheW91dH1gLCBhc3luYyAoeyBwYWdlIH0pID0+IHtcbiAgICBjb25zdCBlcnJvcnM6IHN0cmluZ1tdID0gW107XG4gICAgcGFnZS5vbihcInBhZ2VlcnJvclwiLCAoZXJyb3IpID0+IGVycm9ycy5wdXNoKGVycm9yLm1lc3NhZ2UpKTtcbiAgICBwYWdlLm9uKFwiY29uc29sZVwiLCAoZW50cnkpID0+IHsgaWYgKGVudHJ5LnR5cGUoKSA9PT0gXCJlcnJvclwiKSBlcnJvcnMucHVzaChlbnRyeS50ZXh0KCkpOyB9KTtcbiAgICBhd2FpdCBwYWdlLnNldFZpZXdwb3J0U2l6ZSh2aWV3cG9ydCk7XG4gICAgYXdhaXQgcGFnZS5yb3V0ZShcIioqL3RpbGVzLyoqXCIsIChyb3V0ZSkgPT4gcm91dGUuZnVsZmlsbCh7IGNvbnRlbnRUeXBlOiBcImltYWdlL3BuZ1wiLCBib2R5OiB0aWxlIH0pKTtcbiAgICBhd2FpdCBwYWdlLmdvdG8oXCIvXCIpO1xuICAgIGNvbnN0IHNlYXJjaCA9IHBhZ2UuZ2V0QnlSb2xlKFwiY29tYm9ib3hcIiwgeyBuYW1lOiBcIlNlYXJjaCBtYXAgZmVhdHVyZXNcIiB9KTtcbiAgICBjb25zdCBzZWxlY3Rpb24gPSBwYWdlLmdldEJ5Um9sZShcInN0YXR1c1wiKS5maWx0ZXIoeyBoYXNUZXh0OiBcImNhbGxiYWNrczpcIiB9KTtcbiAgICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVRleHQoXCIzIHJlc3VsdHNcIiwgeyBleGFjdDogdHJ1ZSB9KSkudG9CZVZpc2libGUoKTtcbiAgICBhd2FpdCBzZWFyY2guY2xpY2soKTtcbiAgICBhd2FpdCBleHBlY3Qoc2VhcmNoKS50b0JlRm9jdXNlZCgpO1xuICAgIGF3YWl0IHNlYXJjaC5maWxsKFwiYWJzZW50XCIpO1xuICAgIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5VGV4dChcIk5vIGZlYXR1cmVzIG1hdGNoIHlvdXIgc2VhcmNoLlwiLCB7IGV4YWN0OiB0cnVlIH0pLmZpcnN0KCkpLnRvQmVWaXNpYmxlKCk7XG4gICAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwib3B0aW9uXCIpKS50b0hhdmVDb3VudCgwKTtcbiAgICBhd2FpdCBzZWFyY2guZmlsbChcIlNVUlZFWVwiKTtcbiAgICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVJvbGUoXCJvcHRpb25cIikpLnRvSGF2ZUNvdW50KDIpO1xuICAgIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5VGV4dChcIk5vIGZlYXR1cmVzIG1hdGNoIHlvdXIgc2VhcmNoLlwiLCB7IGV4YWN0OiB0cnVlIH0pKS50b0JlSGlkZGVuKCk7XG4gICAgYXdhaXQgcGFnZS5nZXRCeVJvbGUoXCJidXR0b25cIiwgeyBuYW1lOiBcIkFyZWFzXCIsIGV4YWN0OiB0cnVlIH0pLmNsaWNrKCk7XG4gICAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwiYnV0dG9uXCIsIHsgbmFtZTogXCJBcmVhc1wiLCBwcmVzc2VkOiB0cnVlIH0pKS50b0JlVmlzaWJsZSgpO1xuICAgIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcIm9wdGlvblwiKSkudG9IYXZlQ291bnQoMSk7XG4gICAgYXdhaXQgZXhwZWN0KHNlYXJjaCkudG9CZUZvY3VzZWQoKTtcbiAgICBhd2FpdCBzZWFyY2gucHJlc3MoXCJBcnJvd0Rvd25cIik7XG4gICAgYXdhaXQgZXhwZWN0KHNlYXJjaCkudG9IYXZlQXR0cmlidXRlKFwiYXJpYS1hY3RpdmVkZXNjZW5kYW50XCIsIC8uKy8pO1xuICAgIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcIm9wdGlvblwiLCB7IG5hbWU6IFwiVGVzdCBhcmVhIEFyZWFzXCIgfSkpLnRvQmVWaXNpYmxlKCk7XG4gICAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlUZXh0KFwiTm8gZmVhdHVyZXMgbWF0Y2ggeW91ciBzZWFyY2guXCIsIHsgZXhhY3Q6IHRydWUgfSkpLnRvQmVIaWRkZW4oKTtcbiAgICBhd2FpdCBzZWFyY2gucHJlc3MoXCJFbnRlclwiKTtcbiAgICBhd2FpdCBleHBlY3Qoc2VsZWN0aW9uKS50b0hhdmVUZXh0KFwiYXJlYTsgY2FsbGJhY2tzOiAxXCIpO1xuICAgIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcImhlYWRpbmdcIiwgeyBuYW1lOiBcIlRlc3QgYXJlYVwiIH0pKS50b0JlVmlzaWJsZSgpO1xuICAgIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5VGV4dChcIjxiPlBsYWluIHRleHQ8L2I+XCIsIHsgZXhhY3Q6IHRydWUgfSkpLnRvQmVWaXNpYmxlKCk7XG4gICAgYXdhaXQgcGFnZS5nZXRCeVJvbGUoXCJidXR0b25cIiwgeyBuYW1lOiBcIlJlc2V0IGZpbHRlcnNcIiB9KS5jbGljaygpO1xuICAgIGF3YWl0IGV4cGVjdChzZWxlY3Rpb24pLnRvSGF2ZVRleHQoXCJOb3RoaW5nIHNlbGVjdGVkOyBjYWxsYmFja3M6IDJcIik7XG4gICAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwiaGVhZGluZ1wiLCB7IG5hbWU6IFwiVGVzdCBhcmVhXCIgfSkpLnRvSGF2ZUNvdW50KDApO1xuICAgIGF3YWl0IGV4cGVjdChzZWFyY2gpLnRvSGF2ZVZhbHVlKFwiXCIpO1xuICAgIGF3YWl0IGV4cGVjdChzZWFyY2gpLnRvQmVGb2N1c2VkKCk7XG4gICAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlUZXh0KFwiMyByZXN1bHRzXCIsIHsgZXhhY3Q6IHRydWUgfSkpLnRvQmVWaXNpYmxlKCk7XG4gICAgZXhwZWN0KGVycm9ycykudG9FcXVhbChbXSk7XG4gIH0pO1xufVxuXG50ZXN0KFwia2V5Ym9hcmQgcmVzZXQgcmV0dXJucyBmb2N1cyB0byBzZWFyY2ggd2l0aG91dCBjaGFuZ2luZyBob3N0IGZvY3VzIG9uIHVwZGF0ZXNcIiwgYXN5bmMgKHsgcGFnZSB9KSA9PiB7XG4gIGF3YWl0IHBhZ2Uucm91dGUoXCIqKi90aWxlcy8qKlwiLCAocm91dGUpID0+IHJvdXRlLmZ1bGZpbGwoeyBjb250ZW50VHlwZTogXCJpbWFnZS9wbmdcIiwgYm9keTogdGlsZSB9KSk7XG4gIGF3YWl0IHBhZ2UuZ290byhcIi9cIik7XG4gIGNvbnN0IHNlYXJjaCA9IHBhZ2UuZ2V0QnlSb2xlKFwiY29tYm9ib3hcIiwgeyBuYW1lOiBcIlNlYXJjaCBtYXAgZmVhdHVyZXNcIiB9KTtcbiAgY29uc3QgcmVzZXQgPSBwYWdlLmdldEJ5Um9sZShcImJ1dHRvblwiLCB7IG5hbWU6IFwiUmVzZXQgZmlsdGVyc1wiIH0pO1xuICBjb25zdCBzZWxlY3Rpb24gPSBwYWdlLmdldEJ5Um9sZShcInN0YXR1c1wiKS5maWx0ZXIoeyBoYXNUZXh0OiBcImNhbGxiYWNrczpcIiB9KTtcblxuICBhd2FpdCBzZWFyY2guZm9jdXMoKTtcbiAgYXdhaXQgcGFnZS5rZXlib2FyZC50eXBlKFwiVGVzdCBhcmVhXCIpO1xuICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVJvbGUoXCJvcHRpb25cIiwgeyBuYW1lOiBcIlRlc3QgYXJlYSBBcmVhc1wiIH0pKS50b0JlVmlzaWJsZSgpO1xuICBhd2FpdCBwYWdlLmtleWJvYXJkLnByZXNzKFwiQXJyb3dEb3duXCIpO1xuICBhd2FpdCBwYWdlLmtleWJvYXJkLnByZXNzKFwiRW50ZXJcIik7XG4gIGF3YWl0IGV4cGVjdChzZWxlY3Rpb24pLnRvSGF2ZVRleHQoXCJhcmVhOyBjYWxsYmFja3M6IDFcIik7XG5cbiAgYXdhaXQgcGFnZS5rZXlib2FyZC5wcmVzcyhcIlRhYlwiKTtcbiAgYXdhaXQgZXhwZWN0KHJlc2V0KS50b0JlRm9jdXNlZCgpO1xuICBhd2FpdCBwYWdlLmtleWJvYXJkLnByZXNzKFwiRW50ZXJcIik7XG4gIGF3YWl0IGV4cGVjdChzZWxlY3Rpb24pLnRvSGF2ZVRleHQoXCJOb3RoaW5nIHNlbGVjdGVkOyBjYWxsYmFja3M6IDJcIik7XG4gIGF3YWl0IGV4cGVjdChyZXNldCkudG9IYXZlQ291bnQoMCk7XG4gIGF3YWl0IGV4cGVjdChzZWFyY2gpLnRvQmVGb2N1c2VkKHsgdGltZW91dDogMTUwMCB9KTtcblxuICBhd2FpdCBwYWdlLmtleWJvYXJkLnR5cGUoXCJUZXN0IHBvaW50XCIpO1xuICBhd2FpdCBleHBlY3Qoc2VhcmNoKS50b0hhdmVWYWx1ZShcIlRlc3QgcG9pbnRcIik7XG4gIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcIm9wdGlvblwiLCB7IG5hbWU6IFwiVGVzdCBwb2ludCBQb2ludHNcIiB9KSkudG9CZVZpc2libGUoKTtcbiAgYXdhaXQgcGFnZS5rZXlib2FyZC5wcmVzcyhcIkFycm93RG93blwiKTtcbiAgYXdhaXQgcGFnZS5rZXlib2FyZC5wcmVzcyhcIkVudGVyXCIpO1xuICBhd2FpdCBleHBlY3Qoc2VsZWN0aW9uKS50b0hhdmVUZXh0KFwicG9pbnQ7IGNhbGxiYWNrczogM1wiKTtcblxuICBjb25zdCBjbGVhciA9IHBhZ2UuZ2V0QnlSb2xlKFwiYnV0dG9uXCIsIHsgbmFtZTogXCJDbGVhciBzZWxlY3Rpb25cIiB9KTtcbiAgYXdhaXQgY2xlYXIuY2xpY2soKTtcbiAgYXdhaXQgZXhwZWN0KHJlc2V0KS50b0hhdmVDb3VudCgwKTtcbiAgYXdhaXQgZXhwZWN0KGNsZWFyKS50b0JlRm9jdXNlZCgpO1xuICBhd2FpdCBleHBlY3Qoc2VsZWN0aW9uKS50b0hhdmVUZXh0KFwiTm90aGluZyBzZWxlY3RlZDsgY2FsbGJhY2tzOiAzXCIpO1xufSk7XG5cbnRlc3QoXCJhIHNtYWxsZXIgY29uZmlndXJlZCBoaXQgYXJlYSBkb2VzIG5vdCBzZWxlY3QgYXQgdGhlIHdpZGVyIGhpdCBkaXN0YW5jZVwiLCBhc3luYyAoeyBwYWdlIH0pID0+IHtcbiAgYXdhaXQgcGFnZS5yb3V0ZShcIioqL3RpbGVzLyoqXCIsIChyb3V0ZSkgPT4gcm91dGUuZnVsZmlsbCh7IGNvbnRlbnRUeXBlOiBcImltYWdlL3BuZ1wiLCBib2R5OiB0aWxlIH0pKTtcbiAgYXdhaXQgcGFnZS5nb3RvKFwiLz9icm93c2UmbmFycm93LWhpdFwiKTtcbiAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcihcInBhdGgubGVhZmxldC1pbnRlcmFjdGl2ZVwiKSkudG9IYXZlQ291bnQoMik7XG4gIGNvbnN0IHN0YXR1cyA9IHBhZ2UuZ2V0QnlSb2xlKFwic3RhdHVzXCIpO1xuICBjb25zdCBtaXNzID0gYXdhaXQgcG9pbnRCZXNpZGVMaW5lKHBhZ2UsIDYpO1xuICBhd2FpdCBwYWdlLm1vdXNlLmNsaWNrKG1pc3MueCwgbWlzcy55KTtcbiAgYXdhaXQgZXhwZWN0KHN0YXR1cykudG9IYXZlVGV4dChcIk5vdGhpbmcgc2VsZWN0ZWQ7IGNhbGxiYWNrczogMFwiKTtcbiAgY29uc3QgaGl0ID0gYXdhaXQgcG9pbnRCZXNpZGVMaW5lKHBhZ2UsIDApO1xuICBhd2FpdCBwYWdlLm1vdXNlLmNsaWNrKGhpdC54LCBoaXQueSk7XG4gIGF3YWl0IGV4cGVjdChzdGF0dXMpLnRvSGF2ZVRleHQoXCJyb3V0ZTsgY2FsbGJhY2tzOiAxXCIpO1xufSk7XG5cbnRlc3QoXCJicm93c2UgbW9kZSBjYW4gem9vbSwgcGFuIGFuZCBsZWF2ZSBmdWxsc2NyZWVuIHdpdGhvdXQgc2VsZWN0aW5nXCIsIGFzeW5jICh7IHBhZ2UgfSkgPT4ge1xuICBhd2FpdCBwYWdlLnJvdXRlKFwiKiovdGlsZXMvKipcIiwgKHJvdXRlKSA9PiByb3V0ZS5mdWxmaWxsKHsgY29udGVudFR5cGU6IFwiaW1hZ2UvcG5nXCIsIGJvZHk6IHRpbGUgfSkpO1xuICBhd2FpdCBwYWdlLmdvdG8oXCIvP2Jyb3dzZVwiKTtcbiAgY29uc3QgbGluZSA9IHBhZ2UubG9jYXRvcihcInBhdGgubGVhZmxldC1pbnRlcmFjdGl2ZTpub3QoLm1hcC1leHBsb3Jlcl9fbGluZS1oaXQtYXJlYSlcIik7XG4gIGF3YWl0IGV4cGVjdChsaW5lKS50b0JlQXR0YWNoZWQoKTtcbiAgY29uc3Qgd2lkdGggPSAoKSA9PiBsaW5lLmV2YWx1YXRlKChwYXRoKSA9PiBwYXRoLmdldEJvdW5kaW5nQ2xpZW50UmVjdCgpLndpZHRoKTtcbiAgY29uc3QgaW5pdGlhbFdpZHRoID0gYXdhaXQgd2lkdGgoKTtcbiAgYXdhaXQgcGFnZS5nZXRCeVJvbGUoXCJidXR0b25cIiwgeyBuYW1lOiBcIlpvb20gaW5cIiB9KS5wcmVzcyhcIkVudGVyXCIpO1xuICBhd2FpdCBleHBlY3QucG9sbCh3aWR0aCkudG9CZUdyZWF0ZXJUaGFuKGluaXRpYWxXaWR0aCk7XG4gIGNvbnN0IG1pZHBvaW50ID0gYXdhaXQgcG9pbnRCZXNpZGVMaW5lKHBhZ2UsIDApO1xuICBhd2FpdCBwYWdlLm1vdXNlLm1vdmUobWlkcG9pbnQueCwgbWlkcG9pbnQueSArIDUwKTtcbiAgYXdhaXQgcGFnZS5tb3VzZS5kb3duKCk7XG4gIGF3YWl0IHBhZ2UubW91c2UubW92ZShtaWRwb2ludC54ICsgNzAsIG1pZHBvaW50LnkgKyA1MCwgeyBzdGVwczogNiB9KTtcbiAgYXdhaXQgcGFnZS5tb3VzZS51cCgpO1xuICBhd2FpdCBleHBlY3QucG9sbChhc3luYyAoKSA9PiAoYXdhaXQgcG9pbnRCZXNpZGVMaW5lKHBhZ2UsIDApKS54KS50b0JlR3JlYXRlclRoYW4obWlkcG9pbnQueCArIDMwKTtcbiAgYXdhaXQgcGFnZS5nZXRCeVJvbGUoXCJidXR0b25cIiwgeyBuYW1lOiBcIk9wZW4gbWFwIGluIGZ1bGxzY3JlZW5cIiB9KS5jbGljaygpO1xuICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVJvbGUoXCJidXR0b25cIiwgeyBuYW1lOiBcIkV4aXQgZnVsbHNjcmVlblwiIH0pKS50b0JlVmlzaWJsZSgpO1xuICBhd2FpdCBwYWdlLmdldEJ5Um9sZShcImJ1dHRvblwiLCB7IG5hbWU6IFwiRXhpdCBmdWxsc2NyZWVuXCIgfSkuY2xpY2soKTtcbiAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwiYnV0dG9uXCIsIHsgbmFtZTogXCJPcGVuIG1hcCBpbiBmdWxsc2NyZWVuXCIgfSkpLnRvQmVWaXNpYmxlKCk7XG4gIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcInN0YXR1c1wiKSkudG9IYXZlVGV4dChcIk5vdGhpbmcgc2VsZWN0ZWQ7IGNhbGxiYWNrczogMFwiKTtcbn0pO1xuXG50ZXN0KFwiZW1wdHkgZGF0YSBhbmQgYW4gdW5rbm93biBjb250cm9sbGVkIElEIGRvIG5vdCBvcGVuIGEgc2VsZWN0aW9uXCIsIGFzeW5jICh7IHBhZ2UgfSkgPT4ge1xuICBhd2FpdCBwYWdlLnJvdXRlKFwiKiovdGlsZXMvKipcIiwgKHJvdXRlKSA9PiByb3V0ZS5mdWxmaWxsKHsgY29udGVudFR5cGU6IFwiaW1hZ2UvcG5nXCIsIGJvZHk6IHRpbGUgfSkpO1xuICBhd2FpdCBwYWdlLmdvdG8oXCIvP2VtcHR5XCIpO1xuICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVRleHQoXCIwIHJlc3VsdHNcIiwgeyBleGFjdDogdHJ1ZSB9KSkudG9CZVZpc2libGUoKTtcbiAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlUZXh0KFwiTm8gZmVhdHVyZXMgbWF0Y2ggeW91ciBzZWFyY2guXCIsIHsgZXhhY3Q6IHRydWUgfSkpLnRvQmVWaXNpYmxlKCk7XG4gIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcImNvbXBsZW1lbnRhcnlcIiwgeyBuYW1lOiBcIlNlbGVjdGVkIGZlYXR1cmVcIiB9KSkudG9IYXZlQ291bnQoMCk7XG4gIGF3YWl0IHBhZ2UuZ290byhcIi8/dW5rbm93bi1zZWxlY3Rpb25cIik7XG4gIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5VGV4dChcIjMgcmVzdWx0c1wiLCB7IGV4YWN0OiB0cnVlIH0pKS50b0JlVmlzaWJsZSgpO1xuICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVJvbGUoXCJjb21wbGVtZW50YXJ5XCIsIHsgbmFtZTogXCJTZWxlY3RlZCBmZWF0dXJlXCIgfSkpLnRvSGF2ZUNvdW50KDApO1xuICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVJvbGUoXCJzdGF0dXNcIikpLnRvSGF2ZVRleHQoXCJtaXNzaW5nOyBjYWxsYmFja3M6IDBcIik7XG59KTtcblxudGVzdChcInBhbm5pbmcgYWNyb3NzIHRoZSBtYXAgZWRnZSB1cGRhdGVzIHZpc2libGUgSURzIGFuZCByZXN0b3JlcyB0aGVtIG9uIHJldHVyblwiLCBhc3luYyAoeyBwYWdlIH0pID0+IHtcbiAgYXdhaXQgcGFnZS5yb3V0ZShcIioqL3RpbGVzLyoqXCIsIChyb3V0ZSkgPT4gcm91dGUuZnVsZmlsbCh7IGNvbnRlbnRUeXBlOiBcImltYWdlL3BuZ1wiLCBib2R5OiB0aWxlIH0pKTtcbiAgYXdhaXQgcGFnZS5nb3RvKFwiLz92aWV3cG9ydFwiKTtcbiAgY29uc3QgaWRzID0gcGFnZS5nZXRCeVJvbGUoXCJzdGF0dXNcIiwgeyBuYW1lOiBcIlZpc2libGUgSURzXCIgfSk7XG4gIGF3YWl0IGV4cGVjdChpZHMpLnRvSGF2ZVRleHQoXCJhcmVhLCBwb2ludCwgcm91dGVcIik7XG4gIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5VGV4dChcIjMgcmVzdWx0c1wiLCB7IGV4YWN0OiB0cnVlIH0pKS50b0JlVmlzaWJsZSgpO1xuICBjb25zdCBtYXAgPSBwYWdlLmdldEJ5Um9sZShcImFwcGxpY2F0aW9uXCIsIHsgbmFtZTogXCJUZXN0IG1hcFwiIH0pO1xuICBhd2FpdCBtYXAuaG92ZXIoKTtcbiAgYXdhaXQgcGFnZS5tb3VzZS53aGVlbCg5MDAsIDApO1xuICBhd2FpdCBleHBlY3QoaWRzKS50b0hhdmVUZXh0KFwiXCIpO1xuICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVRleHQoXCIwIHJlc3VsdHNcIiwgeyBleGFjdDogdHJ1ZSB9KSkudG9CZVZpc2libGUoKTtcbiAgYXdhaXQgcGFnZS5tb3VzZS53aGVlbCgtOTAwLCAwKTtcbiAgYXdhaXQgZXhwZWN0KGlkcykudG9IYXZlVGV4dChcImFyZWEsIHBvaW50LCByb3V0ZVwiKTtcbiAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlUZXh0KFwiMyByZXN1bHRzXCIsIHsgZXhhY3Q6IHRydWUgfSkpLnRvQmVWaXNpYmxlKCk7XG59KTtcblxudGVzdC5kZXNjcmliZShcInRvdWNoIGJyb3dzZVwiLCAoKSA9PiB7XG4gIHRlc3QudXNlKHsgdmlld3BvcnQ6IHsgd2lkdGg6IDM5MCwgaGVpZ2h0OiA4NDQgfSwgaGFzVG91Y2g6IHRydWUsIGlzTW9iaWxlOiB0cnVlIH0pO1xuXG4gIHRlc3QoXCJ0YXBwaW5nIGFuIHVubmFtZWQgbGluZSBzZWxlY3RzIGl0IHVuZGVyIHJlZHVjZWQgbW90aW9uXCIsIGFzeW5jICh7IHBhZ2UgfSkgPT4ge1xuICAgIGF3YWl0IHBhZ2Uucm91dGUoXCIqKi90aWxlcy8qKlwiLCAocm91dGUpID0+IHJvdXRlLmZ1bGZpbGwoeyBjb250ZW50VHlwZTogXCJpbWFnZS9wbmdcIiwgYm9keTogdGlsZSB9KSk7XG4gICAgYXdhaXQgcGFnZS5nb3RvKFwiLz9icm93c2VcIik7XG4gICAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwiY29tYm9ib3hcIikpLnRvSGF2ZUNvdW50KDApO1xuICAgIGNvbnN0IHN1cmZhY2UgPSBwYWdlLmdldEJ5Um9sZShcInJlZ2lvblwiLCB7IG5hbWU6IFwiVGVzdCBtYXBcIiB9KTtcbiAgICBhd2FpdCBleHBlY3QucG9sbCgoKSA9PiBzdXJmYWNlLmV2YWx1YXRlKChlbGVtZW50KSA9PiBnZXRDb21wdXRlZFN0eWxlKGVsZW1lbnQpLmdldFByb3BlcnR5VmFsdWUoXCItLW1hcC1leHBsb3Jlci1kdXJhdGlvbi1tYXAtem9vbVwiKS50cmltKCkpKS50b0JlKFwiMG1zXCIpO1xuICAgIGNvbnN0IGhpdCA9IGF3YWl0IHBvaW50QmVzaWRlTGluZShwYWdlLCA2KTtcbiAgICBhd2FpdCBwYWdlLnRvdWNoc2NyZWVuLnRhcChoaXQueCwgaGl0LnkpO1xuICAgIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcInN0YXR1c1wiKSkudG9IYXZlVGV4dChcInJvdXRlOyBjYWxsYmFja3M6IDFcIik7XG4gIH0pO1xufSk7XG5cbnRlc3QoXCJrZXlib2FyZCBzZWxlY3Rpb24gd29ya3MgZm9yIGFuIGFsaWFzIHdpdGhvdXQgYSB0eXBlIGZpbHRlclwiLCBhc3luYyAoeyBwYWdlIH0pID0+IHtcbiAgYXdhaXQgcGFnZS5yb3V0ZShcIioqL3RpbGVzLyoqXCIsIChyb3V0ZSkgPT4gcm91dGUuZnVsZmlsbCh7IGNvbnRlbnRUeXBlOiBcImltYWdlL3BuZ1wiLCBib2R5OiB0aWxlIH0pKTtcbiAgYXdhaXQgcGFnZS5nb3RvKFwiL1wiKTtcbiAgY29uc3Qgc2VhcmNoID0gcGFnZS5nZXRCeVJvbGUoXCJjb21ib2JveFwiLCB7IG5hbWU6IFwiU2VhcmNoIG1hcCBmZWF0dXJlc1wiIH0pO1xuICBhd2FpdCBzZWFyY2guZmlsbChcIlNVUlZFWVwiKTtcbiAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwib3B0aW9uXCIpKS50b0hhdmVDb3VudCgyKTtcbiAgYXdhaXQgc2VhcmNoLnByZXNzKFwiQXJyb3dEb3duXCIpO1xuICBhd2FpdCBleHBlY3Qoc2VhcmNoKS50b0hhdmVBdHRyaWJ1dGUoXCJhcmlhLWFjdGl2ZWRlc2NlbmRhbnRcIiwgLy4rLyk7XG4gIGF3YWl0IHNlYXJjaC5wcmVzcyhcIkVudGVyXCIpO1xuICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVJvbGUoXCJzdGF0dXNcIikuZmlsdGVyKHsgaGFzVGV4dDogXCJjYWxsYmFja3M6XCIgfSkpLnRvSGF2ZVRleHQoXCJhcmVhOyBjYWxsYmFja3M6IDFcIik7XG4gIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcImhlYWRpbmdcIiwgeyBuYW1lOiBcIlRlc3QgYXJlYVwiIH0pKS50b0JlVmlzaWJsZSgpO1xufSk7XG5cbnRlc3QoXCJtYXAgbGFiZWxzIGFuZCBob3ZlciBsYWJlbHMgZGlzcGxheSBsaXRlcmFsIHRleHRcIiwgYXN5bmMgKHsgcGFnZSB9KSA9PiB7XG4gIGF3YWl0IHBhZ2Uucm91dGUoXCIqKi90aWxlcy8qKlwiLCAocm91dGUpID0+IHJvdXRlLmZ1bGZpbGwoeyBjb250ZW50VHlwZTogXCJpbWFnZS9wbmdcIiwgYm9keTogdGlsZSB9KSk7XG4gIGF3YWl0IHBhZ2UuZ290byhcIi8/bGFiZWxzXCIpO1xuICBjb25zdCBsYWJlbCA9IHBhZ2UubG9jYXRvcihcIi5tYXAtZXhwbG9yZXJfX2ZlYXR1cmUtbGFiZWxcIik7XG4gIGF3YWl0IGV4cGVjdChsYWJlbCkudG9IYXZlVGV4dChcIjxiPlJvdXRlIGxhYmVsPC9iPlwiKTtcbiAgY29uc3QgcG9pbnQgPSBhd2FpdCBwb2ludEJlc2lkZUxpbmUocGFnZSwgMCk7XG4gIGF3YWl0IHBhZ2UubW91c2UubW92ZShwb2ludC54LCBwb2ludC55KTtcbiAgYXdhaXQgZXhwZWN0KHBhZ2UubG9jYXRvcihcIi5tYXAtZXhwbG9yZXJfX2hvdmVyLXRvb2x0aXAtLXZpc2libGVcIikpLnRvSGF2ZVRleHQoXCI8Yj5Sb3V0ZSBsYWJlbDwvYj5cIik7XG59KTtcblxuZm9yIChjb25zdCBleHBsaWNpdCBvZiBbZmFsc2UsIHRydWVdKSB7XG4gIHRlc3QoYGEgaG9zdCB1cGRhdGUga2VlcHMgJHtleHBsaWNpdCA/IFwiZXhwbGljaXRcIiA6IFwiZGVyaXZlZFwifSB0eXBlIGNob2ljZXMgY29uc2lzdGVudGAsIGFzeW5jICh7IHBhZ2UgfSkgPT4ge1xuICAgIGNvbnN0IGVycm9yczogc3RyaW5nW10gPSBbXTtcbiAgICBwYWdlLm9uKFwicGFnZWVycm9yXCIsIChlcnJvcikgPT4gZXJyb3JzLnB1c2goZXJyb3IubWVzc2FnZSkpO1xuICAgIGF3YWl0IHBhZ2Uucm91dGUoXCIqKi90aWxlcy8qKlwiLCAocm91dGUpID0+IHJvdXRlLmZ1bGZpbGwoeyBjb250ZW50VHlwZTogXCJpbWFnZS9wbmdcIiwgYm9keTogdGlsZSB9KSk7XG4gICAgYXdhaXQgcGFnZS5nb3RvKGV4cGxpY2l0ID8gXCIvP3VwZGF0ZS1kYXRhJmV4cGxpY2l0LXR5cGVzXCIgOiBcIi8/dXBkYXRlLWRhdGFcIik7XG4gICAgY29uc3Qgc2VhcmNoID0gcGFnZS5nZXRCeVJvbGUoXCJjb21ib2JveFwiLCB7IG5hbWU6IFwiU2VhcmNoIG1hcCBmZWF0dXJlc1wiIH0pO1xuICAgIGNvbnN0IGV2ZW50cyA9IHBhZ2UuZ2V0QnlSb2xlKFwic3RhdHVzXCIsIHsgbmFtZTogXCJTZWxlY3Rpb24gZXZlbnRzXCIgfSk7XG4gICAgY29uc3QgYWN0aXZlID0gcGFnZS5sb2NhdG9yKFwiLm1hcC1leHBsb3Jlcl9fYWN0aXZlLWZpbHRlclwiKTtcbiAgICBjb25zdCBjb3VudCA9IHBhZ2UubG9jYXRvcihcIi5tYXAtZXhwbG9yZXJfX3Jlc3VsdC1jb3VudFwiKTtcbiAgICBhd2FpdCBleHBlY3QoY291bnQpLnRvSGF2ZVRleHQoXCIyIHJlc3VsdHNcIik7XG4gICAgYXdhaXQgc2VhcmNoLmZpbGwoXCJUZXN0IHRyZWVcIik7XG4gICAgYXdhaXQgcGFnZS5nZXRCeVJvbGUoXCJidXR0b25cIiwgeyBuYW1lOiBcIlRyZWVzXCIsIGV4YWN0OiB0cnVlIH0pLmNsaWNrKCk7XG4gICAgYXdhaXQgcGFnZS5nZXRCeVJvbGUoXCJvcHRpb25cIiwgeyBuYW1lOiBcIlRlc3QgdHJlZSBUcmVlc1wiIH0pLmNsaWNrKCk7XG4gICAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwiaGVhZGluZ1wiLCB7IG5hbWU6IFwiVGVzdCB0cmVlXCIgfSkpLnRvQmVWaXNpYmxlKCk7XG4gICAgYXdhaXQgZXhwZWN0KGV2ZW50cykudG9IYXZlVGV4dCgnW1widHJlZVwiXScpO1xuXG4gICAgYXdhaXQgcGFnZS5nZXRCeVJvbGUoXCJidXR0b25cIiwgeyBuYW1lOiBcIlJlbmFtZSB0cmVlXCIgfSkuY2xpY2soKTtcbiAgICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVJvbGUoXCJoZWFkaW5nXCIsIHsgbmFtZTogXCJSZW5hbWVkIHRyZWVcIiB9KSkudG9CZVZpc2libGUoKTtcbiAgICBhd2FpdCBleHBlY3QoYWN0aXZlKS50b0hhdmVUZXh0KFwiVHJlZXNcIik7XG4gICAgYXdhaXQgZXhwZWN0KGNvdW50KS50b0hhdmVUZXh0KFwiMSByZXN1bHRzXCIpO1xuICAgIGF3YWl0IHNlYXJjaC5jbGljaygpO1xuICAgIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcImJ1dHRvblwiLCB7IG5hbWU6IFwiVHJlZXNcIiwgZXhhY3Q6IHRydWUsIHByZXNzZWQ6IHRydWUgfSkpLnRvQmVWaXNpYmxlKCk7XG4gICAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwib3B0aW9uXCIsIHsgbmFtZTogXCJSZW5hbWVkIHRyZWUgVHJlZXNcIiB9KSkudG9CZVZpc2libGUoKTtcbiAgICBhd2FpdCBzZWFyY2gucHJlc3MoXCJFc2NhcGVcIik7XG4gICAgYXdhaXQgZXhwZWN0KGV2ZW50cykudG9IYXZlVGV4dCgnW1widHJlZVwiXScpO1xuXG4gICAgYXdhaXQgcGFnZS5nZXRCeVJvbGUoXCJidXR0b25cIiwgeyBuYW1lOiBcIlJlbW92ZSB0cmVlXCIgfSkuY2xpY2soKTtcbiAgICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVJvbGUoXCJjb21wbGVtZW50YXJ5XCIsIHsgbmFtZTogXCJTZWxlY3RlZCBmZWF0dXJlXCIgfSkpLnRvSGF2ZUNvdW50KDApO1xuICAgIGF3YWl0IGV4cGVjdChldmVudHMpLnRvSGF2ZVRleHQoJ1tcInRyZWVcIl0nKTtcbiAgICBhd2FpdCBleHBlY3QoYWN0aXZlKS50b0hhdmVUZXh0KGV4cGxpY2l0ID8gXCJUcmVlc1wiIDogXCJBbGwgdHlwZXNcIik7XG4gICAgYXdhaXQgZXhwZWN0KGNvdW50KS50b0hhdmVUZXh0KGV4cGxpY2l0ID8gXCIwIHJlc3VsdHNcIiA6IFwiMSByZXN1bHRzXCIpO1xuICAgIGF3YWl0IHNlYXJjaC5jbGljaygpO1xuICAgIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcImJ1dHRvblwiLCB7IG5hbWU6IGV4cGxpY2l0ID8gXCJUcmVlc1wiIDogXCJBbGwgdHlwZXNcIiwgZXhhY3Q6IHRydWUsIHByZXNzZWQ6IHRydWUgfSkpLnRvQmVWaXNpYmxlKCk7XG4gICAgY29uc3QgYmVuY2hPcHRpb24gPSBwYWdlLmdldEJ5Um9sZShcIm9wdGlvblwiLCB7IG5hbWU6IFwiVGVzdCBiZW5jaCBCZW5jaGVzXCIgfSk7XG4gICAgaWYgKGV4cGxpY2l0KSB7XG4gICAgICBhd2FpdCBleHBlY3QoYmVuY2hPcHRpb24pLnRvSGF2ZUNvdW50KDApO1xuICAgICAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlUZXh0KFwiTm8gZmVhdHVyZXMgbWF0Y2ggeW91ciBzZWFyY2guXCIsIHsgZXhhY3Q6IHRydWUgfSkuZmlyc3QoKSkudG9CZVZpc2libGUoKTtcbiAgICAgIGF3YWl0IHNlYXJjaC5wcmVzcyhcIkVzY2FwZVwiKTtcbiAgICAgIGF3YWl0IHBhZ2UuZ2V0QnlSb2xlKFwiYnV0dG9uXCIsIHsgbmFtZTogXCJSZXNldCBmaWx0ZXJzXCIgfSkuY2xpY2soKTtcbiAgICAgIGF3YWl0IGV4cGVjdChldmVudHMpLnRvSGF2ZVRleHQoJ1tcInRyZWVcIixudWxsXScpO1xuICAgICAgYXdhaXQgZXhwZWN0KGFjdGl2ZSkudG9IYXZlVGV4dChcIkFsbCB0eXBlc1wiKTtcbiAgICAgIGF3YWl0IGV4cGVjdChjb3VudCkudG9IYXZlVGV4dChcIjEgcmVzdWx0c1wiKTtcbiAgICAgIGF3YWl0IHNlYXJjaC5jbGljaygpO1xuICAgIH0gZWxzZSB7XG4gICAgICBhd2FpdCBleHBlY3QocGFnZS5nZXRCeVJvbGUoXCJidXR0b25cIiwgeyBuYW1lOiBcIlRyZWVzXCIsIGV4YWN0OiB0cnVlIH0pKS50b0hhdmVDb3VudCgwKTtcbiAgICAgIGF3YWl0IGV4cGVjdChwYWdlLmdldEJ5Um9sZShcImJ1dHRvblwiLCB7IG5hbWU6IFwiUmVzZXQgZmlsdGVyc1wiIH0pKS50b0hhdmVDb3VudCgwKTtcbiAgICB9XG4gICAgYXdhaXQgZXhwZWN0KGJlbmNoT3B0aW9uKS50b0JlVmlzaWJsZSgpO1xuICAgIGF3YWl0IGJlbmNoT3B0aW9uLmNsaWNrKCk7XG4gICAgYXdhaXQgZXhwZWN0KHBhZ2UuZ2V0QnlSb2xlKFwiaGVhZGluZ1wiLCB7IG5hbWU6IFwiVGVzdCBiZW5jaFwiIH0pKS50b0JlVmlzaWJsZSgpO1xuICAgIGF3YWl0IGV4cGVjdChldmVudHMpLnRvSGF2ZVRleHQoZXhwbGljaXQgPyAnW1widHJlZVwiLG51bGwsXCJiZW5jaFwiXScgOiAnW1widHJlZVwiLFwiYmVuY2hcIl0nKTtcbiAgICBleHBlY3QoZXJyb3JzKS50b0VxdWFsKFtdKTtcbiAgfSk7XG59XG4iXSwibWFwcGluZ3MiOiJBQUFBLFNBQVNBLE1BQU0sRUFBRUMsSUFBSSxRQUFtQixrQkFBa0I7QUFFMUQsTUFBTUMsSUFBSSxHQUFHQyxNQUFNLENBQUNDLElBQUksQ0FBQyw4RkFBOEYsRUFBRSxRQUFRLENBQUM7QUFFbEksZUFBZUMsZUFBZUEsQ0FBQ0MsSUFBVSxFQUFFQyxNQUFjLEVBQUU7RUFDekQsT0FBT0QsSUFBSSxDQUFDRSxPQUFPLENBQUMsNERBQTRELENBQUMsQ0FBQ0MsS0FBSyxDQUFDLENBQUMsQ0FBQ0MsUUFBUSxDQUFDLENBQUNDLE9BQU8sRUFBRUMsUUFBUSxLQUFLO0lBQ3hILE1BQU1DLElBQUksR0FBR0YsT0FBeUI7SUFDdEMsTUFBTUcsTUFBTSxHQUFHRCxJQUFJLENBQUNFLGNBQWMsQ0FBQyxDQUFDO0lBQ3BDLE1BQU1DLEtBQUssR0FBR0gsSUFBSSxDQUFDSSxnQkFBZ0IsQ0FBQ0gsTUFBTSxHQUFHLENBQUMsQ0FBQztJQUMvQyxNQUFNSSxNQUFNLEdBQUdMLElBQUksQ0FBQ0ksZ0JBQWdCLENBQUNILE1BQU0sR0FBRyxDQUFDLEdBQUcsQ0FBQyxDQUFDO0lBQ3BELE1BQU1LLEtBQUssR0FBR04sSUFBSSxDQUFDSSxnQkFBZ0IsQ0FBQ0gsTUFBTSxHQUFHLENBQUMsR0FBRyxDQUFDLENBQUM7SUFDbkQsTUFBTU0sTUFBTSxHQUFHUCxJQUFJLENBQUNRLFlBQVksQ0FBQyxDQUFFO0lBQ25DLE1BQU1DLEtBQUssR0FBRyxJQUFJQyxRQUFRLENBQUNMLE1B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