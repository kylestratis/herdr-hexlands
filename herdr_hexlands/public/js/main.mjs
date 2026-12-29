import * as THREE from "three";
import { fitShadows, renderer, scene, setSky } from "./scene.mjs";
import { createIsoCamera, isMapKey, CLICK_SLACK } from "./camera.mjs";
import { kingdomColorFor, STATES } from "./status.mjs";
import { createWaitingCycle } from "./next-waiting.mjs";
import { assignSlots, slotsOfWorkspace } from "./world.mjs";
import { campSites, generateLandscape, landscapeSize } from "./landscape.mjs";
import { loadCamps, saveCamps } from "./camp-store.mjs";
import { anchorPosition, buildLand, loadBiome } from "./terrain.mjs";
import { createRegion, loadVillage, anchorPost } from "./region.mjs";
import { createAdventurer, loadVillagers } from "./adventurer.mjs";
import { BIOMES, VILLAGERS, VILLAGES } from "./packs/index.mjs";
import { createMarker, markerAt, stateIcon, updateMarkers } from "./markers.mjs";
import { startPolling } from "./state.mjs";
import { settings, storage } from "./settings.mjs";
import { updateLabels } from "./hud-labels.mjs";
import { POSTS_PER_ANCHOR } from "./slot-format.mjs";
import "./panel.mjs";

const elTop = document.getElementById("top");
const elError = document.getElementById("err");
const elLoading = document.getElementById("loading");
const elTip = document.getElementById("tip");

const cam = createIsoCamera(renderer.domElement, () => ({
  top: elTop.offsetTop + elTop.offsetHeight, bottom: 12,
}));
const camera = cam.camera;

let land = null; // the ground, built for `land.size` camps
const regions = new Map(); // slot_id -> { region, label, alert }
const dwellers = new Map(); // pane_id -> { pane, adv, marker, slotId }
let assignedSites = loadCamps(storage, settings.get("landscape")); // slot_id -> index in campSites
const postsPerWorkspace = new Map(); // workspace_id -> Map<pane_id, global index>

// The selected pane id. The details are rebuilt from the latest state on every
// update, so an open panel never shows an old status.
let selected = null;
let hoveredRegion = null;

// What the map is made of: the chosen packs, loaded. Each is loaded the first time it is
// chosen and kept.
let look = null;
const loaded = new Map(); // what it is -> promise
function once(id, load) {
  if (!loaded.has(id)) loaded.set(id, load());
  return loaded.get(id);
}

async function chosenLook() {
  const [biomeName, villageName] = [settings.get("biome"), settings.get("village")];
  const biome = BIOMES[biomeName];
  const village = VILLAGES[villageName];
  const { climate } = biome;
  const [land, camps, villagers] = await Promise.all([
    once(`biome ${biomeName}`, () => loadBiome(biome)),
    once(`village ${villageName}`, () => loadVillage(village)),
    once(`villagers ${village.villagers} ${climate}`,
      () => loadVillagers(VILLAGERS[village.villagers], climate)),
  ]);
  return { biomeName, villageName, biome, land, camps, villagers };
}

look = await chosenLook();
setSky(look.biome);
elLoading.style.display = "none";

async function changeLook() {
  const next = await chosenLook();
  // Another choice may have been made while this one loaded.
  if (next.biomeName !== settings.get("biome") || next.villageName !== settings.get("village")) return;
  rebuild(() => {
    look = next;
    setSky(look.biome);
  });
}

// workspaces -> camps: one or more slots per workspace, one every 4 panes. The tab
// has no place on the map: it survives in the details panel.
function campsOf(workspaces) {
  const camps = [];
  for (const w of workspaces) {
    // stable order: tab number, then the order of the pane within the tab. It is
    // what makes an adventurer's post not depend on the order Herdr's CLI returned
    // the tabs this time.
    const panes = [];
    for (const t of [...(w.tabs ?? [])].sort((a, b) => (a.number ?? 0) - (b.number ?? 0))) {
      for (const p of t.panes ?? []) panes.push({ ...p, tab_label: t.label });
    }

    const previous = postsPerWorkspace.get(w.workspace_id) ?? new Map();
    const ofWorkspace = slotsOfWorkspace(w.workspace_id, panes, previous);
    postsPerWorkspace.set(
      w.workspace_id,
      new Map(ofWorkspace.flatMap((s) =>
        s.panes.map((m) => [m.pane.pane_id, s.order * POSTS_PER_ANCHOR + m.post]),
      )),
    );

    const name = `${w.number ?? "?"}:${w.label ?? w.workspace_id}`;
    for (const s of ofWorkspace) {
      camps.push({
        id: s.slot_id,
        group: s.workspace_id,
        // the main slot carries the plain name; the extra ones say they are extra
        label: s.order === 0 ? name : `${name} (${s.order + 1})`,
        dwellers: s.panes,
      });
    }
  }

  // workspaces that disappeared stop holding posts
  const alive = new Set(workspaces.map((w) => w.workspace_id));
  for (const id of [...postsPerWorkspace.keys()]) {
    if (!alive.has(id)) postsPerWorkspace.delete(id);
  }
  return camps;
}

