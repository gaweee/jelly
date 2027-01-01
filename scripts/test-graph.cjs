const {chromium}=require("playwright");
const path=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
  const {historyPoints,series,numeric}=await import("../src/utils/graph-history.js");
  const base=Date.UTC(2026,2,1);
  assert.equal(numeric("5 lux"),null);
  assert.equal(numeric(""),null);
  assert.equal(numeric("0"),0);
  const pts=historyPoints([{lu:base/1000,s:"5"},{lu:base/1000+1,s:"unknown"},
    {last_changed:new Date(base+2000).toISOString(),state:"10"}]);
  const result=series(pts,base,base+10000,1);
  assert.deepEqual(result.plot.map(p=>p.y),[5,null,10]);
  assert.deepEqual(result.stats,{min:5,max:10,average:7.5});
  const stats=historyPoints([{start:base,mean:10},{start:base+7200000,mean:8}],3600000);
  assert.deepEqual(stats.map(p=>p.y),[10,null,8]);
  const browser=await chromium.launch({channel:process.env.JELLY_BROWSER||"chrome"});
  try{
    const page=await browser.newPage({hasTouch:true,timezoneId:"UTC"});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",r=>r.abort());
    await page.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-sensor-graph.js"),type:"module"});
    await page.evaluate(async()=>{
      await customElements.whenDefined("jelly-sensor-graph");
      window.c=document.createElement("jelly-sensor-graph");
      c.style.cssText="display:block;width:480px;height:248px";
      document.body.append(c);
      window.a="sensor.first";window.b="sensor.second";
      window.check=(v,m)=>{if(!v)throw Error(m)};
      window.config={entity:a,entity2:b,range:"24h",name:"Room",label:"Temperature",label2:"Humidity",summary:true};
      const now=Date.now();
      window.states={
        [a]:{state:"unavailable",last_updated:now-6*3600000,attributes:{unit_of_measurement:"°C"}},
        [b]:{state:"58",last_updated:now-3600000,attributes:{unit_of_measurement:"%"}}
      };
      window.rows=id=>id===a?[[12,20],[8,24],[6,"unavailable"]]:[[12,66],[1,58]];
      window.historyFor=id=>rows(id).map(([hours,s])=>({lu:now/1000-hours*3600,s:String(s)}));
      window.requests=[];
      window.h={connected:true,states,locale:{language:"en-GB",time_format:"24"},config:{time_zone:"Asia/Singapore"},
        callWS:async msg=>{
          const id=msg.entity_ids[0];
          requests.push(msg);
          return {[id]:historyFor(id)};
        }};
      await c.setConfig(config);
      c.hass=h;
    });
    await page.waitForFunction(()=>c._chart && !c._loading);
    await page.evaluate(async()=>{
      const text=c.$readings.textContent;
      check(text.includes("Temperature") && text.includes("Humidity") && !text.includes("Room"),"independent labels");
      check(text.includes("Last 24 °C")&&text.includes("Unavailable")&&text.includes("Avg 22"),"outage labels");
      check(c._series[0].plot.at(-1).y===null && c._series[0].last.y===24,"outage retained");
      check(c._fmt.label(Date.UTC(2026,0,1,1,30))==="09:30","HA time zone");
      check(c._chart.scales.y2 && !c._chart.data.datasets[0].spanGaps,"independent axes and gaps");
      c.hass={...h,states:{...states,[a]:{...states[a],state:"26",last_updated:Date.now()}}};
      check(c._series[0].plot.at(-1).y===26 && c._series[0].plot.at(-2).y===null,"recovery");
      check(requests.length===2,"live updates without history refetch");
    });
    for(const [key,hours] of [["3d",72],["5d",120],["7d",168],["24h",24]]){
      await page.locator('[data-range="'+key+'"]').tap();
      await page.waitForFunction(k=>!c._loading&&c._range===k,key);
      assert.equal(await page.evaluate(()=>{const m=requests.at(-1);return (Date.parse(m.end_time)-Date.parse(m.start_time))/3600000}),hours);
    }
    for(const width of [240,300,350,410,570]){
      const fit=await page.evaluate(async width=>{
        c.style.width=width+"px";
        await new Promise(r=>setTimeout(r,100));
        const card=c.qs(".card");
        return card.scrollHeight<=card.clientHeight+1&&card.scrollWidth<=card.clientWidth+1&&c.$canvas.clientHeight>=48;
      },width);
      assert.ok(fit,"layout "+width);
    }
    await page.evaluate(async()=>{
      const tick=()=>new Promise(r=>setTimeout(r,40));
      let delayed;
      c.hass={...h,callWS:async msg=>{
        const id=msg.entity_ids[0];
        if (id===a) return new Promise(r=>delayed=r);
        return {[id]:historyFor(id)};
      }};
      await c.setConfig({entity:a,range:"3d"});
      await c.setConfig({entity:b,range:"7d"});
      await tick();
      delayed({[a]:historyFor(a)});
      await tick();
      check(c._series.length===1&&c._series[0].unit==="%"&&c._series[0].stats.max===66,"stale request");
      c.hass={...h,callWS:async()=>({}),callApi:async()=>[[]]};
      await c.setConfig({entity:a,range:"5d"});
      await tick();
      check(!c._chart&&c.$empty.textContent.includes("No sensor history"),"empty");
      c.hass={...h,callWS:async()=>({}),callApi:async()=>[historyFor(b)]};
      await c.setConfig({entity:b,range:"3d"});
      await tick();
      check(c._chart&&c._series[0].stats.min===58,"REST fallback");
      c.hass={...h,states:{[b]:{...states[b],last_changed:Date.now()-10*86400000}},
        callWS:async()=>({[b]:[{lu:Date.now()-10*86400000,s:"58"}]})};
      await c.setConfig({entity:b,range:"24h"});
      await tick();
      check(c._series[0].plot.length===2 && c._series[0].plot.every(p=>p.y===58),"unchanged sensor");
      c.remove();document.body.append(c);await tick();
      check(c._chart,"reconnect");
    });
    assert.deepEqual(errors,[]);
    console.log("Graph gaps, summaries, recovery, profiles, range controls, responsive layouts and history fallback passed.");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
