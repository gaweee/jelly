import { registerCard } from "./register.js";
import "./jelly-editor.js";

// Optional family widgets. The quiz uses only the included question set.
// A calendar is queried only when the user selects a calendar entity.
function familyDay(hass) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone:hass.config?.time_zone, year:"numeric", month:"numeric", day:"numeric"
  }).formatToParts(Date.now());
  const date = Object.fromEntries(parts.map(({type,value})=>[type,Number(value)]));
  return Date.UTC(date.year,date.month-1,date.day)/86400000;
}

const familyLabels = {
  kind:"Widget", name:"Heading", weather_entity:"Weather", sun_entity:"Sun",
  travel_degrees:"Calibrated swing at full opening (degrees)", facade_azimuth:"Outward direction from north (degrees)"
};

function familySchema(cfg) {
  const kind=cfg.kind || "quiz";
  const schema=[
    {name:"kind",required:true,selector:{select:{options:[
      {value:"louver",label:"Outdoor louvers"},
      {value:"quiz",label:"Daily quiz (preview)"},
      {value:"agenda",label:"Family agenda (preview)"}
    ]}}},
    {name:"name",selector:{text:{}}}
  ];
  if(kind==="agenda")schema.push({name:"entity",selector:{entity:{domain:"calendar"}}});
  if(kind==="louver")schema.push(
    {name:"entity",selector:{entity:{domain:"cover"}}},
    {name:"travel_degrees",selector:{number:{min:1,max:90,step:1,mode:"box"}}},
    {name:"weather_entity",selector:{entity:{domain:"weather"}}},
    {name:"sun_entity",selector:{entity:{domain:"sun"}}},
    {name:"facade_azimuth",selector:{number:{min:0,max:360,step:1,mode:"box"}}}
  );
  return {
    schema, labels:{...familyLabels,entity:kind==="agenda"?"Shared calendar (optional)":"Motor (leave empty for demo)"},
    toForm:config=>({...config,kind}),
    fromForm:(config,data)=>{
      const next={...config,kind:data.kind || kind};
      for(const field of ["name","entity","travel_degrees","weather_entity","sun_entity","facade_azimuth"]) {
        if((kind===next.kind || field==="name") && data[field]!=null && data[field]!=="")next[field]=data[field];
        else delete next[field];
      }
      return next;
    }
  };
}
const familyFacts = [
  ["Which planet is famous for its bright rings?",["Mars","Saturn","Earth"],1,"Saturn’s rings are made mostly of pieces of ice."],
  ["How many faces does a cube have?",["Four","Six","Eight"],1,"Three pairs of opposite faces give you six."],
  ["What makes the Moon shine?",["Sunlight","Lava","Ice"],0,"The Moon reflects light from the Sun."],
  ["Which animal has three hearts?",["Shark","Whale","Octopus"],2,"Two hearts send blood to the gills. One serves the body."],
  ["How many minutes are in a quarter of an hour?",["15","20","25"],0,"Split sixty minutes into four equal parts to get fifteen."],
  ["Which planet is closest to the Sun?",["Earth","Venus","Mercury"],2,"Mercury has the smallest orbit of all eight planets."],
  ["Which travels faster?",["Sound","Light","Same"],1,"Light reaches us before sound. Think lightning and thunder."]
];

