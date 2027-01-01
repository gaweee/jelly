const {chromium}=require("playwright");
const path=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:process.env.JELLY_BROWSER||"chrome"});
  try {
    const p=await browser.newPage();
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.route("**/*",r=>r.abort());
    await p.setContent('<base href="https://cards.invalid/">');
    await p.clock.setFixedTime(new Date("2027-01-01T10:00:00Z"));
    await p.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-tv-card.js"),type:"module"});
    const count=await p.evaluate(async()=>{
      const tag="jelly-tv-card";
      await customElements.whenDefined(tag);
      const c=document.createElement(tag);
      c.style.cssText="display:block;width:380px;height:180px";
      document.body.append(c);
      const cfg={type:"custom:"+tag,entity:"media_player.test",name:"Living room"};
      await c.setConfig(cfg);
      const check=(value,msg)=>{if(!value)throw Error(msg)};
      const wait=async fn=>{
        for(let i=0;i<80&&!fn();i++)await new Promise(r=>setTimeout(r,15));
        check(fn(),"image timeout");
      };
      const q=s=>c.qs(s),text=s=>q(s).textContent;
      const art=(width,height)=>"data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'"><rect width="100%" height="100%"/></svg>');
      const data={app_id:"com.netflix.netflix",media_title:"Crossing",media_series_title:"Railway",
        media_season:2,media_episode:4,media_duration:2700,media_position:1080,
        media_position_updated_at:"2027-01-01T09:59:45Z"};
      let controls=0,finish;
      const update=(state,attrs=data)=>c.hass={connected:true,states:state?{[cfg.entity]:{state,attributes:attrs}}:{},
        callService:()=>controls++,callWS:async req=>{
          check(req.type==="media_source/resolve_media","unexpected query");
          if(req.media_content_id.endsWith("slow"))return new Promise(resolve=>finish=resolve);
          return {url:art(240,180)};
        }};
      update("playing");
      check(text(".episode")==="Crossing"&&text(".subtitle")==="S2 E4 · Netflix","episode");
      check(q("progress").value===1095&&!!c.clock,"moving");
      check(getComputedStyle(q(".poster")).display==="none","empty poster");
      update("playing",{...data,media_position_updated_at:"2027-01-01T08:00:00Z"});
      check(q("progress").position===0.4&&text(".estimate")==="Last reported"&&!c.clock,"stale timestamp");
      for(const state of ["paused","buffering"]){
        update(state);check(!c.clock&&q("progress").value===1080,"freeze "+state);
      }
      update("playing",{media_title:"Live",media_duration:0});
      check(q(".timeline").hidden,"unknown duration");
      update("playing",{media_title:"Train",media_artist:"Host",app_name:"YouTube"});
      check(text(".subtitle")==="Host · YouTube","channel");
      update("playing",{media_series_title:"Series",media_title:"Series",media_album_name:"Season one",app_name:"Disney+"});
      check(text(".episode")===""&&text(".subtitle")==="Season one · Disney+","dedupe");
      for(const state of ["idle","off","standby","unknown","unavailable",null]){
        update(state);
        check(!c.clock&&!text(".program strong")&&q(".timeline").hidden&&text(".hint"),"clear "+state);
      }
      update("playing");c.hass={...c.hass,connected:false};
      check(!c.clock&&q(".timeline").hidden&&!q("[data-playing]"),"disconnect");
      update("playing");
      const editor=await c.constructor.getConfigElement();
      editor.hass=c.hass;editor.setConfig(cfg);document.body.append(editor);
      const form=(editor.shadowRoot||editor).querySelector("ha-form");
      check(form.schema.some(f=>f.selector.media?.image_upload),"image selector");
      let saved;
      editor.addEventListener("config-changed",e=>{saved=e.detail.config;editor.setConfig(saved)});
      const change=value=>form.dispatchEvent(new CustomEvent("value-changed",{detail:{value:{...form.data,device_image:value}}}));
      change({media_content_id:"media-source://test/device"});
      check(saved.device_image===form.data.device_image.media_content_id,"reopen");
      await c.setConfig(saved);
      await wait(()=>q(".poster").dataset.shape==="device");
      update("playing",{...data,entity_picture:"/broken.png"});
      await wait(()=>q(".poster").dataset.shape==="device");
      update("playing",{...data,entity_picture:"media-source://test/slow"});
      update("standby");
      finish({url:art(100,200)});
      await wait(()=>q(".poster").dataset.shape==="device");
      change(undefined);check(!saved.device_image,"clear");
      await c.setConfig(saved);
      let count=0;
      for(const [shape,width,height] of [["portrait",100,180],["wide",320,180],["square",180,180]]){
        update("playing",{...data,media_series_title:"A long title ".repeat(10),entity_picture:art(width,height)});
        await wait(()=>q(".poster").dataset.shape===shape);
        for(const w of [240,320,380,480])for(const h of [150,164,184,220]){
          c.style.width=w+"px";c.style.height=h+"px";
          const card=q(".card");
          check(card.scrollWidth<=card.clientWidth+1&&card.scrollHeight<=card.clientHeight+1,[shape,w,h,card.scrollHeight]);
          count++;
        }
      }
      c.remove();check(!c.clock&&!controls,"cleanup or service calls");
      return count;
    });
    assert.deepEqual(errors,[]);
    console.log("TV metadata, playback, connection, media editor, fallback and "+count+" layouts passed");
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
