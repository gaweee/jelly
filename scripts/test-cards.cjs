// Run in a blank browser. No real HA connection, accounts or device operations.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const tags=require('../dist/cards/index.json');
const path=require('node:path');
const fs=require('node:fs');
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
        await page.evaluate(async tag=>{
          const check=(value,msg)=>{if(!value)throw Error(tag+' '+msg)};
          const ctor=customElements.get(tag);
          check(ctor&&window.customCards.length===1&&window.customCards[0].type===tag,'picker registration');
          const calls=[];
          const hass={states:{},config:{time_zone:'UTC',unit_system:{temperature:'°C'}},locale:{language:'en'},
            connected:true,callService:(...args)=>calls.push(args),callApi:()=>{calls.push('api');return Promise.resolve([])},
            callWS:async()=>{calls.push('ws');return {}},connection:{subscribeEvents:async()=>{calls.push('events');return ()=>{}}}};
          const config={...await ctor.getStubConfig(hass),type:'custom:'+tag,custom_unknown:42};
          const card=document.createElement(tag);
          card.preview=true;
          document.body.appendChild(card);
          await card.setConfig(config);card.hass=hass;
          check(card.shadowRoot,'missing preview');
          const editor=await ctor.getConfigElement();
          editor.hass=hass;editor.setConfig(config);document.body.appendChild(editor);
          let changed;
          editor.addEventListener('config-changed',e=>changed=e.detail.config);
          const root=editor.shadowRoot||editor;
          const field=root.querySelector('ha-textfield');
          const form=root.querySelector('ha-form');
          if(field && editor.localName!=='jelly-card-editor'){
            field.value='Example';field.dispatchEvent(new Event('change',{bubbles:true}));
          } else if(form){
            check(form.schema?.length,'empty schema');
            const key=form.schema.find(x=>x.name==='name'||x.name==='title')?.name || form.schema[0].name;
            form.dispatchEvent(new CustomEvent('value-changed',{detail:{value:{...form.data,[key]:'Example'}},bubbles:true}));
          } else throw Error('No editor controls');
          check(changed&&changed.type===config.type&&changed.custom_unknown===42,'edit dropped config');
          editor.setConfig(changed);
          await card.setConfig(changed);
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          check(calls.length===0,'unexpected preview actions '+JSON.stringify(calls));
          editor.remove();card.remove();
        },tag);
      }catch(e){failures.push(tag+': '+e.message.slice(0,240));}
    }
    await page.goto('https://cards.invalid/');
    for(const tag of tags) await page.addScriptTag({path:file(tag),type:'module'});
    await page.addScriptTag({path:file(),type:'module'});
    assert.deepEqual(await page.evaluate(()=>window.customCards.map(c=>c.type).sort()),tags);
    await page.goto('https://cards.invalid/');
    await page.addScriptTag({path:file(),type:'module'});
    assert.deepEqual(await page.evaluate(()=>window.customCards.map(c=>c.type).sort()),tags);
    assert.deepEqual(failures,[]);
    console.log(tags.length,'standalone registrations, preview/editor round trips, co-installation and aggregate bundle passed.');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
