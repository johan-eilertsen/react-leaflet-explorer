# Architecture

## Product boundary

`MapExplorer` is the stable public surface. It owns the repeated interaction
contract that applications should not reimplement:

- accessible search, type filter and reset
- geometry rendering and selected-feature state
- selected-feature overlay, fullscreen and zoom controls inside the map frame
- mouse-wheel zoom, two-axis trackpad pan, ctrl-pinch zoom and direct touch
- keyboard and focus behavior
- responsive defaults and semantic CSS-variable theming
- optional polygon vertex handles

Applications own data fetching, domain models, tile-provider credentials,
mutations, history and destructive-action safeguards. Product-specific content
can be supplied through `renderSelected` and `selectedActions`.

Assembly UI v0.7.0 supplies the Combobox and Button wrappers around Base UI.
Leaflet provides geographic rendering. The package-owned stylesheet and
map-specific class names define the visual appearance. The wrappers use a
private `cn` helper that passes only map-specific classes to the DOM, so host
utility styles cannot activate the registry's default Tailwind classes. There
are no Radix, cmdk, shadcn CLI or Tailwind runtime dependencies. The default
stylesheet is complete and can be themed without replacing the component.
Map-owned defaults live in a scoped `@layer tokens`; the separate use rules
retain their normal cascade priority. Public `className` props are combined
without the private registry filter, so application classes remain intact.

MapExplorer owns search and type state and keeps the popup inside the map's
theme boundary. The list uses Base UI's `render` composition to attach a ref to
the actual list element under React 18 and 19. Reset finds the search input in
its own toolbar without passing a ref through a registry function component.

The public `MapExplorer` style prop belongs to the consumer. The root forwards
it unchanged as the only member of the root attribute object. A separate
build check enforces this exact boundary. The versioned Assembly checker
rejects explicit JSX `style` attributes and non-token UI values in use rules.

The build verifies installed component files and the MIT notices against the
committed v0.7.0 snapshots before `tsc`. The build check and its isolated parser
lock are installed from the same release. Playwright uses its label probe on
buttons in actual packaged map flows. After emit, the two registry imports of
`cn` are resolved to the same package-relative ESM path. The package contains
no consumer import aliases or registry tooling. Base UI remains external.

## Distribution

The durable release model is a versioned npm package. Local integration uses
`npm pack`; generated tarballs stay outside git. A release is complete only
when the exact package version is published from a verified package SHA and
consuming applications pass their own build and rendered QA.

### Base UI release boundary

Version 0.6.1 publishes the already-reviewed Base UI 1.9.0 source from maintenance PR #29. The tsc build preserves external imports (including @base-ui/react/combobox); it does not embed Base UI 1.7.0. React, React DOM and Leaflet peer ranges remain unchanged. Applications must install the new package, not override a real embedded implementation.

Development and packed verification constrain Babel runtime to qualified 8.0.5 under Base UI React and utils; both upstream ranges accept it. npm overrides are root-only: consumers own the same scoped runtime constraint in their actual lockfile. This avoids opportunistically installing younger 8.1.0 without imposing a global runtime override. No application CSS, map API or publication workflow is changed.
