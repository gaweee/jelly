// All images are local fixtures. No HA account, camera or live stream is used.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({channel:process.env.JELLY_BROWSER || "chrome"});
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(3000);
    const snapshots = [], unexpected = [], errors = [];
    let fail = false, delayNext = false, release;
    p.on("pageerror", error => errors.push(error.message));
    await p.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.href === "https://cards.invalid/") {
        return route.fulfill({contentType:"text/html",body:"<!doctype html><body></body>"});
      }
      const id = url.pathname.match(/^\/api\/camera_proxy\/(camera\.[ab])$/)?.[1];
      if (url.origin !== "https://cards.invalid" || !id) {
        unexpected.push(url.pathname);
        return route.abort();
      }
      snapshots.push(id);
      if (delayNext) {
        delayNext = false;
        await new Promise(r=>release=r);
      }
      if (fail) return route.fulfill({status:503,body:"Unavailable"});
      const width = id === "camera.a" ? 10 : 20;
      return route.fulfill({contentType:"image/svg+xml",
        body:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="10"><rect width="100%" height="100%"/></svg>`});
    });
    await p.goto("https://cards.invalid/");
    await p.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-camera-card.js"),type:"module"});
    await p.evaluate(async () => {
      window.streams = [];
      customElements.define("ha-camera-stream", class extends HTMLElement {
        connectedCallback() { streams.push("open "+this.stateObj.entity_id); }
        disconnectedCallback() { streams.push("close "+this.stateObj.entity_id); }
      });
      const camera = (entity_id,state) => ({entity_id,state,attributes:{
        friendly_name:entity_id,access_token:"fixture",entity_picture:"/api/camera_proxy/"+entity_id+"?token=fixture"
      }});
      const hass = {
        connected:true,config:{time_zone:"UTC"},locale:{language:"en"},hassUrl:url=>new URL(url,location.href).href,
        states:{"camera.a":camera("camera.a","idle"),"camera.b":camera("camera.b","recording")}
      };
      const cfg = {entity:"camera.a",cameras:["camera.b"],name:"Example",refresh_interval:"0",
        fit:"contain",position:"left",tap_action:"live"};
      const card = document.createElement("jelly-camera-card");
      card.style.cssText = "display:block;width:420px;height:280px";
      window.testCamera = {card,cfg,hass,info:[],q:selector=>card.shadowRoot.querySelector(selector)};
      card.addEventListener("hass-more-info",e=>testCamera.info.push(e.detail.entityId));
      card.preview=true;
      document.body.append(card);
      await card.setConfig(cfg);
      card.hass=hass;
    });
    const settle = () => p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const frame = width => p.waitForFunction(w => {
      const img = testCamera.q(".camera-image");
      return img.complete && img.naturalWidth === w;
    },width);
    const card = p.locator("jelly-camera-card");
    const dialog = p.locator("jelly-camera-dialog");
    const click = selector => card.locator(selector).evaluate(button=>button.click());
    await settle();
    await frame(960);
    const firstSample=await card.locator(".camera-image").getAttribute("src");
    await card.locator(".camera-select").selectOption("camera.b");
    assert.notEqual(await card.locator(".camera-image").getAttribute("src"),firstSample);
    assert.deepEqual(snapshots,[],"preview fetched a snapshot");
    await p.evaluate(async () => {
      const {card,cfg}=testCamera;
      card.preview=false;
      await card.setConfig(cfg);
    });
    await frame(10);
    assert.equal(snapshots.at(-1),"camera.a");
    assert.equal(await card.locator(".rec-dot").isVisible(),false);
    assert.equal(await card.locator(".camera-image").evaluate(img=>getComputedStyle(img).objectFit),"contain");
    assert.match(await card.locator(".camera-image").evaluate(img=>getComputedStyle(img).objectPosition),/^(0%|left)/);
    assert.ok(await card.locator(".timestamp").textContent());
    delayNext=true;
    const slow=p.waitForRequest(r=>r.url().includes("camera_proxy/camera.a"));
    await click(".refresh");
    await slow;
    await card.locator(".camera-select").selectOption("camera.b");
    await frame(20);
    assert.equal(snapshots.at(-1),"camera.b");
    release();
    await settle();
    assert.equal(await card.locator(".camera-image").evaluate(img=>img.naturalWidth),20,"old frame replaced selected camera");
    assert.ok(await card.locator(".rec-dot").isVisible(),"recording indicator");
    fail=true;
    await click(".refresh");
    await p.waitForFunction(()=>/stale|failed|error|unavailable/i.test(testCamera.q(".status").textContent));
    await frame(20);
    fail=false;
    const before = snapshots.length;
    await click(".refresh");
    await p.waitForFunction(()=>{
      const status=testCamera.q(".status");
      return status.hidden || !status.textContent.trim();
    });
    await frame(20);
    assert.ok(snapshots.length>before,"refresh did not retry");
    await click(".view");
    const streamId = () => dialog.locator("ha-camera-stream").evaluate(stream=>stream.stateObj.entity_id);
    assert.equal(await streamId(),"camera.b");
    assert.ok(await dialog.locator(".rec-dot").isVisible());
    await dialog.locator(".camera-select").selectOption("camera.a");
    assert.equal(await streamId(),"camera.a");
    assert.equal(await dialog.locator(".rec-dot").isVisible(),false);
    await p.keyboard.press("Escape");
    await dialog.waitFor({state:"detached"});
    assert.deepEqual(await p.evaluate(()=>streams),[
      "open camera.b","close camera.b","open camera.a","close camera.a"
    ]);
    await p.evaluate(async () => {
      const {card,cfg}=testCamera;
      await card.setConfig({...cfg,show_name:false,show_timestamp:false,tap_action:"more-info"});
    });
    assert.equal(await card.locator(".timestamp").isVisible(),false);
    assert.equal(await card.locator(".rec-label").isVisible(),false);
    const current = await card.locator(".camera-select").inputValue();
    await click(".view");
    assert.deepEqual(await p.evaluate(()=>testCamera.info),[current]);
    await p.evaluate(async () => {
      const {card,cfg}=testCamera;
      await card.setConfig({...cfg,tap_action:"none"});
    });
    await settle();
    assert.equal(await card.locator(".view").isVisible(),false);
    assert.equal(await dialog.count(),0);
    // The original single-camera config must still work without a selector.
    await p.evaluate(async () => {
      await testCamera.card.setConfig({entity:"camera.a",refresh_interval:"10"});
    });
    await frame(10);
    assert.equal(await card.locator(".camera-select").isVisible(),false);
    await p.evaluate(()=>{testCamera.card.style.display="none"});
    await p.waitForFunction(()=>testCamera.card._visible===false);
    const paused=snapshots.length;
    await click(".refresh");
    await settle();
    assert.equal(snapshots.length,paused);
    await p.evaluate(()=>{testCamera.card.style.display="block"});
    await p.waitForFunction(()=>testCamera.card._visible===true);
    await settle();
    assert.ok(snapshots.length>paused);
    await p.evaluate(()=>{
      const {card,hass}=testCamera;
      card.hass={...hass,states:{"camera.a":{state:"unavailable",attributes:{}}}};
    });
    assert.equal(await card.locator(".camera-image").isVisible(),false);
    assert.match(await card.locator(".status").textContent(),/unavailable/i);
    const count = snapshots.length;
    await p.evaluate(async () => {
      Object.defineProperty(document,"hidden",{configurable:true,value:true});
      Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});
      document.dispatchEvent(new Event("visibilitychange"));
      const {card,cfg,hass}=testCamera;
      await card.setConfig({...cfg,refresh_interval:"5"});
      card.hass={...hass};
    });
    await settle();
    assert.equal(snapshots.length,count,"hidden tab fetched an image");
    await p.evaluate(()=>testCamera.card.remove());
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
    console.log("Camera preview, snapshots, switching, stale recovery, live dialog, actions and hidden tab passed.");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
