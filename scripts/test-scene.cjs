const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
(async()=>{
  const browser=await chromium.launch({channel:process.env.JELLY_BROWSER||"chrome"});
  try {
    const p=await browser.newPage();
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.route("**/*",r=>r.abort());
    await p.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-scene-card.js"),type:"module"});
    await p.clock.install();
    await p.evaluate(async()=>{
      const tag="jelly-scene-card";
      await customElements.whenDefined(tag);
      const c=window.card=document.createElement(tag);
      document.body.append(c);
      const a="scene.day",b="script.movie",lamp="light.desk",relay="switch.hall",tracker="input_text.chosen";
      const cfg={type:"custom:"+tag,entity:tracker,entries:[
        {entity:a,match_on:[lamp],match_off:[relay]},
        {entity:b,match_on:[relay],match_off:[lamp]},
        {entity:"scene.missing"}]};
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const active=()=>c.qs('[data-active="true"]')?.dataset.entity;
      let calls=[];
      const hass={connected:true,states:{},callService:async(domain,...args)=>{
        calls.push([domain,...args]);
        if(domain==="input_text")throw Error("offline");
      }};
      const set=(l,r)=>{
        for(const [id,state] of Object.entries({[a]:"unknown",[b]:"off",[lamp]:l,[relay]:r,[tracker]:a}))
          hass.states[id]={entity_id:id,state,attributes:{}};
        c.hass=hass;
      };
      await c.setConfig(cfg);set("on","off");
      check(active()===a && !calls.length,"initial live match");
      await c._activateScene(b);
      check(!active() && calls[0][0]==="script" && calls[1][0]==="input_text","pending script");
      set("on","on");check(!active(),"partial transition");
      set("off","on");c.render();
      check(active()===b && c.qs(".feedback").textContent==="Tracker unavailable","stale tracker ignored");
      set("off","off");check(!active(),"manual override");
      set("off","unavailable");
      await c._activateScene(a);await c._activateScene("scene.missing");
      check(!active() && calls.length===2 && c.qs('[aria-disabled=true]'),"unavailable inputs");
      set("off","on");
      c.hass={...hass,callService:async()=>{throw Error("failure")}};
      await c._activateScene(a);
      check(active()===b && c.qs(".feedback").textContent==="Action failed","failed activation");
      const ed=await c.constructor.getConfigElement();
      ed.hass=hass;ed.setConfig(cfg);document.body.append(ed);
      check(!ed.querySelector("details[open]"),"collapsed rows");
      let saved;
      ed.addEventListener("config-changed",e=>saved=e.detail.config);
      for(const [key,value] of [["title_position","horizontal"],["match_on",[lamp,"light.other"]]]){
        const form=[...ed.querySelectorAll("ha-form")].find(f=>f.schema[0].name===key);
        form.dispatchEvent(new CustomEvent("value-changed",{detail:{value:{[key]:value}}}));
      }
      check(saved.title_position==="horizontal" && saved.entries[0].match_on.length===2 &&
        saved.entries[0].match_off[0]===relay,"editor preserves match lists");
      c.hass=hass;
      await c.setConfig({...cfg,entity:""});
      await c._activateScene(a);
      check(calls.at(-1)[0]==="scene" && c.qs('[aria-busy=true]'),"pending scene");
    });
    await p.clock.fastForward(5200);
    assert.equal(await p.evaluate(()=>card.qs(".feedback").textContent),"Lights did not match");
    assert.deepEqual(errors,[]);
    console.log("Scene state, manual override, editor, tracker failure, offline and timeout checks passed.");
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
