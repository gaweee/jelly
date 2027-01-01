// Exercise the standalone module against in-memory Home Assistant states only.
const {chromium}=require("playwright");
const path=require("node:path");
const assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch({channel:process.env.JELLY_BROWSER||"chrome"});
 try {
  const p=await b.newPage({hasTouch:true});
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  await p.route("**/*",r=>r.abort());
  await p.addScriptTag({path:path.resolve(__dirname,"../dist/cards/jelly-group-toggle-card.js"),type:"module"});
  await p.evaluate(async()=>{
    await customElements.whenDefined("jelly-group-toggle-card");
    window.c=document.createElement("jelly-group-toggle-card");
    c.style.cssText="display:block;width:330px;height:250px";
    document.body.append(c);
    window.calls=[];
    window.rows=["light.a","light.b","light.c"];
    window.set=async(config,states=["on","off","unavailable"],group="on",members=rows)=>{
      const data={};
      if(group)data["light.room"]={entity_id:"light.room",state:group,attributes:{entity_id:members}};
      rows.forEach((id,i)=>{if(states[i])data[id]={entity_id:id,state:states[i],attributes:{}}});
      await c.setConfig(config);
      c.hass={states:data,connected:true,callService:(...args)=>calls.push(args)};
    };
  });
  const matrix=await p.evaluate(async()=>{
    const results=[];
    const run=async(...args)=>{
      await set(...args);
      c._handleMasterToggle();
      results.push(calls.splice(0));
    };
    const group={entity:"light.room"},explicit={entities:rows};
    await run(group);
    await run({...group,entities:[rows[1]]});
    await run({...group,exclude_from_master:[rows[0]]});
    await run(explicit);
    await run(explicit,["off","off","unknown"]);
    await run({...explicit,exclude_from_master:rows});
    await run(group,[],null);
    await run(group,[],"unknown");
    await run(group,[],"off",[]);
    await run({...explicit,exclude_from_master:[rows[0]]},["on","off",null]);
    c._handleMemberToggle(rows[0],c.qs(".member-row"));
    results.push(calls.splice(0));
    return results;
  });
  const expected=(service,entity_id)=>[["homeassistant",service,{entity_id}]];
  const group=expected("toggle","light.room"),onlyB=expected("turn_on",["light.b"]);
  assert.deepEqual(matrix,[group,group,onlyB,expected("turn_off",["light.a","light.b"]),
    expected("turn_on",["light.a","light.b"]),[],[],[],group,onlyB,expected("toggle","light.a")]);
  console.log("11 group, row, exclusion and availability command cases passed.");
  await p.evaluate(async()=>{
    const check=(ok,label)=>{if(!ok)throw Error(label)};
    const reset=()=>{c.remove();document.body.append(c);calls.length=0};
    reset();
    const [a,b]=rows;
    await set({entities:[{entity:a,name:"First"},a,b]});
    check(c.$memberList.querySelectorAll(".member-row").length===2 &&
      c.qs(".member-name").textContent==="First","first unique row");
    check(c.$card.hasAttribute("data-mixed"),"partial state");
    c._handleMasterToggle();
    check(calls.length===1 && calls[0][2].entity_id.join()===[a,b].join(),"unique explicit targets");
    reset();
    await set({entity:"light.room",exclude_from_master:[b]},undefined,"on",[a,a,b]);
    c._handleMasterToggle();
    check(calls.length===1 && calls[0][2].entity_id.join()===a,"unique discovered targets");
    reset();
    await set({entities:rows,exclude_from_master:rows});
    check(c.$master.hidden && c.$status.textContent==="Individual switches only","independent status");
    check(c.qs(".member-row[data-excluded]") && c.qs('[aria-disabled="true"] .member-toggle').hidden,"row states");
    c._handleMemberToggle(a,c.qs(".member-row"));
    check(calls.length===1 && calls[0][2].entity_id===a,"independent command");
    reset();
    await set({entities:rows});
    check(c.$status.textContent==="1 on · 1 unavailable","partial availability");
    for(const [height,dense] of [[184,true],[400,false]]){
      c.style.height=height+"px";
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
      check(c.$card.dataset.dense===String(dense),"spacing "+height);
    }
    await set({entities:rows},["unknown",null,"unavailable"]);
    check(c.$master.hidden && !c.$card.hasAttribute("data-mixed"),"no known states");
    const ed=await c.constructor.getConfigElement();
    ed.hass=c.hass;
    ed.setConfig({entities:rows});
    document.body.append(ed);
    let changes=0;
    ed.addEventListener("config-changed",()=>changes++);
    const change=entity=>{
      const form=ed.querySelectorAll(".gt-row ha-form")[1];
      form.dispatchEvent(new CustomEvent("value-changed",{detail:{value:{...form.data,entity}}}));
    };
    change(a);
    check(!changes && ed.querySelector('[role="alert"]'),"reject duplicate");
    ed.setConfig({entities:[a,a],exclude_from_master:[a]});
    change(b);
    check(changes===1 && ed._excluded().has(a),"preserve original exclusion");
    reset();
    await set({entities:rows});
    c.hass={...c.hass,callService:()=>Promise.reject(Error("mock"))};
    c._handleMasterToggle();
    await new Promise(r=>setTimeout(r,20));
    check(c.qs(".group-notice").textContent==="Command failed","failure notice");
  });
  console.log("Group states, uniqueness, editor, spacing and failure checks passed.");
  assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
