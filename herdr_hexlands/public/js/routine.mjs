// Routine machine: decides where the character goes and what it does there.
// Pure — the three.js layer merely executes the steps this module produces.

// Anchor names resolved by region.mjs into world positions.
export const ANCHORS = {
  working: "training",
  idle: "campfire",
  done: "table",
  blocked: "alarm",
  unknown: "gate",
};

export function anchorFor(status) {
  return ANCHORS[status] ?? ANCHORS.unknown;
}

/**
 * What a character does in a status: { enter?, loop: [clip, ...], exit? }. `clips` comes
 * from the villagers pack; whatever it leaves out looks like `unknown`.
 */
export function actionFor(status, clips) {
  return clips[status] ?? clips.unknown;
}

/**
 * Builds the sequence of steps that takes the character from status `from` to `to`.
 * `atAnchor` is the anchor it is standing on right now (null if it was just born).
 */
export function planRoutine({ from, to, atAnchor, clips }) {
  const steps = [];
  const target = anchorFor(to);
  const arrival = actionFor(to, clips);

  if (from) {
    const exit = actionFor(from, clips).exit;
    if (exit) steps.push({ kind: "exit", clip: exit });
  }

  if (atAnchor !== target) {
    steps.push({ kind: "walk", clip: clips.walk, anchor: target });
    steps.push({ kind: "turn", anchor: target });
  }

  if (arrival.enter) steps.push({ kind: "enter", clip: arrival.enter });
  steps.push({ kind: "loop", clip: arrival.loop[0], anchor: target });

  return steps;
}

// A status change waits for a transition to finish, so the animation is not cut
// in the middle. Loop and walking can be swapped right away.
export function interruptible(kind) {
  return kind === "loop" || kind === "walk" || kind === "turn";
}
