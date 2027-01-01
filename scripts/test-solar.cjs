const {chromium}=require("playwright");
const path=require("node:path");
(async()=>{
  const browser=await chromium.launch({channel:process.env.JELLY_BROWSER||"chrome"});
  try {
    const page=await browser.newPage({timezoneId:"UTC",hasTouch:true});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",r=>r.abort());
    await page.clock.setFixedTime(new Date("2026-03-08T19:30:00Z"));
    await page.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-solar-card.js"),type:"module"});
    await page.evaluate(async()=>{
      const tag="jelly-solar-card";
      await customElements.whenDefined(tag);
      const check=(ok,label)=>{if(!ok)throw Error(label)};
      const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
      const power="sensor.power",daily="sensor.daily",usage="sensor.usage";
      const config={entity:power,generation_entity:daily,consumption_entity:usage,compare_yesterday:true};
      const state=(state,unit)=>({state,attributes:{unit_of_measurement:unit},last_updated:"2026-03-08T19:24:00Z"});
      const calls=[];
      const hass={connected:true,config:{time_zone:"America/New_York"},
        locale:{language:"en-US",time_format:"24",number_format:"decimal_comma"},
        states:{[power]:state("2160","W"),[daily]:state("24200","Wh"),[usage]:state("19.4","kWh")},
        callService:()=>{throw Error("Unexpected control")},
        callWS:async q=>{
          calls.push(q);
          if(q.statistic_ids)return {[power]:[14,15].map(h=>({start:Date.UTC(2026,2,8,h+4),mean:2000}))};
          if(q.entity_ids[0]===power)return {[power]:[{s:"0.85",a:{unit_of_measurement:"kW"},lu:Date.now()/1000-360},
            {s:"unavailable",lu:Date.now()/1000}]};
          return {[daily]:[{...state("20.1","kWh"),last_updated:"2026-03-07T20:29:00Z"}]};
        }};
      const create=async(cfg,h)=>{
        const c=document.createElement(tag);
        document.body.append(c);
        await c.setConfig(cfg); c.hass=h; await tick();return c;
      };
      const c=await create(config,hass);
      const text=s=>c.qs("."+s).textContent;
      check(text("now")==="2,16 kW now" && text("generated")==="24,2 kWh","locale and units");
      check(text("comparison")==="Home used 19,4 kWh","usage");
      check(text("yesterday")==="Yesterday by 15:30 · 20,1 kWh","prior local time");
      check(calls.find(q=>q.entity_ids)?.end_time==="2026-03-07T20:30:00.000Z","DST cutoff");
      check(c.qs(".bars").children[15].hasAttribute("data-current"),"current hour");
      c.hass=hass;check(calls.length===2,"throttle");
      const set=p=>c.hass={...hass,states:{...hass.states,[power]:p,"sun.sun":{state:"below_horizon"}}};
      set(state("0","W"));check(text("now")==="Night · 0 W"&&!c.qs("[data-current]"),"night");
      set(state("2160","W"));set(state("unavailable"));
      check(text("now")==="Offline" && text("last").includes("15:24") && !c.qs("[data-current]"),"outage");
      check(c.qs(".bar[data-yield]")&&!c.qs("[data-producing]"),"cached history");
      set(state("2","kWh"));check(text("now")==="Invalid reading","wrong units");
      set(state("unknown"));check(text("now")==="Awaiting data","unknown");
      set(undefined);check(text("now")==="Sensor missing","missing");
      const basic={entity:power,generation_entity:daily};
      const offline=await create(basic,{...hass,states:{[power]:state("unavailable","W")}});
      check(offline.qs(".last").textContent.includes("850 W"),"recover last valid sample");
      check(offline.qs(".comparison").hidden&&offline.qs(".yesterday").hidden,"generation only");
      let finish;
      const delayed=await create(basic,{...hass,states:{[power]:state("unavailable")},
        callWS:()=>new Promise(resolve=>{finish=resolve})});
      delayed.hass=hass;
      finish({[power]:[{s:"123",a:{unit_of_measurement:"W"},lu:Date.now()/1000-60}]});
      await tick();
      check(delayed.lastPower.kw===2.16,"stale response");
      const small=state("245","W");
      small.attributes.hourly_power=Array(24).fill(null);
      small.attributes.hourly_power[14]=550;
      c.hass={...hass,states:{...hass.states,[power]:small},locale:{language:"en-US",time_format:"12"}};
      check(!c.qs("[data-current]")&&text("axis").includes("PM"),"no stale pulse and 12h labels");
      c.renderChart(small,Date.parse("2026-03-09T04:00:00Z"));
      check(!c.qs("[data-current]"),"midnight");
      for(const el of document.querySelectorAll(tag))el.remove();
    });
    if(errors.length)throw Error(errors.join("\n"));
    console.log("Solar history, outages, locale, comparisons, DST and animation markers passed");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