function removeRegion(id) {
  const { region } = regions.get(id);
  scene.remove(region.group);
  region.dispose();
  regions.delete(id);
}

function removeDweller(id) {
  const { adv, marker } = dwellers.get(id);
  scene.remove(adv.group);
  adv.dispose();
  marker.dispose();
  dwellers.delete(id);
}

function removeLand() {
  scene.remove(land.group);
  land.dispose();
  land = null;
}

/**
 * Gives every camp a site and makes sure there is land under it. The land only grows
 * while the page is open; the camps on it do not move when it does.
 */
function settle(camps) {
  const seed = settings.get("landscape");
  const highest = Math.max(-1, ...camps.map((c) => assignedSites.get(c.id) ?? -1));
  const sites = campSites(seed, Math.max(highest + 1, camps.length));
  assignedSites = assignSlots(camps, assignedSites, sites);
  saveCamps(storage, seed, assignedSites);

  const size = landscapeSize(Math.max(0, ...assignedSites.values()) + 1);
  if (!land || land.size < size) {
    if (land) removeLand();
    land = { size, ...buildLand(generateLandscape(seed, size, look.biome), look.biome, look.land) };
    scene.add(land.group);
    fitShadows(land.radius);
  }
  return sites;
}

let state = null; // the latest one herdr gave

function reconcile(latest) {
  state = latest;
  const camps = campsOf(state.workspaces);
  const sites = settle(camps);

  const aliveCamps = new Set(camps.map((c) => c.id));
  for (const id of [...regions.keys()]) if (!aliveCamps.has(id)) removeRegion(id);

  const present = new Set();
  for (const camp of camps) {
    const reg = regions.get(camp.id) ?? addRegion(camp, sites[assignedSites.get(camp.id)]);
    if (reg.label !== camp.label) {
      reg.region.setLabel(camp.label);
      reg.label = camp.label;
    }
    reg.alert = ["blocked", "done"].find(
      (state) => camp.dwellers.some((d) => d.pane.agent_status === state),
    ) ?? null;
    reg.region.setAlert(reg.alert);

    for (const { pane, post } of camp.dwellers) {
      present.add(pane.pane_id);
      // Passing a new resolver is enough when the villager's camp changed:
      // `applyStatus` compares where it leads with where the previous one led.
      const resolve = (name) => anchorPost(reg.region, name, post);
      const dweller = dwellers.get(pane.pane_id) ?? addDweller(pane, resolve("gate").pos);
      dweller.pane = pane;
      dweller.slotId = camp.id;
      dweller.adv.applyStatus(pane.agent_status, resolve);
      dweller.marker.setState(pane.agent_status);
    }
  }
  for (const id of [...dwellers.keys()]) if (!present.has(id)) removeDweller(id);

  cam.setCamps([...regions.values()].map(({ region }) => region.group.position));
  if (selected !== null && !dwellers.has(selected)) selected = null;
  showDetails();
  updateVillagerButton();
  updateLabelVisibility();
  updateLegend(new Set(camps.map((c) => c.group)).size);
}

function addRegion({ id, group, label }, { q, r }) {
  const region = createRegion({
    village: look.camps,
    kingdomId: group,
    label,
    // From the site of the workspace's first camp: stable, and shared by its camps.
    color: kingdomColorFor(assignedSites.get(`${group}#0`)),
    position: anchorPosition(q, r),
  });
  scene.add(region.group);
  const reg = { region, label, alert: null };
  regions.set(id, reg);
  return reg;
}

