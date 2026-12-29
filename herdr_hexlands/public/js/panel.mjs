// The settings panel. The controls draw themselves from SETTINGS: adding a setting
// in settings.mjs makes the control appear here.
import { settings, SETTINGS } from "./settings.mjs";

const CONTROLS = {
  toggle(key) {
    const field = document.createElement("input");
    field.type = "checkbox";
    field.checked = settings.get(key);
    field.addEventListener("change", () => settings.set(key, field.checked));
    return [field];
  },

  range(key, s) {
    const field = document.createElement("input");
    field.type = "range";
    field.min = s.min;
    field.max = s.max;
    field.step = s.step;
    field.value = settings.get(key);
    const value = document.createElement("span");
    value.className = "value";
    const show = () => {
      value.textContent = `${settings.get(key)}${s.suffix ?? ""}`;
    };
    show();
    field.addEventListener("input", () => {
      settings.set(key, Number(field.value));
      show();
    });
    return [field, value];
  },

  choice(key, s) {
    const field = document.createElement("select");
    for (const [value, label] of Object.entries(s.options)) field.append(new Option(label, value));
    field.value = settings.get(key);
    field.addEventListener("change", () => settings.set(key, field.value));
    return [field];
  },

  // The number is there to note down and come back to; the button draws another one.
  seed(key, s) {
    const field = document.createElement("input");
    field.type = "number";
    field.min = s.min;
    field.max = s.max;
    const show = () => { field.value = settings.get(key); };
    show();
    field.addEventListener("change", () => {
      settings.set(key, field.value || settings.get(key));
      show();
    });
    const roll = document.createElement("button");
    roll.type = "button";
    roll.textContent = "New";
    roll.addEventListener("click", () => {
      settings.set(key, s.min + Math.floor(Math.random() * (s.max - s.min + 1)));
      show();
    });
    return [field, roll];
  },
};

const elPanel = document.getElementById("panel");
for (const [key, s] of Object.entries(SETTINGS)) {
  const row = document.createElement("label");
  const name = document.createElement("span");
  name.textContent = s.label;
  row.append(name, ...CONTROLS[s.kind](key, s));
  elPanel.append(row);
}

document.getElementById("settings").addEventListener("click", () => {
  elPanel.classList.toggle("open");
});
