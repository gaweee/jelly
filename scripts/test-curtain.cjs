// Exercise the standalone card with synthetic cover reports. Never connect to HA.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ channel: process.env.JELLY_BROWSER || "chrome" });
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    page.setDefaultTimeout(3000);
    const errors = [], requests = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      if (route.request().url() === "https://cards.invalid/") {
        return route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" });
      }
      requests.push(route.request().resourceType());
      return route.abort();
    });
    await page.goto("https://cards.invalid/");
    await page.addScriptTag({
      path: path.resolve(__dirname, "../dist/cards/jelly-curtain-card.js"), type: "module"
    });
    await page.evaluate(async () => {
      const card = document.createElement("jelly-curtain-card");
      card.style.cssText = "display:block;width:480px;height:360px";
      const calls = [];
      const hass = {
        connected: true, states: {},
        async callService(domain, service, data) {
          calls.push({ domain, service, ...data, entity_id: [data.entity_id].flat().sort() });
        }
      };
      const report = (day = "open", night = "open", features = 1 | 2 | 4 | 8 | 128) => {
        const cover = (entity_id, state) => ({ entity_id, state, attributes: {
          friendly_name: entity_id, supported_features: features,
          current_position: 58, current_tilt_position: 40, device_class: "blind"
        } });
        card.hass = { ...hass, states: {
          "cover.day": cover("cover.day", day), "cover.night": cover("cover.night", night)
        } };
      };
      const single = { type: "custom:jelly-curtain-card", entity: "cover.day", presets: [25, 60] };
      const layered = { type: single.type, presets: single.presets, layers: [
        { entity: "cover.day", role: "day" }, { entity: "cover.night", role: "night" }
      ] };
      window.curtain = { card, single, layered, report, calls };
      card.preview = true;
      document.body.append(card);
      await card.setConfig(await card.constructor.getStubConfig(hass));
      card.hass = hass;
    });
    const card = page.locator("jelly-curtain-card");
    const control = selector => card.locator(selector + ":visible");
    const click = selector => control(selector).click();
    const day = ["cover.day"], both = ["cover.day", "cover.night"];
    const expectCalls = async (service, ids, params = {}) => {
      const received = await page.evaluate(() => curtain.calls.splice(0));
      assert.deepEqual(received, service ? [{ domain: "cover", service, entity_id: ids, ...params }] : []);
    };
    const configure = (mode, preview = false) => page.evaluate(async ([mode, preview]) => {
      const { card, report } = curtain;
      card.preview = preview;
      await card.setConfig(curtain[mode]);
      report();
    }, [mode, preview]);
    const slide = async (selector, value, ids, preview = false) => {
      const slider = control(selector);
      assert.equal(await slider.getAttribute("type"), "range");
      if (!preview) assert.ok(await slider.isEnabled(), selector + " is disabled");
      await slider.evaluate((input, value) => {
        for (const level of [value - 1, value]) {
          input.value = String(level);
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }, value);
      await expectCalls();
      await slider.dispatchEvent("change");
      if (preview) await expectCalls();
      else if (selector === ".position-slider") {
        await expectCalls("set_cover_position", ids, { position: 100 - value });
      } else {
        await expectCalls("set_cover_tilt_position", ids, { tilt_position: value });
      }
    };

    assert.ok(await card.evaluate(el => !!el.shadowRoot?.querySelector("ha-card")), "empty stub");
    await expectCalls();
    await configure("single", true);
    await control(".ctl-open").evaluate(button => button.click());
    await slide(".position-slider", 30, day, true);
    await configure("single");
    await expectCalls();
    assert.deepEqual(await control(".preset:not([data-act])").evaluateAll(
      nodes => nodes.map(button => Number(button.dataset.closed))), [25, 60]);
    await click('.preset[data-closed="25"]');
    await expectCalls("set_cover_position", day, { position: 75 });
    await click('.preset[data-closed="60"]');
    await expectCalls("set_cover_position", day, { position: 40 });
    await slide(".position-slider", 30, day);
    await page.evaluate(() => curtain.report("opening"));
    await click(".stop-all");
    await expectCalls("stop_cover",day);
    await page.evaluate(() => curtain.report());
    await slide(".tilt-slider", 35, day);
    await page.evaluate(() => curtain.report("open", "open", 1 | 2 | 4 | 8));
    assert.equal(await control(".tilt-slider:enabled").count(), 0, "tilt requires feature support");
    await page.evaluate(() => curtain.report());
    await click(".ctl-open");
    await expectCalls("open_cover", day);
    await page.evaluate(() => curtain.report("opening"));
    await click(".stop-all");
    await expectCalls("stop_cover", day);
    await page.evaluate(() => curtain.report());
    await click(".ctl-close");
    await expectCalls("close_cover", day);

    await configure("layered");
    const layers = control(".layer-chip[data-entity]");
    assert.deepEqual(await layers.evaluateAll(nodes => nodes.map(node => node.dataset.entity)), both);
    for (const id of both) {
      const chip = control(`.layer-chip[data-entity="${id}"]`);
      if (await chip.getAttribute("aria-pressed") !== "true") await chip.click();
      assert.equal(await chip.getAttribute("aria-pressed"), "true");
    }
    await expectCalls();
    await click(".layer-chip[data-all]");
    await slide(".tilt-slider", 45, both);
    await slide(".position-slider", 65, both);
    await click('.lbtn[data-act="open"]');
    await expectCalls("open_cover", both);
    await page.evaluate(() => curtain.report("opening", "unavailable"));
    await click(".stop-all");
    await expectCalls("stop_cover", day);
    await page.evaluate(() => {
      curtain.card.preview = true;
      curtain.report("opening", "opening");
    });
    await control(".stop-all").evaluate(button => button.click());
    await expectCalls();
    await page.evaluate(async()=>{
      const {card,report,layered}=curtain;
      const check=(ok,msg)=>{if (!ok) throw Error(msg)};
      report();
      const hass={...card.hass,states:{...card.hass.states,
        "cover.gate":{state:"open",attributes:{device_class:"gate",supported_features:3}}}};
      const stub=card.constructor.getStubConfig(hass);
      check(!stub.entity && !stub.layers,"stub selected a device");
      await card.setConfig({...stub,mode:"layered"});
      check(card.shadowRoot.querySelector(".status").textContent.includes("Sample"),"missing demo");
      card.shadowRoot.querySelector(".ctl-close").click();
      check(card.shadowRoot.querySelector(".position-slider").value==="100","sample motion");
      await card.setConfig({entity:"cover.gate"});
      card.hass=hass;
      check(card.shadowRoot.querySelector(".ctl-close").disabled,"gate enabled");
      const editor=await card.constructor.getConfigElement();
      editor.hass=hass;
      editor.setConfig(stub);
      document.body.append(editor);
      const form=key=>[...editor.querySelectorAll("ha-form")].find(f=>f.schema[0].name===key);
      check(form("entity").schema[0].selector.entity.exclude_entities.includes("cover.gate"),"gate in picker");
      let cfg;
      editor.addEventListener("config-changed",e=>cfg=e.detail.config);
      function change(key,v) {
        form(key).dispatchEvent(new CustomEvent("value-changed",{detail:{value:{[key]:v}}}));
      }
      editor.setConfig({...layered,entity:"cover.gate",default_layer:1});
      check(form("default_layer").schema[0].selector.select.options[1].label.includes("night"),"no named layer");
      editor.querySelector('button[title="Move down"]').click();
      check(cfg.default_layer===0 && cfg.layers[0].entity==="cover.night" && !cfg.entity,"reorder lost chosen layer");
      change("mode","single");
      change("entity","cover.day");
      check(cfg.mode==="single" && !cfg.layers && cfg.entity==="cover.day","mode retained stale layers");
      change("preset_2",85);
      check(cfg.presets.join()==="25,60,85","preset save");
      editor.remove();
    });
    await expectCalls();
    // Short rows must preserve the layer hit targets when Stop appears.
    await page.evaluate(async () => {
      const {card, single, layered, report} = curtain;
      card.preview = false;
      for (const [width,height,config] of [
        [303,151,single], [618,72,{...single,slat_control:true}],
        [514,72,layered], [400,66,layered], [361,120,layered]
      ]) {
        card.style.width = width+"px";
        card.style.height = height+"px";
        await card.setConfig({...config,name:"Window shades",presets:[50]});
        let layerX;
        for (const state of ["open","closing"]) {
          report(state,state,config.slat_control ? 143 : 15);
          const root = card.shadowRoot, box = card.getBoundingClientRect();
          const layer = root.querySelector(".layer-chip");
          if (height<=100 && layer) {
            const x = layer.getBoundingClientRect().left;
            if (layerX !== undefined && layerX !== x) throw Error("Layer moved during motion");
            layerX = x;
          }
          if (root.querySelector(".stop-all").hidden !== (state==="open")) throw Error("Stop visibility");
          for (const el of root.querySelectorAll("button,input,.title,.status,.layers,.presets")) {
            const r = el.getBoundingClientRect();
            if (!r.width) continue;
            if (r.left<box.left-1 || r.right>box.right+1 || r.top<box.top-1 ||
                r.bottom>box.bottom+1 || el.scrollWidth>el.clientWidth+1)
              throw Error(width+"px clipped "+el.className);
          }
        }
      }
    });
    await card.evaluate(el => el.remove());
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log("Curtain stub, preview, presets, sliders, single and layered routing, and partial stop passed.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