function addDweller(pane, birthplace) {
  const adv = createAdventurer(pane.pane_id, look.villagers);
  adv.group.position.copy(birthplace);
  scene.add(adv.group);
  const dweller = { pane, adv, marker: createMarker(pane.pane_id, adv.group), slotId: null };
  dwellers.set(pane.pane_id, dweller);
  return dweller;
}

/** Tears the map down, lets `change` replace what it is made of, and builds it again. */
function rebuild(change) {
  for (const id of [...regions.keys()]) removeRegion(id);
  for (const id of [...dwellers.keys()]) removeDweller(id);
  if (land) removeLand();
  change();
  if (state) reconcile(state);
}

// A camp shows its name while somebody in it needs the user, when one of its
// villagers is selected and when the pointer is over it or over one of them.
function updateLabelVisibility() {
  const always = settings.get("alwaysShowLabels");
  const chosen = dwellers.get(selected)?.slotId;
  for (const [id, reg] of regions) {
    reg.region.setLabelVisible(
      always || reg.alert !== null || id === chosen || id === hoveredRegion,
    );
  }
}

// --- legend: the icons of the map with how many villagers are in each state ---
const elSummary = document.getElementById("summary");
const counters = new Map(STATES.map((state) => {
  const count = document.createElement("b");
  const item = document.createElement("li");
  item.append(stateIcon(state), count, ` ${state}`);
  document.getElementById("legend").append(item);
  return [state, { item, count }];
}));

function updateLegend(workspaceCount) {
  const plural = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  elSummary.textContent = `${plural(workspaceCount, "workspace")} · ${plural(dwellers.size, "session")}`;
  const statuses = [...dwellers.values()].map((d) => d.pane.agent_status);
  for (const [state, { item, count }] of counters) {
    const n = statuses.filter((s) => s === state).length;
    count.textContent = n;
    item.classList.toggle("none", n === 0);
  }
}

document.getElementById("rotate-left").addEventListener("click", () => cam.rotate(-1));
document.getElementById("rotate-right").addEventListener("click", () => cam.rotate(1));
document.getElementById("show-all").addEventListener("click", cam.showAll);

// The hover tooltip uses the same font as the labels: they are the same class of
// information and reading the two at different sizes looks odd.
function applyTipFont() {
  elTip.style.fontSize = `${settings.get("fontSize")}px`;
}
applyTipFont();

settings.onChange((key) => {
  if (key === "alwaysShowLabels") updateLabelVisibility();
  if (key === "fontSize") applyTipFont();
  if (key === "biome" || key === "village") changeLook();
  if (key === "landscape") {
    rebuild(() => { assignedSites = new Map(); });
    cam.showAll();
  }
});

// --- selection ---
const CLOSE_UP = 7; // half-height of the view when the camera goes to one session

const elInfo = document.getElementById("info");
const elDetails = document.getElementById("details");
const elOpen = document.getElementById("open-session");
const elOpenError = document.getElementById("open-error");
const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.56, 0.72, 32).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffe14d, depthTest: false, transparent: true }),
);
ring.visible = false;
scene.add(ring);

function updateRing() {
  const d = dwellers.get(selected);
  ring.visible = d !== undefined;
  if (!d) return;
  ring.position.copy(d.adv.group.position);
  ring.position.y += 0.03;
  ring.scale.setScalar(1 + Math.sin(time * 5) * 0.12);
}

function select(paneId) {
  if (paneId !== selected) elOpenError.textContent = "";
  selected = paneId;
  showDetails();
  updateLabelVisibility();
}

// Built node by node, always through textContent and never through raw HTML: the
// terminal's title is controllable by any process running inside the pane.
function showDetails() {
  const d = dwellers.get(selected);
  elInfo.style.display = d ? "block" : "none";
  if (!d) return;
  const p = d.pane;
  const title = document.createElement("b");
  title.textContent = p.title || p.pane_id;
  const lines = [
    `${p.agent_status} · ${p.agent}`,
    `workspace ${regions.get(d.slotId).label}`,
    `tab ${p.tab_label} · pane ${p.pane_id}`,
    p.cwd,
  ].map((text) => {
    const line = document.createElement("div");
    line.textContent = text;
    return line;
  });
  elDetails.replaceChildren(title, ...lines);
}

