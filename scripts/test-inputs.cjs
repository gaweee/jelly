// Browser contract for HA selector events and native custom variable controls.
const {chromium} = require("playwright");
const path = require("node:path");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({channel:process.env.JELLY_BROWSER || "chrome"});
  try {
    for (const kind of ["knob"]) {
      const page = await browser.newPage();
      const tag = "jelly-" + kind + "-card";
      await page.addScriptTag({path:path.resolve(__dirname,"../dist/cards/"+tag+".js"),type:"module"});
      await page.evaluate(async tag => {
        const ctor = customElements.get(tag);
        window.openEditor = async config => {
          const editor = await ctor.getConfigElement();
          editor.hass = {states:{},services:{script:{example:{fields:{level:{name:"Level",selector:{number:{min:0,max:100}}}}}}}};
          editor.setConfig(config);
          document.body.replaceChildren(editor);
          editor.addEventListener("config-changed", e => window.saved = structuredClone(e.detail.config));
        };
        await openEditor({type:"custom:"+tag,entity:"light.example",name:"Clear me"});
        const form = document.querySelector("ha-form");
        const data = {...form.data};
        delete data.name;
        form.dispatchEvent(new CustomEvent("value-changed",{detail:{value:data}}));
        if (saved.name || form.schema.some(s => s.name.endsWith("_parameter"))) throw Error("Incorrect fields");
        const advanced = document.querySelector("details:last-of-type");
        advanced.open = true;
        const shortcuts = advanced.querySelector("ha-form");
        if (shortcuts.schema.some(s=>s.name.startsWith("shortcut_"))) throw Error("Shortcuts already visible");
        advanced.querySelector("button").click();
        if (!shortcuts.schema.some(s=>s.name==="shortcut_1_automation")) throw Error("Missing shortcut");
        shortcuts.dispatchEvent(new CustomEvent("value-changed",{detail:{
          value:{...shortcuts.data,shortcut_1_automation:"script.example"}
        }}));
        const inputs = document.querySelector("fieldset ha-form");
        if (inputs.schema[0].name !== "level") throw Error("Missing level");
        inputs.dispatchEvent(new CustomEvent("value-changed",{detail:{value:{level:75}}}));
      },tag);
      await page.getByPlaceholder("Input name").fill("repeat");
      await page.getByLabel("Input type").selectOption("Switch");
      await page.getByText("Add input").click();
      await page.getByLabel("repeat").check();
      assert.deepEqual(await page.evaluate(()=>JSON.parse(saved.shortcut_1_parameter)),{level:75,repeat:true});
      await page.evaluate(async()=>{await openEditor(saved);document.querySelector("details:last-of-type").open=true;});
      assert.ok(await page.getByLabel("repeat").isChecked());
      await page.getByText("Remove").click();
      assert.deepEqual(await page.evaluate(()=>JSON.parse(saved.shortcut_1_parameter)),{level:75});
      await page.close();
    }
    console.log("Script selectors, typed inputs, clearing, removal and reopen passed.");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
