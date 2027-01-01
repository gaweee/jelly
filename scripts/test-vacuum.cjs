const {chromium}=require("playwright");
const path=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:process.env.JELLY_BROWSER||"chrome"});
  try{
    const p=await browser.newPage();
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.route("**/*",r=>r.abort());
    await p.clock.install();
    await p.setContent('<base href="https://cards.invalid/">');
    await p.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-vacuum-card.js"),type:"module"});
    await p.evaluate(async()=>{
      const tag="jelly-vacuum-card";
      await customElements.whenDefined(tag);
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const cfg={entity:"vacuum.test",battery_entity:"sensor.battery",name:"Demo vacuum",image:"/local/device.png"};
      const c=window.card=document.createElement(tag);
      c.style.cssText="display:block;width:350px;height:180px";
      document.body.append(c);
      await c.setConfig(cfg);
      const q=s=>c.qs(s), label=()=>q(".status").textContent;
      const picture="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50"/></svg>');
      const calls=[];
      const update=(state,value,extra={})=>c.hass={connected:true,states:{
        [cfg.entity]:{state,entity_id:cfg.entity,attributes:{supported_features:8212,...extra}},
        [cfg.battery_entity]:{state:value,attributes:{unit_of_measurement:"%"}}},
        callService:async(...args)=>{calls.push(args);throw Error("test failure")},
        callWS:async request=>{check(request.type==="media_source/resolve_media","unexpected request");return {url:picture}}};
      update("docked","0");
      check(label()==="Docked"&&q(".battery span").textContent==="0%","real zero");
      update("docked","56",{charging:true});
      check(label()==="Docked · Charging","charging");
      for(const value of ["unknown","unavailable","",null,"101","-1"]){
        update("idle",value);
        check(q(".battery span").textContent==="—","invalid battery "+value);
      }
      update("error","40",{error_message:"Main brush blocked"});
      check(label()==="Error · Main brush blocked","diagnostic");
      for(const width of [240,300,376,480])for(const height of [150,162,184]){
        c.style.width=width+"px";c.style.height=height+"px";
        const box=q(".card");
        check(box.scrollWidth<=box.clientWidth+1&&box.scrollHeight<=box.clientHeight+1,"overflow "+width+"x"+height);
      }
      for(const [state,run,home] of [["cleaning",true,true],["paused",true,true],["returning",true,false],
        ["error",false,false],["unknown",false,false],["unavailable",false,false],["docked",true,false]]){
        update(state,"60");
        check(!q(".run").disabled===run&&!q(".home").disabled===home,"control parity "+state);
      }
      const editor=await c.constructor.getConfigElement();
      editor.hass=c.hass;editor.setConfig(cfg);document.body.append(editor);
      const form=(editor.shadowRoot||editor).querySelector("ha-form");
      check(form.schema.some(f=>f.selector.media?.image_upload)&&form.data.image.media_content_id===cfg.image,"old URL");
      let saved;
      editor.addEventListener("config-changed",e=>{saved=e.detail.config;editor.setConfig(saved)});
      const change=image=>form.dispatchEvent(new CustomEvent("value-changed",{detail:{value:{...form.data,image}}}));
      change({media_content_id:"media-source://test/device"});
      check(saved.image===form.data.image.media_content_id,"image picker");
      await c.setConfig(saved);
      const waitImage=async()=>{
        for(let i=0;i<100&&!q(".photo ha-icon").hidden;i++)await new Promise(r=>setTimeout(r,10));
        check(q(".photo ha-icon").hidden&&q("img").naturalWidth===50,"picture");
      };
      await waitImage();
      change(undefined);check(!saved.image,"clear image");
      await c.setConfig(saved);
      check(!q(".photo ha-icon").hidden,"icon fallback");
      update("docked","60",{entity_picture:picture});
      await c.setConfig(cfg);await waitImage();
      check(!calls.length,"unexpected automatic command");
      await c.send("start");
      check(label()==="Docked · Command failed","notice");
      update("cleaning","59");check(label()==="Running","recovery");
      await c.send("pause");
      check(label()==="Running · Command failed","pause failure");
      check(JSON.stringify(calls)===JSON.stringify(["start","pause"].map(s=>["vacuum",s,{entity_id:cfg.entity}])),"routing");
    });
    await p.clock.fastForward(5100);
    assert.equal(await p.evaluate(()=>card.qs(".status").textContent),"Running");
    assert.deepEqual(errors,[]);
    console.log("Vacuum display, editor, artwork, 12 layouts, notice expiry and existing controls passed");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
