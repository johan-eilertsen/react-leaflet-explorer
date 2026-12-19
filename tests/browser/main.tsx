import { useState, version } from "react";
import { createRoot } from "react-dom/client";
import { MapExplorer, type MapExplorerFeature } from "react-leaflet-explorer";
import "react-leaflet-explorer/styles.css";
import { Button } from "./node_modules/react-leaflet-explorer/dist/components/ui/button.js";
import "./fixture.css";

const route: MapExplorerFeature = {
  type: "Feature",
  properties: { id: "route", label: "Test route", type: "route" },
  geometry: { type: "LineString", coordinates: [[0, 0], [0.02, 0]] },
};
const area: MapExplorerFeature = {
  type: "Feature",
  properties: { id: "area", label: "Test area", type: "area", typeLabel: "Areas", searchText: "survey", description: "<b>Plain text</b>" },
  geometry: { type: "Polygon", coordinates: [[[0, 0.01], [0.004, 0.01], [0.004, 0.014], [0, 0.014], [0, 0.01]]] },
};
const features: MapExplorerFeature[] = [route, area, {
  ...area,
  geometry: { type: "Polygon", coordinates: [[[0.01, 0.01], [0.014, 0.01], [0.014, 0.014], [0.01, 0.014], [0.01, 0.01]]] },
}, {
  type: "Feature",
  properties: { id: "point", label: "Test point", type: "point", typeLabel: "Points", searchText: "survey" },
  geometry: { type: "Point", coordinates: [0.01, 0.006] },
}];
const params = new URLSearchParams(location.search);
const browse = params.has("browse");
const labelExample = "<b>Route label</b>";
const labelFeatures = [{ ...route, properties: { ...route.properties, label: labelExample } }];
const mapLabel = () => labelExample;
const browseFeatures = [{ ...route, properties: { ...route.properties, label: "" } }];
const pathOptions = () => ({ weight: 2.5, color: "var(--map-explorer-line)" });
const consumerSizing = { style: { height: 480, width: "100%", maxWidth: 800 } };
const manyFeatures = Array.from({ length: 24 }, (_, index): MapExplorerFeature => ({
  ...route,
  properties: { ...route.properties, id: `route-${index}`, label: `Test route ${index + 1}` },
}));
const scenarios = params.has("empty") ? [] : browse ? browseFeatures : params.has("labels") ? labelFeatures
  : params.has("many") ? manyFeatures : features;
document.documentElement.dataset.reactVersion = version;

const tree: MapExplorerFeature = {
  type: "Feature",
  properties: { id: "tree", label: "Test tree", type: "tree", typeLabel: "Trees" },
  geometry: { type: "Point", coordinates: [0, 0.001] },
};
const bench: MapExplorerFeature = {
  type: "Feature",
  properties: { id: "bench", label: "Test bench", type: "bench", typeLabel: "Benches" },
  geometry: { type: "Point", coordinates: [0.001, 0] },
};
const explicitFilters = [{ value: "tree", label: "Trees" }, { value: "bench", label: "Benches" }];

function UpdatingFixture() {
  const [features, setFeatures] = useState([tree, bench]);
  const [selection, setSelection] = useState<string | null>(null);
  const [events, setEvents] = useState<(string | null)[]>([]);
  return <>
    <Button type="button" onClick={() => setFeatures([{
      ...tree, properties: { ...tree.properties, label: "Renamed tree" },
    }, bench])}>Rename tree</Button>
    <Button type="button" onClick={() => { setFeatures([bench]); setSelection(null); }}>Remove tree</Button>
    <output aria-label="Selection events">{JSON.stringify(events)}</output>
    <MapExplorer
      features={features}
      filters={params.has("explicit-types") ? explicitFilters : undefined}
      selectedId={selection}
      onSelect={(id) => { setSelection(id); setEvents((prior) => [...prior, id]); }}
      ariaLabel="Test map"
      className="fixture-map"
      tileUrl="/tiles/{z}/{x}/{y}.png"
      attribution="Test fixture"
      {...consumerSizing}
    />
  </>;
}

function Fixture() {
  const [mounted, setMounted] = useState(true);
  const [selection, setSelection] = useState<string | null>(params.has("unknown-selection") ? "missing" : null);
  const [calls, setCalls] = useState(0);
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  return <>
    <Button type="button" onClick={() => { setMounted(!mounted); setSelection(null); }}>Toggle map</Button>
    <Button type="button" onClick={() => setSelection(null)}>Clear selection</Button>
    <p role="status">{selection ?? "Nothing selected"}; callbacks: {calls}</p>
    {params.has("viewport") && <output aria-label="Visible IDs">{[...visibleIds].sort().join(", ")}</output>}
    {mounted && <MapExplorer
      features={scenarios}
      ariaLabel="Test map"
      className="fixture-map"
      mode={browse ? "browse" : undefined}
      tileUrl="/tiles/{z}/{x}/{y}.png"
      attribution="Test fixture"
      lineHitAreaWidth={params.has("narrow-hit") ? 4 : 16}
      pathOptions={pathOptions}
      selectedId={selection}
      mapLabel={params.has("labels") ? mapLabel : undefined}
      onViewportChange={params.has("viewport") ? setVisibleIds : undefined}
      onSelect={(id) => { setSelection(id); setCalls((count) => count + 1); }}
      {...consumerSizing}
    />}
  </>;
}

createRoot(document.getElementById("root")!).render(params.has("update-data") ? <UpdatingFixture /> : <Fixture />);
