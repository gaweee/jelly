import test from "node:test";
import assert from "node:assert/strict";
import { activityEditor } from "../src/utils/activity-editor.js";

function edit(cfg, changes) {
  const editor = activityEditor(cfg);
  return editor.fromForm(cfg, { ...editor.toForm(cfg), ...changes });
}

test("multiple area and entity filters explain their scope without browser storage", () => {
  const cfg = { areas: ["hall", "yard"], entities: ["switch.desk"], domains: ["light"], persist: true };
  const editor = activityEditor(cfg);
  const selector = key => editor.schema.find(field => field.name === key)?.selector;
  assert.equal(selector("areas").area.multiple, true);
  assert.equal(selector("entities").entity.multiple, true);
  assert.equal(selector("domains").select.multiple, true);
  assert.equal(selector("persist"), undefined);
  assert.ok(!("persist" in editor.toForm(cfg)));
  assert.match(editor.labels.entities, /Additional/);
  const next = edit(cfg, { areas: [] });
  assert.deepEqual(next, { domains: ["light"], entities: ["switch.desk"] });
  assert.match(activityEditor(next).labels.entities, /replace/);
  assert.deepEqual(edit(next, { entities: [], domains: [] }), { domains: [] });
  assert.deepEqual(edit({ domains: [] }, {}), { domains: [] });
  assert.ok(activityEditor().toForm({}).domains.includes("light"));
});

test("omitted fields clear, zero settings and unrelated configuration survive", () => {
  const cfg = { name: "Log", card_units: 5, max_hours: 24, areas: ["yard"], domains: ["light"], extra: 42 };
  assert.deepEqual(activityEditor(cfg).fromForm(cfg, { max_items: 0, refresh_interval: "0" }),
    { extra: 42, domains: [], max_items: 0, refresh_interval: "0" });
  assert.equal(edit(cfg, { name: "" }).name, undefined);
  assert.equal(edit(cfg, { name: "New" }).card_units, 5);
});

test("time groups use the largest exact units and retain custom fields", () => {
  const cfg = { domains: [], time_buckets: [
    { seconds: 45, title: "Recent", extra: true }, { seconds: 600, title: "Short" },
    { seconds: 7200, title: "Past" }, { seconds: 86400, title: "Day" }, { title: "Older" },
  ] };
  const data = activityEditor(cfg).toForm(cfg);
  assert.deepEqual([0,1,2,3].map(i => data[`bucket_${i}_unit`]), ["seconds","minutes","hours","days"]);
  assert.deepEqual([0,1,2,3].map(i => data[`bucket_${i}_amount`]), [45,10,2,1]);
  assert.deepEqual(edit(cfg, {}), cfg);
  assert.deepEqual(edit(cfg, { bucket_0_amount: null }).time_buckets, cfg.time_buckets.slice(1));
});

test("add, resize, rename and clear dynamic groups without leaking form fields", () => {
  let cfg = edit({ domains: [] }, { bucket_0_amount: 1 });
  assert.deepEqual(cfg.time_buckets, [{ seconds: 60, title: "Within 1 minute" }]);
  cfg = edit(cfg, { bucket_0_unit: "hours", bucket_0_amount: 2 });
  assert.deepEqual(cfg.time_buckets, [{ seconds: 7200, title: "Within 2 hours" }]);
  cfg = edit(cfg, { bucket_0_title: "Early", bucket_older: "Past" });
  assert.deepEqual(cfg.time_buckets, [{ seconds: 7200, title: "Early" }, { title: "Past" }]);
  assert.deepEqual(edit(cfg, { bucket_0_amount: "", bucket_older: "" }), { domains: [] });
});
