const {chromium}=require("playwright");
const path=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:process.env.JELLY_BROWSER||"chrome"});
  try {
    const p=await browser.newPage({timezoneId:"America/Los_Angeles"});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.route("**/*",r=>r.abort());
    await p.clock.install({time:new Date("2027-01-01T16:05:00Z")});
    await p.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-weather-card.js"),type:"module"});
    const layouts=await p.evaluate(async()=>{
      const tag="jelly-weather-card";
      await customElements.whenDefined(tag);
      const check=(value,msg)=>{if(!value) throw Error(msg)};
      const cfg=window.cfg={type:"custom:"+tag,entity:"weather.test",days:"5",show_humidity:true,show_feels_like:true};
      const c=window.card=document.createElement(tag);
      document.body.append(c);
      const rows=window.rows=Array.from({length:7},(_,i)=>({datetime:"2027-01-0"+(i+2),temperature:30+i,
        templow:20+i,precipitation_probability:i*10,condition:"rainy"}));
      const data=window.data=forecast=>({connected:true,config:{time_zone:"Asia/Singapore",unit_system:{temperature:"°F"}},
        locale:{language:"en-US"},states:{[cfg.entity]:{entity_id:cfg.entity,state:"rainy",
        attributes:{temperature:25,temperature_unit:"°C",humidity:0,apparent_temperature:30,forecast}}}});
      const q=s=>c.qs(s),text=s=>q(s).textContent;
      await c.setConfig(cfg);c.hass=data(rows);
      check(text(".value")==="77°F"&&text(".extra").includes("86°F")&&text(".extra").includes("0%"),"units");
      check(text(".hilo")==="↑86°  ↓68°"&&q("[data-today]"),"local day");
      const column=q(".forecast-day");
      c.hass=data(rows);check(q(".forecast-day")===column,"do not restart animation");
      c.hass=data(rows.slice(1));check(!text(".hilo")&&!q("[data-today]"),"tomorrow");
      c.hass=data([{datetime:"bad"},rows[1],{...rows[0],datetime:"2027-01-01T17:00:00Z"},
        rows[0],{datetime:"2026-12-31"}]);
      check(q(".forecast").children.length===2&&q(".forecast-day").hasAttribute("data-today"),"sort and deduplicate");
      c.hass=data([{...rows[0],temperature:"unknown",templow:null,precipitation_probability:125}]);
      check(!q(".candle-body")&&text(".forecast-precip")==="—"&&!/NaN|undefined/.test(text(".forecast")),"invalid");
      c.hass={...data(rows),locale:{language:"fr-FR"},formatEntityState:()=>"Pluie"};
      check(text(".title")==="Pluie"&&text(".forecast-day-label").includes("aujourd"),"locale");
      let count=0;
      for(const days of ["3","5","7"]){
        await c.setConfig({...cfg,days});c.hass=data(rows);
        check(q(".forecast").children.length===Number(days),"length");
        for(const w of [240,320,376,472])for(const h of [250,294]){
          c.style.cssText="display:block;width:"+w+"px;height:"+h+"px";
          const panel=q(".card");
          check(panel.scrollHeight<=panel.clientHeight+1&&panel.scrollWidth<=panel.clientWidth+1&&
            q(".forecast-candle-wrap").clientHeight>0,"overflow "+[w,h,days]);
          count++;
        }
      }
      const editor=await c.constructor.getConfigElement();
      editor.hass=c.hass;editor.setConfig(cfg);document.body.append(editor);
      const form=(editor.shadowRoot||editor).querySelector("ha-form");
      const change=value=>form.dispatchEvent(new CustomEvent("value-changed",{detail:{value:{...form.data,...value}}}));
      change({days:"7",show_precip:false});change({show_forecast:false});
      check(!form.schema.some(f=>["days","show_precip"].includes(f.name)),"conditional editor");
      change({show_forecast:true});
      check(form.data.days==="7"&&form.data.show_precip===false,"retain settings");
      await c.setConfig({...cfg,show_forecast:false});
      check(c.getCardSize()===2&&!text(".hilo")&&!q(".forecast-day"),"compact");
      editor.remove();
      window.tries=0;window.stops=0;
      window.live={...data(undefined),connection:{subscribeMessage:async cb=>{
        if(++window.tries===1)throw Error("transient");
        window.deliver=cb;cb({forecast:rows});return ()=>window.stops++;
      }}};
      c.hass=live;
      await c.setConfig(cfg);
      return count;
    });
    await p.clock.fastForward(31000);
    assert.deepEqual(await p.evaluate(()=>[tries,card.qs(".forecast").children.length]),[2,5]);
    await p.clock.fastForward(86400000);
    assert.equal(await p.evaluate(()=>card.qs(".hilo").textContent),"↑88°  ↓70°");
    await p.evaluate(async()=>{
      const old=deliver;
      card.hass={...live,connected:false};
      old({forecast:rows});
      if(card.qs(".forecast-day"))throw Error("stale response");
      card.hass=live;
      await new Promise(requestAnimationFrame);
      card.remove();
    });
    assert.deepEqual(await p.evaluate(()=>[tries,stops]),[3,2]);
    assert.deepEqual(errors,[]);
    console.log("Weather dates, units, locale, validation, editor, retry, reconnect and "+layouts+" layouts passed");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
