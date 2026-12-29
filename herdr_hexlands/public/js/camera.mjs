// Isometric orthographic camera: free zoom and pan, rotation in 90° steps.
import * as THREE from "three";
import { settings } from "./settings.mjs";
import { dragOffset, keyboardOffset, PAN_KEYS } from "./pan.mjs";
import { INITIAL_CAMERA_QUARTER } from "./slot-format.mjs";
import { fitView } from "./view.mjs";

// The true isometric (see view.mjs). Do not swap it for (1, √2, 1): that vector
// gives a 45° elevation.
const BASE_DIRECTION = new THREE.Vector3(1, 1, 1).normalize();
const DISTANCE = 120;
export const CLICK_SLACK = 6; // pixels a click may move before it is a drag
const UP = new THREE.Vector3(0, 1, 0);

/** `insets()` returns the pixels the HUD covers: { top, bottom }. */
export function createIsoCamera(domElement, insets) {
  let height = 40; // half of the visible height, in world units
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 600);
  const target = new THREE.Vector3(0, 0, 0);

  // Q/E rotate from here, and `update` normalizes `quarter` back to [0,3] with no
  // visual jump.
  let quarter = INITIAL_CAMERA_QUARTER; // how many 90° steps have been taken
  let currentAngle = (quarter * Math.PI) / 2;
  let desiredAngle = currentAngle;

  let glide = null; // { point, height } the camera is moving to
  // The overview: while `overview` is on, the camera keeps every camp in view.
  let camps = []; // [{ x, z }]
  let overview = true;

  function apply() {
    const dir = BASE_DIRECTION.clone().applyAxisAngle(UP, currentAngle);
    camera.position.copy(target).addScaledVector(dir, DISTANCE);
    camera.lookAt(target);
  }

  function adjustFrustum() {
    const a = window.innerWidth / window.innerHeight;
    camera.left = -height * a;
    camera.right = height * a;
    camera.top = height;
    camera.bottom = -height;
    camera.updateProjectionMatrix();
  }

  /** Any pan or zoom by the user takes the camera out of the overview. */
  function takeControl() {
    glide = null;
    overview = false;
  }

  function fit() {
    if (!camps.length) return;
    const size = { width: window.innerWidth, height: window.innerHeight };
    const view = fitView(camps, desiredAngle, size, insets());
    glide = { point: new THREE.Vector3(view.x, 0, view.z), height: view.halfHeight };
  }

  /** Tells the camera where the camps are; `[{ x, z }]`, in world units. */
  function setCamps(points) {
    const first = camps.length === 0;
    camps = points;
    if (!overview) return;
    fit();
    if (!first || !glide) return;
    target.copy(glide.point);
    height = glide.height;
    glide = null;
    adjustFrustum();
    apply();
  }

  function showAll() {
    overview = true;
    fit();
  }

  // --- user input ---
  let last = null; // where the pressed pointer was
  let dragging = false; // past the distance that still counts as a click
  const pressedKeys = new Set();

  // The two axes of the ground plane the pan happens on. "left" is
  // cross(up, forward), which points to the camera's left and not to its right —
  // the name matters for whoever touches the sign later.
  function move(offset) {
    const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const left = new THREE.Vector3().crossVectors(UP, forward);
    target.addScaledVector(left, offset.left).addScaledVector(forward, offset.forward);
    apply();
  }

  domElement.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.button !== 1) return;
    last = [e.clientX, e.clientY];
    dragging = false;
  });

  window.addEventListener("pointermove", (e) => {
    if (!last) return;
    const dx = e.clientX - last[0];
    const dy = e.clientY - last[1];
    dragging ||= Math.hypot(dx, dy) > CLICK_SLACK;
    if (!dragging) return;
    takeControl();
    last = [e.clientX, e.clientY];
    move(dragOffset(dx, dy, (height * 2) / window.innerHeight, settings.get("dragGrabsMap")));
  });

  window.addEventListener("pointerup", () => { last = null; });

  domElement.addEventListener("wheel", (e) => {
    e.preventDefault();
    takeControl();
    // The setting changes how much each step magnifies: 1.12 per step is the usual
    // factor, and the multiplier pushes it away from or toward 1 without inverting
    // the direction (that is why it changes the exponent, not the factor).
    const step = Math.pow(1.12, settings.get("zoomSpeed"));
    height = Math.min(120, Math.max(4, height * (e.deltaY > 0 ? step : 1 / step)));
    adjustFrustum();
  }, { passive: false });

  window.addEventListener("keydown", (e) => {
    if (!isMapKey(e)) return;
    const key = e.key.toLowerCase();
    if (key === "q") rotate(-1);
    if (key === "e") rotate(1);
    if (PAN_KEYS.has(key)) pressedKeys.add(key);
  });
  window.addEventListener("keyup", (e) => pressedKeys.delete(e.key.toLowerCase()));
  // Losing window focus with a key held down would leave the camera sliding
  // forever: the keyup happens elsewhere and never reaches here.
  window.addEventListener("blur", () => pressedKeys.clear());
  window.addEventListener("resize", () => {
    adjustFrustum();
    if (overview) fit();
  });

  function rotate(steps) {
    quarter += steps;
    desiredAngle = (quarter * Math.PI) / 2;
    if (overview) fit();
  }

  // Moves smoothly over `point`, zooming in to at most `maxHeight`. Any drag,
  // wheel or pan key takes control back.
  function glideTo(point, maxHeight) {
    overview = false;
    glide = { point: point.clone().setY(0), height: Math.min(height, maxHeight) };
  }

  function update(dt) {
    if (pressedKeys.size) {
      takeControl();
      // Proportional to the zoom, for the same reason the drag is: when zoomed out
      // one step of screen is worth much more world. At factor 1×, crossing the
      // visible height takes ~1.5 s.
      const perSecond = ((height * 2) / 1.5) * settings.get("panSpeed");
      move(keyboardOffset(pressedKeys, dt, perSecond));
    }

    if (glide) {
      const k = Math.min(1, dt * 6);
      target.lerp(glide.point, k);
      height += (glide.height - height) * k;
      if (target.distanceTo(glide.point) < 0.01 && Math.abs(height - glide.height) < 0.01) {
        glide = null;
      }
      adjustFrustum();
      apply();
    }

    if (Math.abs(desiredAngle - currentAngle) > 0.001) {
      // exponential interpolation: fast at the start, smooth at the end
      currentAngle += (desiredAngle - currentAngle) * Math.min(1, dt * 8);
      apply();
    } else {
      // At rest: safe to fold `quarter` back into [0,3] now, because currentAngle
      // and desiredAngle already coincide (mod 2π gives the same direction) — there
      // is no visual jump. It prevents both from growing without bound if the user
      // keeps rotating the same way.
      const normalizedQuarter = ((quarter % 4) + 4) % 4;
      if (normalizedQuarter !== quarter) {
        quarter = normalizedQuarter;
        currentAngle = desiredAngle = (quarter * Math.PI) / 2;
      }
    }
  }

  apply();
  adjustFrustum();

  return { camera, update, rotate, setCamps, showAll, glideTo };
}

/**
 * Whether a keydown is a command for the map. A key typed into a field of the
 * settings panel is not, and neither is a shortcut with a modifier: ⌘E must not
 * rotate the world, and macOS never delivers the keyup of ⌘+letter.
 */
export function isMapKey(e) {
  const typing = e.target.matches?.("select, input[type=number]");
  return !typing && !e.ctrlKey && !e.metaKey && !e.altKey;
}
