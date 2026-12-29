// Region labels in DOM, anchored to a world position.
//
// They used to be THREE.Sprite with scale in WORLD units, so they grew along
// with the zoom and, up close, covered the very region they were meant to
// identify. In DOM the size is in pixels: constant at any zoom, crisp text (a
// sprite is a fixed-resolution texture) and the font size becomes a real setting.
//
// The price, accepted by design: HUD is not occluded. The label of a region
// behind a mountain shows up on top of it.
import * as THREE from "three";
import { settings } from "./settings.mjs";

const live = new Set();
const projected = new THREE.Vector3();

function applyFontSize(el) {
  el.style.fontSize = `${settings.get("fontSize")}px`;
}

settings.onChange((key) => {
  if (key !== "fontSize") return;
  for (const l of live) applyFontSize(l.el);
});

export function createLabel(text) {
  const el = document.createElement("div");
  el.className = "label";
  el.textContent = text;      // never raw HTML: the text comes from Herdr
  el.style.display = "none";
  applyFontSize(el);
  document.body.append(el);

  const label = { el, anchor: null, visible: false };
  live.add(label);

  return {
    setText(t) { el.textContent = t; },
    setAnchor(vec3) { label.anchor = vec3; },
    setVisible(b) {
      label.visible = !!b;
      if (!label.visible) el.style.display = "none";
    },
    dispose() {
      live.delete(label);
      el.remove();
    },
  };
}

/** Window pixels of a world position. Every point is in front of the camera. */
export function toScreen(position, camera) {
  projected.copy(position).project(camera);
  return {
    x: ((projected.x + 1) / 2) * window.innerWidth,
    y: ((1 - projected.y) / 2) * window.innerHeight,
  };
}

export function updateLabels(camera) {
  for (const l of live) {
    if (!l.visible || !l.anchor) continue;
    const { x, y } = toScreen(l.anchor, camera);
    l.el.style.display = "block";
    l.el.style.left = `${x}px`;
    l.el.style.top = `${y}px`;
  }
}
