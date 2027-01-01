// Use the script's own Home Assistant selectors and retain older variable maps.
function element(tag, text) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  return node;
}
function button(label, handler) {
  const node = element("button", label);
  node.type = "button";
  node.onclick = handler;
  return node;
}
function customFields(box, values, save, skip = new Set()) {
  const list = Array.isArray(values);
  const row = () => {
    const line = element("div");
    line.style.cssText = "display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:8px 0";
    box.append(line);
    return line;
  };
  for (const [key, value] of Object.entries(values)) {
    if (skip.has(key)) continue;
    const line = row();
    line.append(element("strong", list ? "Item " + (+key + 1) : key));
    if (value !== null && typeof value === "object") {
      const group = element("fieldset");
      group.style.minWidth = "0";
      customFields(group, value, save);
      line.append(group);
    } else if (value !== null) {
      const input = element("input");
      input.type = {number:"number", boolean:"checkbox"}[typeof value] || "text";
      input.setAttribute("aria-label", key);
      if (input.type === "checkbox") input.checked = value;
      else input.value = value;
      input.step = "any";
      input.onchange = () => {
        if (input.type === "number" && !Number.isFinite(input.valueAsNumber)) return;
        values[key] = input.type === "number" ? input.valueAsNumber :
          input.type === "checkbox" ? input.checked : input.value;
        save();
      };
      line.append(input);
    } else line.append(element("span", "Empty"));
    line.append(button("Remove", () => {
      if (list) values.splice(+key, 1);
      else delete values[key];
      save(true);
    }));
  }
  const add = row();
  const name = element("input");
  name.placeholder = "Input name";
  name.setAttribute("aria-label", name.placeholder);
  name.oninput = () => name.setCustomValidity("");
  if (!list) add.append(name);
  const type = element("select");
  type.setAttribute("aria-label", "Input type");
  const defaults = {Text:"", Number:0, Switch:false, List:[], Group:{}};
  for (const label of Object.keys(defaults)) type.add(new Option(label, label));
  add.append(type, button(list ? "Add item" : "Add input", () => {
    const key = list ? values.length : name.value.trim();
    if (!list && (!key || key in values || skip.has(key) || key === "prototype")) {
      name.setCustomValidity("Choose an unused input name.");
      name.reportValidity();
      return;
    }
    values[key] = defaults[type.value];
    save(true);
  }));
}

export function scriptInputs(slot, config, hass, change) {
  const id = config[`shortcut_${slot}_automation`];
  const raw = config[`shortcut_${slot}_parameter`];
  const box = element("fieldset");
  box.style.cssText = "margin:12px 0;min-width:0;border:1px solid var(--divider-color);border-radius:8px";
  box.append(element("legend", `Shortcut ${slot} · ${hass?.states?.[id]?.attributes?.friendly_name || id} inputs`));
  let values;
  try {
    values = JSON.parse(raw || "{}");
    if (!values || Array.isArray(values) || typeof values !== "object") throw Error();
  } catch {
    box.append("Saved inputs could not be read. ", button("Reset inputs", () => change(null,true)));
    return box;
  }
  const save = rebuild => change(Object.keys(values).length ? JSON.stringify(values) : null, rebuild);
  const fields = hass?.services?.script?.[id.slice(7)]?.fields || {};
  const form = element("ha-form");
  const schema = Object.entries(fields).flatMap(([name, field]) => {
    const selector = field.selector || {text:{}};
    if (["object","template","action","condition","trigger"].some(k => k in selector)
        || (!field.selector && typeof values[name] === "object")) return [];
    return [{name, selector, required:!!field.required}];
  });
  const known = new Set(schema.map(s => s.name));
  if (schema.length) {
    form.hass = hass;
    form.schema = schema;
    form.computeLabel = s => fields[s.name].name || s.name;
    form.data = Object.fromEntries(Object.entries(values).filter(([k]) => known.has(k)));
    form.addEventListener("value-changed", e => {
      e.stopPropagation();
      for (const key of known) {
        if (e.detail.value[key] === undefined) delete values[key];
        else values[key] = e.detail.value[key];
      }
      form.data = {...e.detail.value};
      save(false);
    });
    box.append(form);
  }
  customFields(box, values, save, known);
  return box;
}
