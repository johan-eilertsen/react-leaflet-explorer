# react-leaflet-explorer

`react-leaflet-explorer` is an accessible React and Leaflet component for searching, filtering, viewing and selecting GeoJSON features. It includes fullscreen and zoom controls, mouse, trackpad and touch input, and a low-level map primitive for custom interfaces.

The package contains no application data or product styling. Its semantic CSS variables let each application supply its own theme.

## Quick start: published package

In an empty directory, use Node.js 26.13.0 and npm 11.20.0 for this Vite
example. These are the example's tested tools, not minimum package requirements.
In an existing React app, keep its compatible React and React DOM versions and
install only the dependencies it lacks.

```sh
npm init -y
npm install --save-exact react-leaflet-explorer@0.6.3 leaflet@1.9.4 react@19.3.1 react-dom@19.3.1
npm install --save-exact -D vite@8.3.7 typescript@6.0.3 @types/react@19.3.0 @types/react-dom@19.3.0 @types/leaflet@1.9.22
```

Create `index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Synthetic map</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>
```

Create `main.tsx`:

```tsx
import { createRoot } from "react-dom/client";
import { MapExplorer, type MapExplorerFeature } from "react-leaflet-explorer";
import "react-leaflet-explorer/styles.css";

const features: MapExplorerFeature[] = [{
  type: "Feature",
  properties: { id: "route", label: "Test route", type: "route" },
  geometry: { type: "LineString", coordinates: [[0, 0], [0.02, 0]] },
}];
const tile = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e8efe8"/></svg>',
);

createRoot(document.getElementById("root")!).render(
  <MapExplorer
    ariaLabel="Synthetic map"
    features={features}
    tileUrl={tile}
    attribution="Synthetic tiles"
    style={{ height: 480 }}
  />,
);
```

```sh
npx tsc --ignoreConfig --noEmit --strict --noUncheckedSideEffectImports --jsx react-jsx --module esnext --moduleResolution bundler --types vite/client main.tsx
npx vite --host 127.0.0.1
```

Open the URL printed by Vite. Search for **Test route**, select it and reset the
selection. The example uses synthetic coordinates and an embedded blank tile;
opening the map does not contact an external tile provider.

### Compatibility and troubleshooting

- The manifest declares React and React DOM `^18.0.0 || ^19.0.0` and Leaflet
  `^1.9.4` as peers. The example verifies React/DOM 19.3.1 and Leaflet 1.9.4
  with TypeScript 6.0.3 and Chrome. Declared ranges are not a tested matrix.
- The package exports ESM, TypeScript declarations and `./styles.css`. Use a
  bundler that handles ESM and CSS. Import the package stylesheet once and give
  the map visible space; for a blank layout, check the stylesheet and height
  first. If TypeScript reports missing Leaflet declarations, install
  `@types/leaflet` in the consumer. For peer conflicts, inspect `npm ls react
  react-dom leaflet` and align versions rather than forcing install.
- The interactive map needs a browser DOM. Mount it from the client entry or a
  client component. If a framework evaluates DOM-dependent setup on the server
  (`window` or `document` errors), move the map to its client-only loading
  boundary. The quick start does not verify any particular SSR framework.
