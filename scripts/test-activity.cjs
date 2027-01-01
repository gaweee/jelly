const {chromium} = require("playwright");
const path = require("node:path");
(async () => {
  const browser = await chromium.launch({channel:process.env.JELLY_BROWSER || "chrome"});
  try {
    const p = await browser.newPage();
    await p.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-activity-card.js"),type:"module"});
    await p.evaluate(async () => {
      const check = (ok,msg) => { if (!ok) throw Error(msg); };
      const tick = () => new Promise(resolve=>setTimeout(resolve,10));
      const tag = "jelly-activity-card";
      const card = document.createElement(tag);
      let callback, requests = [], stopped = 0, pending;
      const hass = {
        user:{id:"test"}, connected:true,locale:{language:"en",date_format:"YMD",time_format:"24",time_zone:"server"},
        config:{time_zone:"UTC"}, states:{"light.a":{},"light.b":{},"fan.c":{},"sensor.d":{}},
        entities:{"light.a":{device_id:"d1"},"light.b":{area_id:"other",device_id:"d1"},"fan.c":{area_id:"here"}},
        devices:{d1:{area_id:"here"}},
        connection:{async subscribeEvents(fn) {callback=fn;return ()=>stopped++}},
        callWS(req) { requests.push(req.entity_ids); return new Promise(r=>pending=r); }
      };
      const cfg = {areas:["here"],domains:["light"],entities:["sensor.d"],name:"Room"};
      card.preview=true;
      document.body.append(card);
      await card.setConfig(cfg);
      card.hass=hass;
      const text=()=>card.shadowRoot.querySelector(".activity-list").textContent;
      const status=()=>card.shadowRoot.querySelector(".status").textContent;
      check(status()==="Sample events" && text().includes("light.a") && !requests.length && !callback,"preview");
      card.preview=false;
      await card.setConfig(cfg); await tick();
      check(requests[0].join() === "light.a,sensor.d","area inheritance, entity override and included entity");
      const ts = Date.now()-2500;
      callback({data:{entity_id:"light.a",old_state:{state:"off"},new_state:{state:"on",last_updated:new Date(ts).toISOString()}}});
      pending({"light.a":[{s:"off",lu:ts/1000-60},{s:"on",lu:ts/1000}],
        "sensor.d":[{s:"2",lu:ts/1000-30},{s:"3",lu:ts/1000-15}]});
      await tick();
      check(card._events.length===2 && card._events[0].entityId==="light.a" && text().includes("turned"),"merge and deduplicate");
      check(card._format(Date.UTC(2026,2,4,18,5),Date.UTC(2026,2,4,18,6)).includes("2026-03-04 18:05"),"timestamp");
      card.hass={...hass,locale:{language:"en-US",time_format:"12",date_format:"DMY"}};
      check(card._format(Date.UTC(2026,2,4,18,5),Date.UTC(2026,2,4,18,6)).includes("04/03/2026 6:05 PM"),"preferences");
      await card.setConfig({entities:["fan.c"],domains:["light"]}); await tick();
      check(requests[1].join()==="fan.c","explicit only");
      pending({});await tick();
      check(status()==="No history returned","missing history");
      card.hass={...hass,connected:false};card.hass=hass;await tick();
      check(requests.length===3,"reconnect");
      card.remove();pending({});await tick();
      check(stopped===3 && !card._events.length,"cleanup");
    });
    console.log("Activity preview, area selection, merge, time, empty history and reconnect passed.");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
