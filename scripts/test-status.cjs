const {chromium}=require("playwright");
const path=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({channel:process.env.JELLY_BROWSER||"chrome"});
 try {
  const p=await browser.newPage();
  p.setDefaultTimeout(3000);
  await p.route("**/*",r=>r.abort());
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  for(const name of ["device","printer"])await p.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-"+name+"-card.js"),type:"module"});
  await p.evaluate(async()=>{
    await Promise.all(["device","printer"].map(n=>customElements.whenDefined("jelly-"+n+"-card")));
    const check=(ok,msg)=>{if(!ok)throw Error(msg)};
    const calls=[],states={},entities={};
    const h={states,entities,connected:true,user:{is_admin:false},callService:async(...args)=>calls.push(args)};
    function set(id,state,device_id="one"){
      states[id]={entity_id:id,state,attributes:{}};
      entities[id]={device_id,config_entry_id:"demo"};
    }
    const d=document.createElement("jelly-device-card");
    document.body.append(d);
    await d.setConfig({entity:"switch.x",connectivity_entity:"binary_sensor.connected",shortcut_1_automation:"scene.demo"});
    const status=()=>{d.hass={...h};return d.qs(".status").textContent};
    check(status()==="Entity missing","missing entity");
    set("switch.x","on");set("binary_sensor.connected","off");
    check(status()==="Device offline","offline");
    set("binary_sensor.connected","on");set("switch.x","unknown");
    check(status()==="Status unknown","unknown");
    set("switch.x","unavailable");check(status()==="Device unavailable","unavailable");
    set("switch.x","off");check(status()==="Off","recovery");
    h.connected=false;check(status()==="Home Assistant disconnected","connection");
    h.connected=true;set("switch.x","on");check(status()==="On","reconnect");
    d.qs(".card").click();
    check(!d.qs("button,.toggle,.shortcut") && !calls.length,"device controls");
    const c=document.createElement("jelly-printer-card");
    document.body.append(c);
    const cfg={entity:"sensor.demo_status",type:"custom:jelly-printer-card"};
    await c.setConfig(cfg);
    const update=mode=>{set(cfg.entity,mode);c.hass={...h}};
    set("sensor.demo_progress","62");set("sensor.demo_remaining","91");
    set("sensor.demo_current_stage","ironing");set("sensor.demo_alert","clear");
    set("binary_sensor.demo_spaghetti_detected","off");
    set("button.demo_pause","unknown");set("button.demo_resume","unknown");
    update("printing");
    check(c.qs(".percent").textContent==="62%" && c.qs(".remaining").textContent==="1h 31m remaining","job");
    check(c.qs(".stage").textContent==="Ironing","stage");
    for (const admin of [false,true]) {
      h.user.is_admin=admin;
      for (const mode of ["running","printing","pause","paused"]) {
        update(mode);
        check(!c.qs("button,[role=button],.command,.toggle"),"printer must be read-only");
        check(c.qs(".status").textContent===(mode.startsWith("paus")?"Paused":"Printing"),"print status");
        for (const el of c.shadowRoot.querySelectorAll("*")) if (el.click) el.click();
        check(!calls.length,"printer issued a command");
      }
    }
    set("binary_sensor.demo_spaghetti_detected","on");update("paused");
    check(c.qs(".alert").innerText.includes("spaghetti"),"fault not shown");
    set("sensor.demo_progress","122");update("printing");check(c.qs("progress").hidden,"invalid progress");
    for(const mode of ["offline","idle","unknown","unavailable","failed"]){
      update(mode);check(c.qs(".job").hidden && c.qs(".stage").hidden,"stale readings");
    }
    delete states[cfg.entity];c.hass=h;
    check(c.qs(".status").textContent.includes("missing"),"printer missing");
    const editor=await c.constructor.getConfigElement();
    editor.hass=h;editor.setConfig(cfg);document.body.replaceChildren(editor);
    check(editor.querySelector("ha-form").schema.map(s=>s.name).join()==="entity","extra options");
    editor.addEventListener("config-changed",e=>window.saved=e.detail.config);
    const canvas=document.createElement("canvas");
    canvas.width=640;canvas.height=480;
    window.png=canvas.toDataURL().split(",")[1];
  });
  await p.locator('input[type=file]').setInputFiles({name:"sample.png",mimeType:"image/png",buffer:Buffer.from(await p.evaluate(()=>png),"base64")});
  await p.waitForFunction(()=>window.saved?.image?.startsWith("data:image/"));
  await p.getByText("Remove image").click();
  assert.equal(await p.evaluate(()=>saved.image),undefined);
  assert.deepEqual(errors,[]);
  console.log("Device read-only states, printer discovery, diagnostics, read-only admin view and image selection passed.");
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