// --- open the selected session in herdr ---
async function openSelected() {
  const d = dwellers.get(selected);
  if (!d || elOpen.disabled) return;
  const paneId = selected;
  let error = "";
  elOpen.disabled = true;
  try {
    const target = `../api/focus/${encodeURIComponent(d.pane.terminal_id)}`;
    const res = await fetch(new URL(target, import.meta.url), { method: "POST" });
    if (res.status === 404) error = "This session is gone.";
    else if (!res.ok) error = "herdr could not switch to this session.";
  } catch {
    error = "The map's server did not answer.";
  }
  elOpen.disabled = false;
  if (selected === paneId) elOpenError.textContent = error;
}

elOpen.addEventListener("click", openSelected);
// The first click of the pair has already selected the villager under the pointer.
renderer.domElement.addEventListener("dblclick", openSelected);

// --- idle villager: the next session that waits for attention ---
const WAITING = ["blocked", "done", "idle"];
const elVillager = document.getElementById("idle-villager");
const cycle = createWaitingCycle(WAITING);
const sessions = () =>
  [...dwellers].map(([id, d]) => ({ id, status: d.pane.agent_status }));

function updateVillagerButton() {
  const current = sessions();
  cycle.observe(current);
  const count = current.filter((s) => WAITING.includes(s.status)).length;
  elVillager.disabled = count === 0;
  elVillager.textContent = `Idle villager (${count})`;
}

function nextVillager() {
  const id = cycle.next(sessions());
  if (id === null) return;
  select(id);
  cam.glideTo(dwellers.get(id).adv.group.position, CLOSE_UP);
}

elVillager.addEventListener("click", nextVillager);
window.addEventListener("keydown", (e) => {
  if (!isMapKey(e)) return;
  if (e.key === ".") nextVillager();
  if (e.key === "0") cam.showAll();
});

const clock = new THREE.Clock();
let time = 0;

function tick() {
  const dt = Math.min(clock.getDelta() || 0.016, 0.05);
  time += dt;
  for (const d of dwellers.values()) d.adv.update(dt);
  for (const reg of regions.values()) reg.region.update(time);
  cam.update(dt);
  updateRing();
  updateLabels(camera);
  updateMarkers(camera);
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

// --- pointer: click selects, hover says who it is ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pressedAt = null;

function aim(e) {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
}

/** The key in `entries` ([key, group]) of the nearest group under the pointer, or null. */
function hitAmong(entries) {
  const [hit] = raycaster.intersectObjects(entries.map(([, group]) => group), true);
  let obj = hit?.object;
  while (obj && obj.parent !== scene) obj = obj.parent;
  return entries.find(([, group]) => group === obj)?.[0] ?? null;
}

// Markers are drawn over the scene, so they come first.
const villagerUnder = (e) =>
  markerAt(e.clientX, e.clientY) ?? hitAmong([...dwellers].map(([id, d]) => [id, d.adv.group]));

renderer.domElement.addEventListener("pointerdown", (e) => {
  if (e.button === 0) pressedAt = [e.clientX, e.clientY];
});

renderer.domElement.addEventListener("pointerup", (e) => {
  if (e.button !== 0 || !pressedAt) return;
  const dragged = Math.hypot(e.clientX - pressedAt[0], e.clientY - pressedAt[1]) > CLICK_SLACK;
  pressedAt = null;
  if (dragged) return;
  aim(e);
  select(villagerUnder(e));
});

renderer.domElement.addEventListener("pointermove", (e) => {
  aim(e);
  // The character beats the scenery: it is small and always inside a region.
  const id = villagerUnder(e);
  const target = dwellers.get(id);
  elTip.style.display = target ? "block" : "none";
  if (target) {
    // textContent, never raw HTML: same reason as the details panel.
    elTip.textContent = `${target.pane.agent} · ${target.pane.agent_status} · ${target.pane.title}`;
    elTip.style.left = `${e.clientX + 14}px`;
    elTip.style.top = `${e.clientY + 14}px`;
  }
  const region = target?.slotId ?? hitAmong([...regions].map(([key, r]) => [key, r.region.group]));
  if (region !== hoveredRegion) {
    hoveredRegion = region;
    updateLabelVisibility();
  }
});

// Pointer off the screen: no tooltip and no label lit by hover.
renderer.domElement.addEventListener("pointerleave", () => {
  elTip.style.display = "none";
  hoveredRegion = null;
  updateLabelVisibility();
});

startPolling({
  onState: reconcile,
  onError: (e) => {
    elError.textContent = e ? e.message : "";
    elError.style.display = e ? "block" : "none";
  },
});

tick();