- Without `tileUrl`, the map requests OpenStreetMap raster tiles. Requests expose
  ordinary network metadata to the provider, including the IP address, tile
  coordinates and potentially the referring site. Keep visible attribution and
  follow the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/)
  and [attribution requirements](https://www.openstreetmap.org/copyright).
  For an alternative provider, supply `tileUrl` and its required `attribution`.
  If geometry appears but the basemap does not, check tile requests, provider
  terms and browser content security policy. Do not put secret keys in client URLs.

### Remove the example

Remove the map mount, stylesheet import and synthetic demo data, then run
`npm uninstall react-leaflet-explorer`. Remove `leaflet` and `@types/leaflet`
only if nothing else needs them. The library has no database, authentication,
backup, restore or data deletion service. Uninstalling does not delete your
application's data.

The map fits non-empty feature data on first load. For an empty initial map,
pass `center` or `bounds`; otherwise it starts at `[0, 0]`.

## Feature data

`features` accepts GeoJSON with a small metadata contract:

```ts
type MapExplorerFeature = Feature<Geometry, {
  id: string;
  label: string;
  type: string;
  typeLabel?: string;
  description?: string;
  searchText?: string;
  [key: string]: unknown;
}>;
```

- `id` identifies one logical feature. Several geometry parts can share an ID.
- `label` supplies the searchable and accessible name.
- `type` supplies the filter value. It has no reserved values. `typeLabel` can provide a human-readable label.
- `description` appears in the default selection panel.
- `searchText` adds searchable aliases, identifiers or keywords.
- Other properties remain available to custom renderers and callbacks.

Pass an empty array when there are no features. Validate external data in the
consuming application: the explorer expects valid geometry and the required
metadata; it does not validate or repair arbitrary GeoJSON. Custom renderers
and tile URLs remain the consuming application’s responsibility.

The explorer derives its type filters from the data. Pass `filters` to control their order and labels. If a selected type is no longer offered, the explorer shows results for all types. An explicitly offered type can remain active with no matches. Search, type filters and reset share one combobox. The result count covers unique features in the current viewport.

Selecting a feature preserves the current zoom. The map pans only when the selected feature is outside the viewport. Hover labels reuse one tooltip, so the map shows only the label under the pointer.

## Explore and browse modes

`mode="explore"` is the default. It includes search, type filters, a result count, hover labels and a selection panel.

Use `mode="browse"` for a map where people select features directly. Browse mode removes the search interface, result count, hover labels and default selection panel. It keeps selected geometry, `onSelect`, zoom, fullscreen, pan and pinch behaviour.

You can add custom selected content in browse mode:

```tsx
import { MapExplorer, MapSelectionPanel } from "react-leaflet-explorer";

<MapExplorer
  mode="browse"
  ariaLabel="Operations map"
  features={mapFeatures}
  onSelect={(id) => console.log(id)}
  renderSelected={(feature, { clearSelection }) => (
    <MapSelectionPanel
      ariaLabel="Selected feature"
      closeLabel="Close selected feature"
      onClose={clearSelection}
    >
      <p>{feature.properties.typeLabel ?? feature.properties.type}</p>
    </MapSelectionPanel>
  )}
/>
```

The map, zoom controls and fullscreen control remain keyboard accessible. Leaflet geometry is selected by pointer click; browse mode does not add keyboard selection for individual map features.

## Selection and custom content

The component can own selection with `defaultSelectedId`, or an application can control it with `selectedId` and `onSelect`.

The default panel shows the feature type, label and description. Add actions with `selectedActions`, or replace the panel content with `renderSelected`:

```tsx
<MapExplorer
  features={mapFeatures}
  renderSelected={(feature, { clearSelection }) => (
    <FeatureCard feature={feature} onClose={clearSelection} />
  )}
/>
```

All interface text can be replaced through `labels`. The defaults use general feature terminology and English accessible names.

## Theme

Override variables on the component or a parent. The defaults also fall back to common shadcn semantic variables where appropriate. The combobox popup stays inside the component tree, so a locally scoped theme applies to it.

```css
.operations-map {
  --map-explorer-background: #faf8f1;
  --map-explorer-foreground: #17251b;
  --map-explorer-surface: #fffdf7;
  --map-explorer-muted: #e9eadf;
  --map-explorer-muted-foreground: #667068;
  --map-explorer-border: #bdc4bb;
  --map-explorer-ring: #315c40;
  --map-explorer-accent: #e0e8df;
  --map-explorer-accent-foreground: #17251b;
  --map-explorer-line: #315c40;
  --map-explorer-fill: #75a080;
  --map-explorer-selected: #a74420;
  --map-explorer-selected-fill: #cf7b54;
  --map-explorer-radius: 0.4rem;
  --map-explorer-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --map-explorer-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  --map-explorer-ease-feedback: ease;
  --map-explorer-duration-feedback: 120ms;
  --map-explorer-duration-press: 140ms;
  --map-explorer-duration-tooltip: 150ms;
  --map-explorer-duration-geometry: 160ms;
  --map-explorer-duration-popup: 180ms;
  --map-explorer-duration-map-tile-fade: 180ms;
  --map-explorer-duration-map-zoom: 240ms;
}
```

Motion variables can be overridden with the rest of the theme. For `prefers-reduced-motion`, the component removes spatial transforms and programmatic selection panning while preserving short opacity and colour feedback.

Double-click and pointer clicks on the built-in zoom controls use the shared 240 ms map-zoom transition. Keyboard zoom, Ctrl + trackpad pinch, touch pinch and direct panning stay immediate. The transform timing is active only while Leaflet is zooming, so geometry and tiles stay aligned during a pan. A continuous trackpad pinch uses Leaflet’s touch-zoom sequence to keep existing tiles visible between wheel events. When the gesture ends, Leaflet can retire the old tile levels as their replacements become available.

Low-level `MapCanvas` controls can use `zoomInImmediately` and `zoomOutImmediately` when an application renders its own keyboard-activated zoom buttons. The same motion fallbacks apply when `MapCanvas` is rendered without a surrounding `MapExplorer`.

Use `pathOptions` when geometry needs more than token changes. The default outline is one pixel, or two pixels for the selected feature.

## Easier selection of thin lines

Use `lineHitAreaWidth` to add a wider, invisible pointer area behind `LineString` and `MultiLineString` geometry. The value is the total width in pixels and does not change the visible `weight` or `dashArray`. It works on both `MapExplorer` and `MapCanvas`.

```tsx
<MapExplorer
  features={networkLines}
  lineHitAreaWidth={16}
  pathOptions={() => ({
    color: "#315c40",
    weight: 2.5,
    dashArray: "6 5",
  })}
/>
```

Omit `lineHitAreaWidth` to keep Leaflet's default pointer behaviour.

## Optional map labels

Use `mapLabel` for short labels that belong directly on the geometry, such as asset or zone identifiers. One label is rendered per logical feature ID, including features with several geometry parts.

```tsx
<MapExplorer
  features={mapFeatures}
  mapLabel={(feature) => String(feature.properties.reference ?? "") || null}
/>
```

## Input behaviour

- A pixel-based two-finger trackpad gesture pans the map in both axes and keeps the surrounding page still while the pointer is over the map.
- Ctrl + trackpad pinch zooms around the pointer. Existing tiles stay visible until their replacements are ready.
- Direct touch pans and pinches without an activation step.
- The combobox and map controls support keyboard navigation.

## Optional vertex editing

Pass `editableFeatureIds` and `onVertexMove` to show draggable handles for polygon vertices. The callback receives the complete feature, vertex index and updated coordinate. Read any domain identifier from the feature's own properties. The application remains responsible for saving, history and destructive-action safeguards.

## 0.6 migration

Version 0.6 uses general feature terminology throughout the public contract:

- Replace the `selectedPlace` label override with `selectedFeature`.
- The first `onVertexMove` argument is now the complete feature instead of its ID. Read `feature.properties.id` or another application-defined property in the callback.

The package no longer reserves `"all"` as an internal type-filter value.

## Low-level primitive

`MapCanvas` exposes the map frame, geometry rendering and input behaviour without the toolbar or built-in overlays. Use it when the complete `MapExplorer` interface does not fit.

## Source development

The registry quick start uses the released `0.6.3`. The registry README is a
snapshot from that release. This GitHub README and a locally packed checkout
may be newer even when the manifest still says `0.6.3`. Use the commit, not
just the manifest version, to identify a local build.

Use Node.js 24 or newer and run these checks from the source checkout:

```sh
npm ci --ignore-scripts --no-audit --strict-peer-deps
npm ci --prefix scripts/assembly-check --ignore-scripts --no-audit --strict-peer-deps
npm run check
npx playwright install chrome
npm run test:browser
MAP_EXPLORER_TEST_REACT=18.3.1 npm run test:browser
MAP_EXPLORER_TEST_TAILWIND=1 npm run test:browser
```

The isolated parser dependencies support the Assembly UI source check. They
do not replace the package compiler. The optional Tailwind run adds a host
stylesheet to the temporary fixture only; the package never imports it.
If Playwright cannot find Chrome, run the install command again. These are
source checkout checks; the registry quick start does not require Playwright.

The browser suite uses one worker and a shared fixture server on port 3112.
On macOS outside GitHub Actions, Playwright reserves one of two slots shared
with other local suites using the same setup. This also applies with `CI=1`.
If both slots are busy, the suite waits up to ten minutes. Running with
`--workers=2` is rejected on a local Mac.

The browser command builds the package, creates a local npm tarball without
publishing, installs it in a fresh fixture with exact React, React DOM and
Leaflet versions, and serves its public exports without a consumer alias or
Tailwind configuration. It checks pointer hit and miss distances for two
line-hit widths, mount cleanup, and zoom, pan and fullscreen in browse mode. It also exercises
search, type filtering, multipart results, selection and reset on desktop and
a narrow viewport, using synthetic polygon, point and line features. The
scroll-fade and reset-focus tests verify the real list and search input.
The browser fixture loads the pinned Assembly UI v0.17.0 default theme
(`portfolio.css`) as a host stylesheet. The package keeps its CSS scoped to
the map. It inherits the host's semantic color roles and supports map-specific
overrides. The interface check expects no collection tables or table filters.
The Assembly label probe checks accessible names, line count and clipping
for map controls and fixture actions at the points where people use them. The
fixture uses the installed Button without adding a public Button export. Browse
mode does not provide keyboard selection of individual unnamed geometries.
Tiles are local test responses; no live map service or private consumer
checkout is needed. The server removes the tarball and extracted files when
Playwright stops it. `npm test` remains the fast unit-test command.

### Upgrade or roll back Assembly UI

The build checks Assembly UI v0.17.0 before compiling. For an upgrade, pin the
new `@assembly` URL in `components.json` and save the original published
`build-check`, `interface-standard`, `button` and `combobox` JSON under `.assembly/<release>/`. Verify
the files against the release before installing. Do not regenerate snapshots
from installed files. From a clean checkout, install the verified payloads
(substitute the new version when upgrading):

```sh
for item in build-check button combobox interface-standard; do
  npm exec --yes --package=shadcn@4.24.1 -- shadcn add "./.assembly/v0.17.0/$item.json" --yes --overwrite || exit 1
done
```

Review the installed scripts, components, license notice and parser lock
against the payloads. With `rsc: false`, shadcn removes Combobox's leading
`use client` directive; leave the local `cn` and the package ESM resolver in
place. Use simple selectors for local CSS token definitions under `@layer
tokens`, with separate rules for properties that use them. Keep npm's
minimum-age policy when installing the CLI and dependencies.

Repeat the clean installs and all browser profiles above. To verify the
gate, separately add a native input, a literal CSS margin, a raw CSS color,
and an edit to an installed registry component. Also replace the unchanged
root style forwarding with a different style object. Each change must make
`npm run build` fail; restore it before the next probe. Confirm that the
restored build and packed browser checks pass.

To roll back, revert the integration commit as a unit in a clean checkout
(configuration, payloads, installed sources and license, parser lock, theme
and tests), then repeat the clean installs, checks and package smoke test.
Rollback does not publish or change the npm version.

## Project management

Use [GitHub Issues](https://github.com/johan-eilertsen/react-leaflet-explorer/issues) for public bug reports and feature requests. Keep product-specific integration, content and release approval in each consuming application.

## License

MIT

The browser checks use the installed Chrome channel with Chromium sandboxing explicitly enabled. Keep Chrome updated; updating the Playwright package alone does not update a downloaded browser engine.

The Assembly checker uses the Tailwind 4 consumer entry in `tests/browser/assembly.css`. It combines the shipped stylesheet and fixture with Tailwind for utility resolution. The library ships plain CSS and does not require consumers to install Tailwind.
