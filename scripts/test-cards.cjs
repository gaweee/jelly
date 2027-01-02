// Run in a blank browser. No real HA connection, accounts or device operations.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const tags=require('../dist/cards/index.json');
const collection=[...tags,'jelly-pages-card','jelly-layout-card','jelly-home-card','jelly-apple-tv-card','jelly-overview-card'].sort();
const path=require('node:path');
// Deliberately cover each schema with typed inputs and distinct linked entities.
const edits={
  'jelly-activity-card':{entities:['light.fixture'],max_hours:12,areas:["office"]},
  'jelly-agenda-card':{entity:'calendar.fixture',weeks:'5',show_location:true},
  'jelly-camera-card':{entity:'camera.fixture',name:'Example',cameras:['camera.garden'],refresh_interval:'0',fit:'contain',position:'right',tap_action:'more-info',show_name:false,show_timestamp:false},
  'jelly-clock-card':{time_format:'12',time_zone:'UTC',subtitle:'Example',invert:true},
  'jelly-curtain-card':{name:'Example',mode:'layered',slat_control:true,layers:{entity:'cover.fixture',name:'Sheer',role:'day'}},
  'jelly-device-card':{entity:'fan.fixture',name:'Example',connectivity_entity:'binary_sensor.connected',card_units:4},
  'jelly-group-toggle-card':{entity:'group.fixture',name:'Example',dense:true},
  'jelly-image-card':{name:'Example',fit:'contain',position:'right top',card_units:3},
  'jelly-knob-card':{entity:'light.fixture',step:5,reverse:true},
  'jelly-printer-card':{entity:'sensor.fixture_status'},
  'jelly-scene-card':{name:'Example',entries:{entity:'scene.fixture',name:'Scene',icon:'mdi:lamp'}},
  'jelly-sensor-graph':{entity:'sensor.fixture',entity2:'sensor.aux',range:'7d',label:'Indoor',label2:'Outdoor',summary:true},
  'jelly-sip-card':{name:'Example',entries:{name:'Phone',icon:'mdi:phone',url:'sip:example@example.invalid'}},
  'jelly-solar-card':{entity:'sensor.power',generation_entity:'sensor.energy',consumption_entity:'sensor.usage',compare_yesterday:true},
  'jelly-toggle-card':{entity:'light.fixture',compact:false,icon:'mdi:lamp',name:'Example'},
  'jelly-tv-card':{entity:'media_player.fixture',name:'Example'},
  'jelly-vacuum-card':{entity:'vacuum.fixture',battery_entity:'sensor.battery',name:'Example'},
  'jelly-weather-card':{entity:'weather.fixture',days:'7',show_precip:false,show_humidity:true,show_feels_like:true}
};
assert.deepEqual(Object.keys(edits).sort(),tags);
const file=t=>path.resolve(__dirname,'../dist',t?'cards/'+t+'.js':'jelly.js');
async function run(){
  const browser=await chromium.launch({channel:process.env.JELLY_BROWSER || 'chrome',headless:true});
  const failures=[];
  try {
    const page=await browser.newPage();
    await page.route('**/*',r=>r.request().url()==='https://cards.invalid/'?
      r.fulfill({contentType:'text/html',body:'<!doctype html><html><head></head><body></body></html>'}):r.abort());
    page.on('pageerror',e=>failures.push(e.message));
    for(const tag of tags){
      await page.goto('https://cards.invalid/');
      await page.addScriptTag({path:file(tag),type:'module'});
      try{
        await page.evaluate(async ({tag,fields})=>{
          const check=(value,msg)=>{if(!value)throw Error(tag+' '+msg)};
          const ctor=customElements.get(tag);
          check(ctor&&window.customCards.length===1&&window.customCards[0].type===tag,'picker registration');
          const calls=[];
          const hass={states:{},config:{time_zone:'UTC',unit_system:{temperature:'°C'}},locale:{language:'en'},
            connected:true,callService:(...args)=>calls.push(args),callApi:()=>{calls.push('api');return Promise.resolve([])},
            callWS:async()=>{calls.push('ws');return {}},connection:{subscribeMessage:async()=>{calls.push('subscribe');return ()=>{}},subscribeEvents:async()=>{calls.push('events');return ()=>{}}}};
          const config={...await ctor.getStubConfig(hass),type:'custom:'+tag,custom_unknown:42};
          const card=document.createElement(tag);
          card.preview=true;
          document.body.appendChild(card);
          await card.setConfig(config);card.hass=hass;
          check(card.shadowRoot,'missing preview');
          const editor=await ctor.getConfigElement();
          editor.hass=hass;editor.setConfig(config);document.body.appendChild(editor);
          // Model HA form events and echo serialized saves back into the editor.
          let saved;
          editor.addEventListener('config-changed',e=>saved=JSON.parse(JSON.stringify(e.detail.config)));
          const root=el=>el.shadowRoot||el;
          const match=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
          function control(scope,key){
            const form=[...scope.querySelectorAll('ha-form')].find(f=>f.schema?.some(s=>s.name===key));
            check(form,'missing control '+key);
            return form;
          }
          function visit(el,values,write,list){
            for(const [key,value] of Object.entries(values)){
              if(key==='layers'||key==='entries'){
                if(write) root(el).querySelector('.add-btn').click();
                check(saved[key]?.length===(config[key]?.length||0)+1,'add '+key);
                visit(el,value,write,key);
                continue;
              }
              const scope=list?[...root(el).querySelectorAll('.entry-row')].at(-1):root(el);
              const form=control(scope,key);
              if(write){
                saved=undefined;
                form.dispatchEvent(new CustomEvent('value-changed',{
                  detail:{value:{...form.data,[key]:value}},bubbles:true
                }));
                check(saved?.type===config.type&&saved.custom_unknown===42,'edit dropped config '+key);
                el.setConfig(structuredClone(saved));
              }else{
                check(match(form.data[key],value),'reopened control '+key);
              }
              check(match((list?saved[list].at(-1):saved)[key],value),'saved value '+key);
            }
          }
          visit(editor,fields,true);
          editor.remove();
          const reopened=await ctor.getConfigElement();
          check(reopened!==editor,'editor reused');
          reopened.setConfig(structuredClone(saved));reopened.hass=hass;
          document.body.appendChild(reopened);
          visit(reopened,fields,false);
          await card.setConfig(saved);
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          check(calls.length===0,'unexpected preview actions '+JSON.stringify(calls));
          reopened.remove();card.remove();
        },{tag,fields:edits[tag]});
      }catch(e){failures.push(tag+': '+e.message.slice(0,240));}
    }
    await page.goto('https://cards.invalid/');
    for(const tag of tags) await page.addScriptTag({path:file(tag),type:'module'});
    await page.addScriptTag({path:file(),type:'module'});
    assert.deepEqual(await page.evaluate(()=>window.customCards.map(c=>c.type).sort()),collection);
    await page.goto('https://cards.invalid/');
    await page.addScriptTag({path:file(),type:'module'});
    assert.deepEqual(await page.evaluate(()=>window.customCards.map(c=>c.type).sort()),collection);
    // Composite cards depend on child widgets in the full collection.
    await page.evaluate(async types=>{
      const calls=[];
      const hass={states:{},connected:true,config:{time_zone:"UTC",unit_system:{temperature:"°C"}},
        locale:{language:"en"},language:"en",callService:async (...args)=>calls.push(args),
        callWS:async()=>[],entities:{},devices:{},localize:()=>""};
      for (const tag of types) {
        const ctor=customElements.get(tag);
        const cfg=await ctor.getStubConfig(hass);
        const card=document.createElement(tag);
        card.preview=true;
        await card.setConfig(cfg);
        card.hass=hass;
        const editor=await ctor.getConfigElement();
        editor.hass=hass;
        editor.setConfig(structuredClone(cfg));
        document.body.append(card,editor);
        await new Promise(r=>setTimeout(r,100));
        if(!card.shadowRoot || !(editor.shadowRoot||editor).childElementCount || calls.length)
          throw Error(tag+" incomplete preview or editor");
        card.remove();editor.remove();
      }
    },collection.filter(tag=>!tags.includes(tag)));
    await page.evaluate(async()=>{
      const layout=document.createElement('jelly-layout-card');
      const entity_id='vacuum.demo_cleaner';
      const card={type:'custom:jelly-vacuum-card',entity:entity_id,
        battery_entity:'sensor.demo_battery',demo_data:true};
      layout.setConfig({sections:[{kind:'main',columns:1,cards:[{card}]}]});
      let calls=0;
      layout.hass={states:{},config:{time_zone:'UTC'},connected:true,callService:()=>calls++};
      document.body.append(layout);
      const delay=t=>new Promise(r=>setTimeout(r,t));
      await delay(400);
      const demo=layout.shadowRoot.querySelector('jelly-vacuum-card[data-demo]');
      for(const [action,state] of [['start','cleaning'],['pause','paused'],['return_to_base','returning']]){
        await demo.hass.callService('vacuum',action,{entity_id});
        if(demo.hass.states[entity_id].state!==state)throw Error('Simulation failed '+action);
      }
      await delay(2700);
      if(calls || demo.hass.states[entity_id].state!=='docked')throw Error('Isolated dock simulation');
      layout.remove();
    });
    assert(!tags.includes('jelly-placeholder-card'));
    for (const source of [null,'jelly-placeholder-card']) {
      if (source) {
        await page.goto('https://cards.invalid/');
        await page.addScriptTag({path:file(source),type:'module'});
      }
      assert(await page.evaluate(()=>{
        const card=document.createElement('jelly-placeholder-card');
        card.setConfig({widget:"Camera"});
        return card.textContent.includes("Camera") && card.textContent.includes("retired")
          && !(window.customCards||[]).some(c=>c.type==='jelly-placeholder-card');
      }));
    }
    await page.goto('https://cards.invalid/');
    await page.addScriptTag({path:file(),type:'module'});
    assert(!tags.includes('jelly-hvac-card') && tags.includes('jelly-knob-card'));
    for (const source of [null,'jelly-hvac-card']) {
      if (source) {
        await page.goto('https://cards.invalid/');
        await page.addScriptTag({path:file(source),type:'module'});
      }
      assert(await page.evaluate(async()=>{
        const card=document.createElement('jelly-hvac-card');
        document.body.append(card);
        let calls=0;
        card.setConfig({entity:'climate.fixture'});
        card.hass={states:{'climate.fixture':{state:'cool',attributes:{temperature:24}}},callService:()=>calls++};
        await new Promise(resolve=>setTimeout(resolve,300));
        return !calls && card.textContent.includes('Jelly Knob') && card.textContent.includes('climate.fixture')
          && !(window.customCards||[]).some(c=>c.type==='jelly-hvac-card');
      }));
    }
    assert.deepEqual(failures,[]);
    console.log(tags.length,'standalone registrations, preview/editor round trips, co-installation and aggregate bundle passed.');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
