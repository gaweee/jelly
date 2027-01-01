const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const path = require("node:path");

(async()=>{
  const browser = await chromium.launch({channel:process.env.JELLY_BROWSER || "chrome"});
  try {
    const p = await browser.newPage({timezoneId:"UTC",locale:"en-US",reducedMotion:"no-preference"});
    await p.route("**/*",r=>r.abort());
    const start = new Date("2027-01-01T15:59:59Z");
    await p.clock.install({time:new Date(start-60000)});
    await p.clock.pauseAt(start);
    await p.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-clock-card.js"),type:"module"});
    await p.evaluate(async()=>{
      const card = window.card = document.createElement("jelly-clock-card");
      card.style.cssText="display:block;width:360px;height:184px";
      document.body.append(card);
      window.ha={states:{},connected:true,config:{time_zone:"Asia/Singapore"},
        locale:{language:"en-GB",time_format:"12",date_format:"MDY"}};
      window.cfg={...card.constructor.getStubConfig(),subtitle:"Fallback",text_entity:"sensor.example"};
      await card.setConfig(cfg);
      card.hass=ha;
      window.q=s=>card.shadowRoot.querySelector("."+s);
      window.animations=0;
      q("time").animate=()=>window.animations++;
    });
    const read = ()=>p.evaluate(()=>["time","date","day","subtitle"].map(s=>q(s).textContent));
    const first=await read();
    assert.match(first[0],/11:59\s*pm/i);
    assert.deepEqual(first.slice(1),["Jan 1","Friday","Fallback"]);
    await p.clock.runFor(1001);
    const after=await read();
    assert.match(after[0],/12:00\s*am/i);
    assert.equal(after[1],"Jan 2");
    assert.equal(await p.evaluate(()=>animations),1);
    await p.emulateMedia({reducedMotion:"reduce"});
    await p.clock.fastForward(60000);
    assert.equal(await p.evaluate(()=>animations),1);
    await p.evaluate(async()=>{
      ha.locale.date_format="DMY";
      ha.states["sensor.example"]={state:"Ready"};
      await card.setConfig({...cfg,time_format:"24",time_zone:"device"});
    });
    assert.deepEqual(await read(),["16:01","1 Jan","Friday","Ready"]);
    await p.evaluate(async()=>{
      ha.locale.date_format="custom";
      ha.locale.date_format_custom="YYYY-MM-DD";
      ha.states["sensor.example"].state="unavailable";
      await card.setConfig({...cfg,time_zone:"UTC",show_time:false});
    });
    assert.equal((await read())[1],"2027-01-01");
    assert.equal((await read())[3],"Fallback");
    assert.equal(await p.evaluate(()=>q("time").offsetHeight),0);
    await p.evaluate(()=>card.setConfig({...cfg,time_zone:"Incorrect/Zone"}));
    assert.equal((await read())[0],"");
    await p.clock.setFixedTime(new Date("2027-09-29T15:35:00Z"));
    const issues=await p.evaluate(async()=>{
      const issues=[];
      for (const language of ["en-GB","de-DE","fr-FR"]) {
        ha.locale={language,time_format:"12",date_format:"language"};
        for(const show_time of [false,true]){
          await card.setConfig({...cfg,show_time});
          for(const width of [160,180,200,240,350,410]){
            for(const height of [56,120,184,248]){
              card.style.width=width+"px";
              card.style.height=height+"px";
              const wrap=q("content-wrap");
              if(wrap.scrollHeight>wrap.clientHeight+1 || wrap.scrollWidth>wrap.clientWidth+1 ||
                ["day","time","date"].some(s=>q(s).scrollWidth>q(s).clientWidth+1) ||
                (show_time && parseFloat(getComputedStyle(q("date")).fontSize)<=parseFloat(getComputedStyle(q("time")).fontSize)))
                issues.push([width,height,language,show_time]);
            }
          }
        }
      }
      card.remove();
      if(card._clockTimer)throw Error("Timer still running after disconnect");
      return issues;
    });
    assert.deepEqual(issues,[]);
    console.log("Clock midnight, profile, overrides, fallback, motion and 144 layouts passed.");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
