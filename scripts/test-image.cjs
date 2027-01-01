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
    await p.setContent('<base href="https://cards.invalid/">');
    await p.route("https://cards.invalid/local/icon.png",r=>r.fulfill({path:path.resolve(__dirname,"../assets/jelly-icon.png")}));
    await p.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-image-card.js"),type:"module"});
    await p.evaluate(async()=>{
      await customElements.whenDefined("jelly-image-card");
      const c=document.createElement("jelly-image-card");
      document.body.append(c);
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const wait=async test=>{
        for(let i=0;i<100&&!test();i++)await new Promise(r=>setTimeout(r,20));
        check(test(),"image did not settle");
      };
      let resolve,requests=0;
      const hass={states:{},connected:true,callWS:msg=>{
        check(msg.type==="media_source/resolve_media","wrong action");
        requests++;
        return new Promise(r=>resolve=r);
      }};
      const cfg={type:"custom:jelly-image-card",name:"Icon",image:"/local/icon.png",borderless:true,custom:43};
      await c.setConfig(cfg); c.hass=hass;
      await wait(()=>!c.$image.hidden);
      check(c.$card.classList.contains("borderless")&&c.$image.alt==="Icon","legacy naked image");
      const ed=await c.constructor.getConfigElement();
      ed.hass=hass;ed.setConfig(cfg);document.body.append(ed);
      const form=ed.querySelector("ha-form");
      check(form.data.presentation==="naked" && form.data.image.media_content_id===cfg.image,"legacy editor");
      check(form.schema.find(x=>x.name==="image").selector.media.image_upload,"native upload");
      let saved;
      ed.addEventListener("config-changed",e=>saved=e.detail.config);
      const change=value=>form.dispatchEvent(new CustomEvent("value-changed",{detail:{value:{...form.data,...value}}}));
      const media="media-source://media_source/local/photo.jpg";
      change({presentation:"card",image:{media_content_id:media,metadata:{title:"Test"}},card_units:4,position:"right top",fit:"cover"});
      check(saved.custom===43&&saved.image===media&&!saved.borderless&&!saved.presentation,"saved settings");
      ed.setConfig(saved);
      check(form.data.presentation==="card"&&form.data.image.media_content_id===media,"reopen");
      await c.setConfig(saved);
      c.hass=hass;
      check(requests===1&&c.getLayoutOptions().grid_rows===4,"single request and height");
      const stale=resolve;
      await c.setConfig({...saved,image:"media-source://media_source/local/new.png"});
      resolve({url:cfg.image});
      await wait(()=>!c.$image.hidden);
      stale({url:"/missing"});
      for(const fit of ["contain","cover","fill"]){
        await c.setConfig({...c.config,fit});
        check(c.$image.style.objectFit===fit && c.$image.style.objectPosition==="right top","fit and alignment");
      }
      check(!c.$card.classList.contains("borderless")&&requests===2,"card and cache");
      await c.setConfig({image:"/missing"});
      await wait(()=>c.$placeholder.textContent==="Image unavailable");
      check(c.$image.hidden,"broken image visible");
      change({image:undefined});
      await c.setConfig(saved);
      check(!saved.image&&c.$placeholder.textContent==="Choose an image","clear");
      await c.setConfig(cfg);
      await wait(()=>!c.$image.hidden);
      check(c.$image.naturalWidth>0&&c.$placeholder.hidden,"recovery");
    });
    assert.deepEqual(errors,[]);
    console.log("Image migration, editor, media resolution, stale responses, sizing, fit, empty and recovery passed.");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
