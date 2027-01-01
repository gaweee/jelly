const {chromium}=require("playwright");
const path=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:process.env.JELLY_BROWSER||"chrome"});
  try {
    const page=await browser.newPage({hasTouch:true});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(3000);
    await page.route("**/*",route=>route.abort());
    await page.clock.install();
    await page.setContent('<base href="https://example.invalid/">');
    await page.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-toggle-card.js"),type:"module"});
    await page.evaluate(async()=>{
      const tag="jelly-toggle-card";
      await customElements.whenDefined(tag);
      const cfg=window.cfg={entity:"light.fixture",name:"Lamp",icon:"mdi:lamp",image:"/local/lamp.png"};
      const c=window.c=document.createElement(tag);
      c.style.cssText="display:block;width:200px;height:200px";
      document.body.append(c);
      window.calls=[];
      window.update=(state,fail=false)=>{
        c.hass={connected:true,states:{[cfg.entity]:{entity_id:cfg.entity,state,attributes:{}}},
          callService:async(...args)=>{calls.push(args);if(fail)throw Error("offline")}};
      };
      await c.setConfig(cfg);update("off");
      const check=(ok,label)=>{if(!ok)throw Error(label)};
      const editor=await c.constructor.getConfigElement();
      editor.hass=c.hass;editor.setConfig(cfg);document.body.append(editor);
      const form=(editor.shadowRoot||editor).querySelector("ha-form");
      let saved;
      editor.addEventListener("config-changed",e=>{saved=e.detail.config;editor.setConfig(saved)});
      const change=data=>form.dispatchEvent(new CustomEvent("value-changed",{detail:{value:{...form.data,...data}}}));
      check(form.schema.some(f=>f.selector.media?.image_upload)&&form.data.image.media_content_id===cfg.image,"legacy URL");
      change({compact:true});
      check(!form.schema.some(f=>["icon","image"].includes(f.name)),"hidden fields");
      change({name:"Desk",image:undefined,icon:undefined});
      change({compact:false});
      check(saved.image===cfg.image&&saved.icon===cfg.icon,"artwork retained");
      change({image:{media_content_id:"media-source://test/picture"}});
      check(saved.image==="media-source://test/picture","media saved");
      change({image:undefined});check(!saved.image,"image removed");
      editor.remove();
    });
    const control=page.getByRole("switch");
    await control.press("Enter");
    await control.press("Space");
    await page.evaluate(()=>update("off"));
    assert.deepEqual(await page.evaluate(()=>[calls.length,c.qs(".card").dataset.state,c.qs(".status").textContent]),[1,"on","Updating…"]);
    await page.clock.fastForward(4100);
    assert.equal(await control.getAttribute("aria-checked"),"false");
    await page.evaluate(()=>update("off",true));
    await control.press("Space");
    assert.equal(await control.getAttribute("aria-checked"),"false");
    await page.evaluate(async()=>{update("off");await c.setConfig({...cfg,compact:true})});
    await control.tap();await control.tap({force:true});
    assert.equal(await page.evaluate(()=>calls.length),3);
    await page.evaluate(()=>update("on"));
    assert.equal(await control.getAttribute("aria-busy"),"false");
    await page.evaluate(async()=>{
      const img="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>');
      window.resolveCount=0;
      c.hass={...c.hass,callWS:q=>{
        resolveCount++;
        if(q.type!=="media_source/resolve_media")throw Error("wrong query");
        if(q.media_content_id.endsWith("slow"))return new Promise(resolve=>window.finish=()=>resolve({url:img}));
        return Promise.resolve({url:img});
      }};
      await c.setConfig({...cfg,image:"media-source://test/ok"});
    });
    await page.waitForFunction(()=>c.qs("img").style.display==="block");
    await page.evaluate(async()=>{
      c.render();
      await c.setConfig({...cfg,image:"media-source://test/slow"});
      await c.setConfig(cfg);
      finish();
    });
    await page.waitForTimeout(100);
    assert.deepEqual(await page.evaluate(()=>[resolveCount,c.qs(".image-placeholder").style.display,c.qs("ha-icon").getAttribute("icon")]),[2,"flex","mdi:lamp"]);
    assert.deepEqual(errors,[]);
    console.log("Toggle keyboard, duplicate taps, rejection, timeout, artwork and conditional editor passed");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
