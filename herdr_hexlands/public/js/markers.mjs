// Status markers: one icon above each villager, at a constant size on screen so the
// state reads at any zoom. DOM for the same reason as the labels (hud-labels.mjs).
//
// They let every pointer event through to the canvas; `markerAt` tells main.mjs
// which one is under the pointer, so clicking a marker selects its villager.
import * as THREE from "three";
import { toScreen } from "./hud-labels.mjs";
import { STATES } from "./status.mjs";
import { markerHeight, MARKER_SIZES, topMarkerAt } from "./marker-layout.mjs";

const SVG = "http://www.w3.org/2000/svg";

/** The icon of a state, drawn by a <symbol> in index.html. */
export function stateIcon(state) {
  const svg = document.createElementNS(SVG, "svg");
  svg.append(document.createElementNS(SVG, "use"));
  setIcon(svg, state);
  return svg;
}

function setIcon(svg, state) {
  svg.setAttribute("class", `icon ${state}`);
  svg.firstChild.setAttribute("href", `#icon-${state}`);
}

const container = document.getElementById("markers");
const live = new Set();
const tip = new THREE.Vector3();

/** The marker follows `body`, the villager's Object3D. */
export function createMarker(id, body) {
  const el = stateIcon("unknown");
  container.append(el);
  const marker = { id, body, el, state: null, x: NaN, y: NaN, size: 0, order: 0 };
  live.add(marker);
  return {
    setState(state) {
      if (state === marker.state) return;
      marker.state = state;
      setIcon(el, state);
      marker.size = MARKER_SIZES[state];
      el.style.width = el.style.height = `${marker.size}px`;
      // The most urgent marker is drawn on top, and is the one a click picks.
      marker.order = STATES.length - STATES.indexOf(state);
      el.style.zIndex = marker.order;
    },
    dispose() {
      live.delete(marker);
      el.remove();
    },
  };
}

export function updateMarkers(camera) {
  for (const m of live) {
    tip.copy(m.body.position);
    tip.y += markerHeight(m.state);
    const { x, y } = toScreen(tip, camera);
    if (Math.abs(x - m.x) < 0.1 && Math.abs(y - m.y) < 0.1) continue;
    m.x = x;
    m.y = y;
    m.el.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
  }
}

/** The id of the villager whose marker covers this window pixel, or null. */
export function markerAt(x, y) {
  return topMarkerAt(live, x, y);
}