const familyStyle=`
  :host{display:block;height:100%;color:#e5e5f7;font:500 15px/1.24 system-ui}
  *{box-sizing:border-box}
  section{height:100%;border:1px solid #ffffff0a;border-radius:22px;background:#252537;display:flex;flex-direction:column;padding:13px 16px;gap:9px;position:relative;overflow:hidden}
  header,footer{display:flex;align-items:center;justify-content:space-between;gap:7px}
  header{font-size:16px;font-weight:650}
  small{font:550 13px system-ui;color:#b7b8d2}
  b{color:#f4c692;font-size:14px}
  button{position:relative;font:600 14px system-ui;flex:1;min-width:0;height:42px;border:0;border-radius:12px;background:#39394f;color:#eeeeff}
  button:active{background:#555374} button:disabled{opacity:.45}
  .louver{padding:9px 13px;gap:4px}
  .louver .telemetry{display:flex;align-items:center;justify-content:space-between;height:27px;padding:0 4px;background:transparent;color:#e7e9fb;font:600 13px/1.2 system-ui;flex:none;font-variant-numeric:tabular-nums}
  .telemetry span{display:flex;align-items:baseline;gap:4px}
  .telemetry em{color:#b6bbd0;font:500 13px system-ui}
  .plan .conditions{fill:#f8d19c}
  .louver .plan{flex:1}
  .louver footer button{height:35px}
  .louver b{color:#94e2d5;font:650 21px/1.1 system-ui;font-variant-numeric:tabular-nums}
  .plan{min-height:0;width:100%;flex:1;display:block;background:#181e2c;border-radius:11px}
  .plan text{font:600 12px system-ui;font-variant-numeric:tabular-nums}
  .plan .sun{color:#ffd398}
  .louver button{height:40px}
  .louver button[data-preview]{flex:0 0 86px;color:#a6eadf}
  .louver footer small{font-size:12px}
  .louver header span{white-space:nowrap}
  .quiz{background:radial-gradient(ellipse at 100% 10%,#473961,transparent 65%),#27263b;justify-content:space-between}
  .quiz header,.eyebrow{font:700 11px system-ui;letter-spacing:1.4px;color:#cba6f7}
  .quiz p{font:600 17px/1.25 system-ui;letter-spacing:-.25px;margin:0;width:65%;z-index:1}
  .quiz svg{position:absolute;right:2%;top:13%;width:32%;height:55%}
  .quiz .answer{font-size:14px;width:100%;line-height:1.35}
  .quiz footer{z-index:2}
  .agenda{gap:17px;background:linear-gradient(160deg,#29303e,#252537 65%)}
  .agenda strong{font:650 34px/1.15 system-ui;letter-spacing:-1px}
  .agenda .week{display:grid;grid-template-columns:repeat(7,1fr);text-align:center;font-size:13px;gap:2px}
  .week span{display:grid;gap:7px;padding:8px 0;border-radius:16px}
  .week .today{background:#94e2d5;color:#1b2831}
  .note{border-top:1px solid #ffffff18;padding-top:15px;display:grid;gap:7px}

`;
// Local plan coordinates. +x runs along the facade, -y points outdoors.
function mountSwingPlan(box) {
  const hinges=[71,134,197,260];
  const ticks=Array.from({length:7},(_,i)=>
    `<path transform="rotate(${15*i})" d="M-57 0h${i%3?3:5}"/>`).join('');
  box.innerHTML=`<header><span>Outdoor louvers</span><b></b></header>
    <div class="telemetry">
      <span><em>Outside</em><span class="air"></span></span>
      <span><em>Humidity</em><span class="rh"></span></span>
    </div>
    <svg viewBox="0 0 270 106" class="plan" aria-hidden="true">
      <defs>
        <pattern id="dots" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".65" fill="#394657"/></pattern>
        <linearGradient id="sweep" x2="0" y2="1"><stop stop-color="#63d6bd" stop-opacity=".34"/><stop offset="1" stop-color="#63d6bd" stop-opacity=".06"/></linearGradient>
      </defs>
      <rect width="270" height="106" fill="url(#dots)"/>
      <text class="opening" x="10" y="17" fill="#cdd6ed"/>
      <text class="conditions" x="260" y="17" text-anchor="end"/>
      <g class="sun" fill="#ffd398">
        <g transform="translate(192 13)"><circle r="3.5"/><path d="M0 -6v-2 M0 6v2 M6 0h2 M-6 0h-2 M4 4l2 2 M-4 -4l-2 -2 M4 -4l2 -2 M-4 4l-2 2" stroke="currentColor"/></g>
        <text text-anchor="end" x="260" y="17"/>
        <path class="rays" stroke="currentColor" stroke-width="1.4" opacity=".85" fill="none"/>
      </g>
      <path d="M0 91H270" stroke="#8290ac" stroke-width="1.5"/>
      <path d="M0 91H8 M260 91H270" stroke="#8290ac" stroke-width="6"/>
      ${hinges.map(x=>`<g transform="translate(${x} 91)">
        <path d="M-57 0A57 57 0 0 1 0 -57V0Z" fill="#344458" fill-opacity=".25" stroke="#8490ab" stroke-dasharray="2 3"/>
        <g stroke="#a1b2c6">${ticks}</g>
        <path class="sector" fill="url(#sweep)"/>
        <path class="arc" fill="none" stroke="#94e2d5" stroke-width="1.8"/>
        <g class="leaf" stroke-linecap="round">
          <path d="M-57 0H0" stroke="#141e2a" stroke-width="8"/>
          <path d="M-57 0H0" stroke="#a2eee0" stroke-width="5"/>
          <path d="M-53 0H-7" stroke="#549e97" stroke-width="3" stroke-dasharray="1 5"/>
        </g>
        <circle r="5" fill="#18202e" stroke="#94e2d5" stroke-width="2"/>
      </g>`).join('')}
    </svg><footer></footer>`;
  const select=q=>box.querySelector(q);
  const sun=select('.sun'),rays=select('.rays'),angle=select('b'),label=select('.opening');
  const leaves=box.querySelectorAll('.leaf'),arcs=box.querySelectorAll('.arc'),sectors=box.querySelectorAll('.sector');
  return (position,degrees,bearing)=>{
    const valid=Number.isFinite(degrees);
    const theta=valid?degrees*Math.PI/180:0;
    const u=57*Math.cos(theta),v=57*Math.sin(theta);
    angle.textContent=valid?Number(degrees.toFixed(1))+'°':'—°';
    label.textContent=position==null?'Swing range':Math.round(position)+'% open';
    for(let i=0;i<4;i++){
      leaves[i].style.display=valid?'':'none';
      leaves[i].setAttribute('transform','rotate('+(valid?degrees:0)+')');
      sectors[i].setAttribute('d',theta?`M0 0H-57A57 57 0 0 1 ${-u} ${-v}Z`:'');
      arcs[i].setAttribute('d',theta?`M-57 0A57 57 0 0 1 ${-u} ${-v}`:'');
    }
    // Relative azimuth is measured from the outward normal, eastward positive.
    const daylight=valid&&Number.isFinite(bearing)&&Math.abs(bearing)<90;
    sun.style.display=daylight?'':'none';
    select('.conditions').style.display=daylight?'none':'';
    if(!daylight)return;
    sun.querySelector('text').textContent=Math.round(Math.abs(bearing))+'° '+(bearing<0?'left':bearing>0?'right':'ahead');
    const a=bearing*Math.PI/180,dx=-Math.sin(a),dy=Math.cos(a);
    // Trace just two sun vectors from outside to their first intersection.
    let path='';
    for(const x of [43,169]){
      const start=Math.min(65/dy,(dx>0?x-3:267-x)/Math.abs(dx));
      let stop=-11/dy;
      for(const hinge of hinges){
        const t=(hinge-x)*dy/(u*dy-v*dx);
        if(t>=0&&t<=1)stop=Math.max(stop,v*t/dy);
      }
      if(stop>=start)continue;
      const at=d=>`${x-d*dx} ${91-d*dy}`;
      path+='M'+at(start)+'L'+at(stop);
      if(start-stop>12){
        const tip=at(start-(start-stop)*.32);
        for(const side of [-3,3])path+=`M${tip}l${-5*dx+side*dy} ${-5*dy-side*dx}`;
      }
    }
    rays.setAttribute('d',path);
  };
}
class JellyFamily extends HTMLElement {
  static getStubConfig(){return {type:"custom:jelly-home-card",kind:"quiz"}}
  static getConfigElement(){
    const editor=document.createElement("jelly-card-editor");
    editor.setCardMeta({tag:"jelly-home-card",editorSchema:familySchema});
    return editor;
  }
  getCardSize(){return this.cfg?.kind==="agenda"?6:4}
  getGridOptions(){return {columns:6,rows:this.getCardSize(),min_columns:4,min_rows:3}}
  constructor(){super();this.attachShadow({mode:'open'})}
  setConfig(cfg){
    cfg={...cfg,kind:cfg.kind || "quiz"};
    if(!["quiz","agenda","louver"].includes(cfg.kind))throw new Error("Choose a family widget");
    if(cfg.entity && !(cfg.kind==="louver"?/^cover\.[a-z0-9_]+$/:/^calendar\.[a-z0-9_]+$/).test(cfg.entity))
      throw new Error("Select a matching entity");
    this.cfg=cfg;
    this.day=this.lastRead=this.pending=null;
    cancelAnimationFrame(this.demoFrame);
    this.demoFrame=0;
    const root=this.shadowRoot;
    root.innerHTML='<style>'+familyStyle+'</style><section></section>';
    this.box=root.querySelector('section');
    this.box.className=cfg.kind;
    this.box.addEventListener('click',e=>this.activate(e.target.closest('button')));
    if(cfg.kind==='louver'){
      this.drawPlan=mountSwingPlan(this.box);
      this.box.querySelector('header span').textContent=cfg.name || 'Outdoor louvers';
    }
    if(this.h)this.hass=this.h;
  }
  connectedCallback(){if(this.h && this.cfg)this.hass=this.h}
  disconnectedCallback(){
    cancelAnimationFrame(this.demoFrame);
    if(this.demoFrame){this.demoFrame=0;this.setConfig(this.cfg)}
    this.pending=null;
    this.lastRead=null;
  }
  atmosphere(h){
    const q=s=>this.box.querySelector(s);
    const read=(key,age=3)=>{
      const s=h.states[this.cfg[key]];
      if(!s||h.connected===false||['unavailable','unknown'].includes(s.state))return;
      if(Date.now()-Date.parse(s.last_updated)>age*3600000)return;
      return s;
    };
    const w=read('weather_entity')?.attributes||{},sun=read('sun_entity',1),a=sun?.attributes||{};
    const num=(n,u='',d=0)=>Number.isFinite(n)?n.toFixed(d)+u:'—';
    const stamp=t=>new Date(t).toLocaleTimeString(h.locale?.language||'en-GB',{timeZone:h.config?.time_zone,hour:'2-digit',minute:'2-digit'});
    const clock=t=>Number.isFinite(Date.parse(t))?stamp(t):'—';
    q('.air').textContent=num(w.temperature,w.temperature_unit||'°C',1);
    q('.rh').textContent=num(w.humidity,'%');
    const day=sun?.state==='above_horizon';
    q('.conditions').textContent=sun?(day?'Sunset ':'Sunrise ')+clock(day?a.next_setting:a.next_rising):'';
    const az=a.azimuth;
    const normal=this.cfg.facade_azimuth;
    const bearing=sun?.state==='above_horizon'&&Number.isFinite(az)&&Number.isFinite(normal)
        ?((az-normal+540)%360)-180:null;
    return bearing;
  }
  previewSwing(){
    if(this.cfg.entity)return;
    cancelAnimationFrame(this.demoFrame);
    const start=performance.now(),title=this.box.querySelector('header span');
    const button=this.box.querySelector('[data-preview]');
    const finish=()=>{
      this.demoFrame=0;
      title.textContent=this.cfg.name||'Outdoor louvers';
      button.textContent='Animate';
      this.drawPlan(65,58.5,null);
      this.atmosphere(this.h);
    };
    if(this.demoFrame){finish();return}
    title.textContent='Louvers · Demo';
    button.textContent='End demo';
    const frame=now=>{
      const t=now-start;
      if(t>7500||!this.isConnected||this.hasAttribute('data-quiet')||document.hidden){finish();return}
      const ease=x=>x*x*(3-2*x);
      const p=matchMedia('(prefers-reduced-motion: reduce)').matches?65:
        t<1600?65*ease(t/1600):t<3700?65:t<4700?65+35*ease((t-3700)/1000):
        t<5400?100:t<7100?100*(1-ease((t-5400)/1700)):0;
      this.drawPlan(p,p*.9,-18);
      this.demoFrame=requestAnimationFrame(frame);
    };
    this.demoFrame=requestAnimationFrame(frame);
  }
  set hass(h){
    this.h=h;
    if(!this.cfg||!h)return;
    const {kind,entity}=this.cfg,box=this.box;
    if(kind==='louver'){
      const s=h.states[entity],a=s?.attributes||{},features=a.supported_features||0;
      const ok=h.connected!==false&&s&&!['unavailable','unknown'].includes(s.state);
      const pos=a.current_position;
      const known=ok&&Number.isFinite(pos)&&pos>=0&&pos<=100;
      // Only a calibrated linear actuator can supply an angle from a percentage.
      const travel=this.cfg.travel_degrees;
      const degrees=known&&travel>0&&travel<=90?pos*travel/100:null;
      const bearing=this.atmosphere(h);
      if(!this.demoFrame){
        if(!entity)this.drawPlan(65,58.5,null); // Labelled sample until the motor is linked.
        else this.drawPlan(known?pos:null,degrees,bearing);
      }
      const controls=
        [[2,'close_cover','Close'],[8,'stop_cover','Stop'],[1,'open_cover','Open']];
      const buttons=controls.filter(([bit])=>features&bit).map(([,svc,text])=>'<button data-action="'+svc+'">'+text+'</button>').join('');
      const footer=box.querySelector('footer'),html=ok&&buttons?buttons:'<small>'+(!entity?'Demo · Motor not linked':!ok?'Motor unavailable':'Read only')+'</small>';
      if(!entity){
        if(!footer.querySelector('[data-preview]'))footer.innerHTML=html+'<button data-preview>Animate</button>';
      }else if(footer.innerHTML!==html)footer.innerHTML=html;
      return;
    }
    const day=familyDay(h);
    if(this.day===day){
      if(kind==='agenda'&&entity)this.agenda(h);
      return;
    }
    this.day=day;
    if(kind==='agenda'){
      const date=new Date(day*86400000),start=day-(date.getUTCDay()+6)%7;
      const fmt=options=>date.toLocaleDateString(h.locale?.language||'en-GB',{...options,timeZone:'UTC'});
      box.innerHTML=`<header>Family agenda <span class="eyebrow">${fmt({month:'short'}).toUpperCase()}</span></header>
      <strong>${fmt({weekday:'long',day:'numeric',month:'short'})}</strong>
      <div class="week">${[...'MTWTFSS'].map((d,i)=>'<span class="'+(start+i===day?'today':'')+'">'+d+'<em style="font-style:normal">'+new Date((start+i)*86400000).getUTCDate()+'</em></span>').join('')}</div>
      <div class="note">Family calendar<small>No shared calendar linked</small></div>`;
      if(this.cfg.name)box.querySelector('header').firstChild.textContent=this.cfg.name;
      if(entity){this.lastRead=null;this.agenda(h)}
    }else if(kind==='quiz'){
      this.fact=familyFacts[(day+4)%familyFacts.length];
      this.question();
    }
  }
  async agenda(h){
    const entity=this.cfg.entity;
    if(this.pending||!this.isConnected||this.lastRead>Date.now()-600000)return;
    const request=this.pending={};
    if(h.connected===false || !h.callService || ["unknown","unavailable"].includes(h.states[entity]?.state)){
      this.pending=null;
      this.box.querySelector(".note").textContent="Calendar unavailable";
      return;
    }
    this.box.querySelector(".note").textContent="Checking calendar…";
    this.lastRead=Date.now();
    try{
      const start=new Date(),end=new Date(+start+3*86400000);
      const result=await h.callService('calendar','get_events',{entity_id:entity,start_date_time:start.toISOString(),end_date_time:end.toISOString()},undefined,true,true);
      if(this.pending!==request)return;
      const events=result.response[entity].events;
      const note=this.box.querySelector('.note');
      note.textContent=events.length?'Next up':'No events in the next three days';
      for(const ev of events.slice(0,4)){
        const line=document.createElement('small');
        const options={timeZone:ev.start.includes('T')?h.config?.time_zone:'UTC',weekday:'short',...(ev.start.includes('T')?{hour:'2-digit',minute:'2-digit'}:{})};
        line.textContent=new Date(ev.start).toLocaleString(h.locale?.language||'en-GB',options)+' · '+ev.summary;
        line.style.cssText='overflow:hidden;white-space:nowrap;text-overflow:ellipsis';
        note.append(line);
      }
    }catch{
      const note=this.box.querySelector('.note');
      if(this.pending===request&&note)note.textContent='Calendar unavailable';
    }finally{if(this.pending===request)this.pending=null}
  }
  question(){
    const [title,choices]=this.fact;
    this.box.innerHTML=`<header>✦ DID YOU KNOW?</header>
      <svg viewBox="0 0 112 92" aria-hidden="true">
      <defs><linearGradient id="sky" x2="0.8" y2="1"><stop stop-color="#ffdcaa"/><stop offset=".55" stop-color="#f29b86"/><stop offset="1" stop-color="#9a5f99"/></linearGradient><clipPath id="orb"><circle cx="55" cy="47" r="31"/></clipPath></defs>
      <g fill="#eedbff"><path d="M22 5l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM93 60l1 4 4 1-4 1-1 4-1-4-4-1 4-1z"/><circle cx="82" cy="7" r="1.7"/><circle cx="16" cy="42" r="1.3"/><circle cx="69" cy="84" r="1.5"/></g>
      <g transform="rotate(-25 55 47)"><ellipse cx="55" cy="47" rx="54" ry="12" stroke="#a28dd4" stroke-width="5" fill="none"/>
      <circle cx="55" cy="47" r="31" fill="url(#sky)"/><g clip-path="url(#orb)" fill="none" stroke="#ffdfb6" opacity=".4">
      <path d="M18 24Q54 37 94 25M18 37Q55 50 94 37M17 60Q50 73 94 61" stroke-width="5"/><path d="M22 33Q50 43 92 33M16 52Q55 65 90 52"/></g>
      <path d="M1 47a54 12 0 0 0 108 0" fill="none" stroke="#e1cdff" stroke-width="5"/></g></svg>
      <p>${title}</p><footer>${choices.map((c,i)=>'<button data-choice="'+i+'">'+c+'</button>').join('')}</footer>`;
    if(this.cfg.name)this.box.querySelector('header').textContent=this.cfg.name;
  }
  async activate(btn){
    if(!btn||btn.disabled)return;
    if(btn.hasAttribute("data-preview")){this.previewSwing();return}
    if(this.cfg.kind==='quiz'){
      if(btn.dataset.reset){this.question();return}
      const [,choices,index,why]=this.fact;
      const right=Number(btn.dataset.choice)===index;
      this.box.innerHTML='<header>'+(right?'✦ THAT’S RIGHT':'✦ HERE’S THE ANSWER')+'</header><p class="answer" aria-live="polite"><strong>'+choices[index]+'.</strong> '+why+'</p><footer><button data-reset="1">Back to question</button></footer>';
    }else if(this.cfg.kind==='louver'&&this.h.connected!==false){
      const svc=btn.dataset.action;
      const mask={open_cover:1,close_cover:2,stop_cover:8}[svc];
      const target=this.h.states[this.cfg.entity];
      if(!mask||!target||["unavailable","unknown"].includes(target.state)||!(target.attributes.supported_features&mask))return;
      for(let el=this;el;el=el.parentElement||el.getRootNode()?.host){
        if(el.preview===true||el.matches("hui-card-preview, hui-card-picker, hui-dialog-edit-card, hui-dialog-create-card"))return;
      }
      try{await this.h.callService('cover',svc,{entity_id:this.cfg.entity})}
      catch{this.box.querySelector('b').textContent='Command failed'}
    }
  }
}

if(!customElements.get("jelly-home-card")) customElements.define("jelly-home-card",JellyFamily);
registerCard("jelly-home-card","Jelly Home Card","Outdoor louvers, a daily quiz or a family agenda. Quiz and agenda are provisional.");
