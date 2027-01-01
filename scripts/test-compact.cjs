const {chromium}=require("playwright");
const path=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({channel:process.env.JELLY_BROWSER||"chrome"});
 try {
  for(const file of ["jelly.js","cards/jelly-generic-card.js","cards/jelly-toggle-card.js"]){
   const p=await browser.newPage({hasTouch:true});
   p.setDefaultTimeout(3000);
   await p.route("**/*",r=>r.abort());
   await p.addScriptTag({path:path.resolve(__dirname,"../dist",file),type:"module"});
   await p.evaluate(async()=>{
    await customElements.whenDefined("jelly-generic-card");
    const picker=window.customCards.map(x=>x.type);
    if (picker.includes("jelly-generic-card") || picker.filter(x=>x==="jelly-toggle-card").length!==1) throw Error("Incorrect picker");
    window.calls=[];
    window.update=state=>{
      for(const c of document.querySelectorAll("jelly-generic-card,jelly-toggle-card")){
        c.hass={connected:true,states:state?{"light.test":{entity_id:"light.test",state,attributes:{}}}:{},
          callService:(...args)=>calls.push(args)};
      }
    };
    for(const tag of ["jelly-generic-card","jelly-toggle-card"]){
      const c=document.createElement(tag);
      c.style.cssText="width:180px;height:56px";
      document.body.append(c);
      await c.setConfig({entity:"light.test",name:"A very long reading lamp name",compact:tag==="jelly-toggle-card"});
    }
    update("off");
   });
   for(const tag of ["jelly-generic-card","jelly-toggle-card"]){
    const card=p.locator(tag),button=card.getByRole("switch");
    assert.ok(await card.evaluate(c=>c.getCardSize()===1 && c.qs(".title").getBoundingClientRect().right<c.qs(".toggle").getBoundingClientRect().left));
    await card.locator(".title").tap();
    await button.tap();
    await p.evaluate(()=>update("on"));
    await button.press("Space");
    assert.deepEqual(await p.evaluate(()=>calls.splice(0)),Array(2).fill(["homeassistant","toggle",{entity_id:"light.test"}]));
    for(const state of ["unavailable","unknown",null]){
      await p.evaluate(s=>update(s),state);
      assert.equal(await button.count(),0);
    }
    await p.evaluate(()=>update("off"));
   }
   await p.evaluate(async()=>{
    const c=document.querySelector("jelly-toggle-card");
    c.style.height="200px";
    await c.setConfig({entity:"light.test"});
   });
   await p.locator("jelly-toggle-card .content").tap();
   await p.waitForTimeout(350);
   assert.equal(await p.evaluate(()=>calls.length),1);
   await p.close();
  }
  console.log("Legacy URL, compact and full Toggle, state handling, tap targets and keyboard passed.");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
