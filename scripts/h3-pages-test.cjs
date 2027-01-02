// Synthetic editor inputs and HA states only. No HA or tablet traffic.
const {chromium}=require('playwright'),{buildSync}=require('esbuild');
const code=buildSync({stdin:{contents:'import "./src/cards/jelly-knob-card.js";import "./src/cards/jelly-scene-card.js";import "./src/h3-pages.js";',resolveDir:require('node:path').resolve(__dirname,'..')},bundle:true,write:false,format:'iife'}).outputFiles[0].text;
(async()=>{const browser=await chromium.launch({channel:process.env.JELLY_BROWSER || 'chrome',headless:true});
try {
const p=await browser.newPage({viewport:{width:1280,height:800},hasTouch:true});
await p.route('**/*',r=>r.request().url()==='https://test.invalid/dashboard/one'?r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><body style="margin:0">'}):r.abort());
p.on("pageerror",e=>{console.error(e.message);process.exitCode=1});
p.on("console",m=>console.log(m.text().slice(0,120)));
await p.goto('https://test.invalid/dashboard/one');
await p.addScriptTag({content:code});
await p.evaluate(async()=>{
  const assert=(test,msg)=>{if(!test)throw Error(msg)};
  customElements.define('jelly-sample-card',class extends HTMLElement{
    static getStubConfig(){return {name:'Demo'}}
    static getConfigElement(){const e=document.createElement('div'); e.setConfig=cfg=>e.cfg=cfg;return e}
    setConfig(cfg){this.attachShadow({mode:'open'}).textContent=cfg.name}
  });
  window.customCards.push({type:'jelly-sample-card',name:'Sample'});
  const C=customElements.get('jelly-pages-card');
  const editor=C.getConfigElement();
  let cfg=C.getStubConfig();
  editor.setConfig(cfg);
  document.body.append(editor);
  const root=editor.shadowRoot;
  editor.addEventListener("config-changed",e=>{cfg=structuredClone(e.detail.config);editor.setConfig(cfg)});
  const delay=ms=>new Promise(r=>setTimeout(r,ms));
  const field=(name,v)=>{const f=[...root.querySelectorAll('label')].find(l=>l.firstChild.textContent===name);assert(f,name);
    const t=f.lastChild;if(t.type==='checkbox')t.checked=v;else t.value=v;t.dispatchEvent(new Event('change'));};
  const click=name=>[...root.querySelectorAll('button')].find(b=>b.textContent===name).click();
  field("Title","Example");field("Show tabs",true);field("Layout","split");field("Add widget","jelly-sample-card");await delay(10);
  assert(cfg.floors.one.sections[0].cards.length===1,"add");
  field("Column","2");field("Column span","2");field("Row","2");field("Row span","3");
  await delay(10);
  editor.child.dispatchEvent(new CustomEvent("config-changed",{detail:{config:{...editor.child.cfg,name:"Changed"}}}));
  assert(cfg.floors.one.sections[0].cards[0].card.name==='Changed',"nested");
  click("+ Layout page");field("Path","test");click("Earlier page");click("Hide");click("Show");click("Remove empty page");
  assert(cfg.floors.one.sections[0].cards[0].column==="2 / 4" && cfg.floors.one.sections[0].cards[0].row==="2 / 5","placement");
  assert(cfg.visible_floors.join()==="one,two,three","reorder");
  const second=C.getConfigElement();second.setConfig(structuredClone(cfg));await delay(10);
  assert(second.child.cfg.name==="Changed","reopen");
  editor.remove();
  const views=customElements.get('ll-strategy-dashboard-jelly-pages').generate(cfg).views;
  const el=document.createElement('jelly-pages-card');el.setConfig(views[1].cards[0]);document.body.appendChild(el);
  el.hass={connected:true,states:{},config:{time_zone:'UTC'}};await delay(250);
  assert(el._index===0,"direct page");
  const q=s=>el.shadowRoot.querySelector(s);
  assert(q('.ttl').textContent==="Example","title");
  assert(q('jelly-sample-card').shadowRoot.textContent.startsWith('Changed'),"mounted");
  q('.dot[data-i="2"]').click();await delay(400);
  assert(location.pathname==="/dashboard/three" && el._index===2,"wrap");
  history.back();await delay(400);
  assert(location.pathname==="/dashboard/one" && el._index===0,"back");
  history.forward();await delay(400);
  assert(location.pathname==="/dashboard/three" && el._index===2,"forward");
  console.log("Pages visual save/reopen and routing passed");
  el.remove();
  const layout=document.createElement('jelly-layout-card');layout.setConfig(cfg.floors.one);layout.hass=el.hass;document.body.appendChild(layout);await delay(50);
  assert(layout.shadowRoot.querySelector("jelly-sample-card").getBoundingClientRect().height>120, "standalone");
  console.log("Standalone layout passed");
  layout.remove();
  const calls=[];
  const climate={state:"cool",attributes:{temperature:23,current_temperature:25,min_temp:16,max_temp:30}};
  const hass={connected:true,states:{"climate.a":climate,"climate.b":climate,"switch.fixture":{state:"off",attributes:{}}},
    config:{time_zone:"UTC",unit_system:{temperature:"°C"}},language:"en",locale:{language:"en"},
    callService:(...args)=>{calls.push(args);return Promise.resolve()}};
  const config={...views[0].cards[0],sync_url:false,page:"one",floor_sleep:false,
    contacts:[{extension:"123",name:"Demo"}],floors:{...cfg.floors,
      one:{preset:"split",sections:[{kind:"main",columns:2,cards:[
        {card:{type:"custom:jelly-knob-card",entity:"climate.a",partner:"climate.b",cooling_arc:true},row:"1",column:"1"},
        {card:{type:"custom:jelly-scene-card",lighting_only:true,entries:[{entity:"scene.example",name:"Sample",match_on:["switch.fixture"]}]},row:"1",column:"2"}
      ]}]}}};
  for(const mode of ["property","ancestor","visible"]){
    const container=document.createElement(mode==="ancestor"?"hui-card-preview":"section");
    const pages=document.createElement("jelly-pages-card");
    pages.preview=mode==="property";
    pages.setConfig(config);pages.hass=hass;container.append(pages);document.body.append(container);
    let panelWarnings=0;
    pages.addEventListener("hass-notification",()=>panelWarnings++);
    await delay(200);
    const knob=pages.shadowRoot.querySelector("jelly-knob-card");
    const scenes=pages.shadowRoot.querySelector("jelly-scene-card");
    const tryControls=async()=>{
      knob.restorePair([23,24]);
      await scenes.hass.callService("scene","turn_on",{entity_id:"scene.example"});
      pages.callPanel("123","one");
    };
    await tryControls();
    if(mode==="visible"){
      assert(calls.length===3 && calls[2][1]==="apply" && calls[2][2].entities["switch.fixture"]==="on","live adapters");
      assert(panelWarnings===1,"unconfigured tablet notice");
      calls.length=0;panelWarnings=0;
      pages.hass={...hass,connected:false};await tryControls();
      assert(!calls.length && !panelWarnings,"disconnected");
      pages.hass=hass;
      pages._go(1,false);await tryControls();await delay(400);await tryControls();
    }
    assert(!calls.length && !panelWarnings,"preview or inactive dispatch: "+mode);
    container.remove();await tryControls();
    assert(!calls.length && !panelWarnings,"detached dispatch");
  }
  console.log("Paired undo, lighting-only scenes, calls and preview guards passed");
});
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
