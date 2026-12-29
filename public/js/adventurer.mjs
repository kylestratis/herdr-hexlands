// The villagers: a body from the pack (bodies.mjs), its routine and the disc it stands on.
import * as THREE from "three";
import { loadBody } from "./bodies.mjs";
import { pick, STATE_COLORS } from "./status.mjs";
import { actionFor, planRoutine, interruptible } from "./routine.mjs";

const SPEED = 3.2; // units per second
const VARIANT_TIME = 4; // seconds between the variants of a loop
// Distance at which the walk considers the post reached and snaps onto it.
// A little more than one frame of advance at 60 fps (3.2 · 0.016 = 0.051), so the
// final snap is imperceptible.
const ARRIVAL_TOLERANCE = 0.05;

/** The characters of a villagers pack, dressed for `climate`: [{ makeBody, clips }]. */
export function loadVillagers({ clips, characters }, climate) {
  return Promise.all(characters.map(async (character) => ({
    makeBody: await loadBody(character, climate),
    clips: character.clips ?? clips,
  })));
}

const DISC = new THREE.CircleGeometry(0.52, 28).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
const DISC_MATERIALS = Object.fromEntries(
  Object.entries(STATE_COLORS).map(([state, color]) => [
    state, new THREE.MeshBasicMaterial({ color }),
  ]),
);

/** The villager of a pane, one of `villagers` (loadVillagers). */
export function createAdventurer(paneId, villagers) {
  const group = new THREE.Group();
  const { makeBody, clips } = pick(villagers, paneId);
  const body = makeBody?.() ?? null;
  if (body) group.add(body.object);

  const disc = new THREE.Mesh(DISC);
  group.add(disc);

  function showState(status) {
    disc.material = DISC_MATERIALS[status] ?? disc.material;
    disc.visible = status in DISC_MATERIALS;
    body?.setDimmed(status === "unknown");
  }

  let currentStatus = null;

  // --- routine step machine ---
  let currentAnchor = null;
  let steps = [];
  let index = 0;
  let pending = null; // {status, resolve} waiting for an interruptible step
  let timeInStep = 0;
  let target = null;
  let resolveAnchor = null;
  let variant = 0;

  function currentStep() {
    return steps[index] ?? null;
  }

  function startStep() {
    const p = currentStep();
    timeInStep = 0;
    if (!p) return;

    if (p.kind === "walk") {
      target = resolveAnchor(p.anchor);
      body?.play(p.clip, true);
    } else if (p.kind === "turn") {
      target = null;
    } else if (p.kind === "loop") {
      target = null;
      currentAnchor = p.anchor ?? currentAnchor;
      body?.play(p.clip, true);
    } else {
      // enter and exit play once and freeze the final pose
      target = null;
      body?.play(p.clip, false);
    }
  }

  function advance() {
    index++;
    if (index >= steps.length) {
      index = steps.length - 1; // stays on the last step (always a loop)
      return;
    }
    startStep();
  }

  /**
   * Applies a new status. `resolve` translates an anchor name into its post:
   * `{ pos: world Vector3, turn: rotation.y }`.
   * If the character is in the middle of a transition, the change waits.
   *
   * It detects on its own when `resolve` started pointing somewhere else (the normal
   * case is a pane that changed tab and therefore got a new region) by comparing,
   * for the anchor the character already knows, what the new resolver returns
   * against what the old one returned. It does not depend on `status` having
   * changed: the pane may stay `idle` and still need to walk to another region's
   * campfire. Comparing by the resolver (instead of the caller telling us "the
   * region changed") keeps the contract local to this function: it doesn't need to
   * know *why* the position changed, only that it did.
   */
  function applyStatus(status, resolve) {
    const reference = currentStep()?.anchor ?? currentAnchor;
    const regionChanged =
      reference != null &&
      resolveAnchor != null &&
      // Compares only the POSITION: the resolver returns { pos, turn } ever since
      // the posts became drawn, and it is the position that says whether the region
      // moved — the turn of the same post is the same in every region.
      !resolve(reference).pos.equals(resolveAnchor(reference).pos);
    apply(status, resolve, regionChanged);
  }

  // The core of applyStatus, split out so the pending step (see below) can reapply
  // exactly the same "did the region change?" decision that was taken when the
  // original change arrived — recomputing it here would no longer give the right
  // answer, because by then `resolveAnchor` has already been swapped.
  function apply(status, resolve, forceWalk) {
    resolveAnchor = resolve;
    showState(status);
    if (status === currentStatus && !forceWalk) return;

    const step = currentStep();
    if (step && !interruptible(step.kind)) {
      pending = { status, resolve, forceWalk };
      return;
    }

    pending = null;
    // `forceWalk` forces a walk step even if the destination anchor has the SAME
    // NAME as where the character is (e.g. "training" in the old region and
    // "training" in the new one) — the names matching doesn't mean the position is
    // the same.
    const startingAnchor = forceWalk ? null : currentAnchor;
    steps = planRoutine({ from: currentStatus, to: status, atAnchor: startingAnchor, clips });
    currentStatus = status;
    index = 0;
    startStep();
  }

  function update(dt, t) {
    body?.update(dt);
    timeInStep += dt;

    const p = currentStep();
    if (!p) return;

    if (p.kind === "walk") {
      if (!target) {
        advance();
        return;
      }
      const dx = target.pos.x - group.position.x;
      const dz = target.pos.z - group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < ARRIVAL_TOLERANCE) {
        // Snaps onto the post, leaving no remainder: the post is the position
        // slot.mjs drew and node --test checked. Since `step` is
        // capped by `dist`, the walk never overshoots the target: this tolerance
        // only avoids floating-point jitter on the last frame.
        group.position.copy(target.pos);
        advance();
        return;
      }
      const step = Math.min(SPEED * dt, dist);
      group.position.x += (dx / dist) * step;
      group.position.z += (dz / dist) * step;
      group.rotation.y = Math.atan2(dx, dz);
    } else if (p.kind === "turn") {
      // The turn comes from the post, not from the arrival direction: it is what
      // guarantees that whoever trains stands in PROFILE to whoever looks at the
      // continent, and that whoever sits at the table looks at the table. See POSTS
      // in slot.mjs.
      group.rotation.y = resolveAnchor(p.anchor).turn;
      advance();
    } else if (p.kind === "enter" || p.kind === "exit") {
      // the transition is over when the action reached the end of the clip
      if (body?.finished() ?? true) {
        advance();
        if (pending) {
          const { status, resolve, forceWalk } = pending;
          pending = null;
          apply(status, resolve, forceWalk);
        }
      }
    } else if (p.kind === "loop") {
      // alternates between the variants so it doesn't look like a stuck GIF
      const { loop } = actionFor(currentStatus, clips);
      if (loop.length > 1 && timeInStep > VARIANT_TIME) {
        timeInStep = 0;
        variant++;
        body?.play(loop[variant % loop.length], true);
      }
    }
  }

  return { group, applyStatus, update, dispose: () => body?.dispose() };
}
