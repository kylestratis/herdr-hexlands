import * as THREE from "three";

const container = document.getElementById("app");

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

export const scene = new THREE.Scene();
scene.background = new THREE.Color();
scene.fog = new THREE.Fog(0, 90, 260);

const ambient = new THREE.HemisphereLight();
scene.add(ambient);
const sun = new THREE.DirectionalLight();
// From the viewer's left at the camera's initial quarter, so that the sides of the
// villagers that face the viewer are lit.
sun.position.set(-15, 60, -50);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);

/** Sky and light of a biome pack. */
export function setSky(biome) {
  scene.background.set(biome.sky);
  scene.fog.color.set(biome.sky);
  ambient.color.set(biome.ambient.sky);
  ambient.groundColor.set(biome.ambient.ground);
  ambient.intensity = biome.ambient.intensity;
  sun.color.set(biome.sun.color);
  sun.intensity = biome.sun.intensity;
}

const SHADOW_MARGIN = 3; // whatever stands on the outer tiles

/** Fits the shadow map to a land of this radius: any larger only blurs the shadows. */
export function fitShadows(landRadius) {
  const reach = landRadius + SHADOW_MARGIN;
  const { camera } = sun.shadow;
  camera.left = camera.bottom = -reach;
  camera.right = camera.top = reach;
  camera.far = sun.position.length() + reach;
  camera.updateProjectionMatrix();
}

window.addEventListener("resize", () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
});
