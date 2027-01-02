// Jelly Pages and Layout share one renderer so a placed widget has a single
// lifecycle whether viewed standalone, in a page or through an HA strategy.
import { registerCard } from "./register.js";
import { attachVacuumDemo } from "./h3-vacuum-demo.js";
import "./h3-pages-editor.js";

export { dressCard, syncActivity, artworkTransition, stageCards, floorWave };

function paths(config) {
  const pages = config.visible_floors ?? Object.keys(config.floors || {});
  if (!pages.length || new Set(pages).size !== pages.length ||
      pages.some(id => !/^[a-z0-9][a-z0-9_-]*$/.test(id) || !Object.hasOwn(config.floors, id))) {
    throw new Error("Add a page with a unique, lowercase path.");
  }
  return pages;
}

const label = (config, id) => config.floors[id]?.title || id.toUpperCase();
function previewContext(node) {
  for (let el=node;el;el=el.parentElement||el.getRootNode()?.host) {
    if(el.preview===true || el.matches("hui-card-preview, hui-card-picker, hui-dialog-edit-card, hui-dialog-create-card, hui-dialog-edit-dashboard"))return true;
  }
  return false;
}

function canOperate(node) {
  if(!node.isConnected || document.hidden || node.isEditorPreview?.() || previewContext(node))return false;
  for(let el=node;el;el=el.parentElement||el.getRootNode()?.host){
    if(el.hidden || el.inert || el.getAttribute("aria-hidden")==="true") return false;
    if(el.matches("jelly-pages-card,jelly-layout-card") &&
      (el._moving || el._lost || !el.hass || el.hass.connected===false))return false;
  }
  return true;
}
const newLayout = () => ({
  type:"custom:jelly-layout-card", preset:"grid",
  sections:[{ kind:"main", columns:4, cards:[] }]
});

function lightingScenes(entries) {
  const presets = new Map();
  for (const entry of entries || []) {
    if (!/^scene\.[a-z0-9_]+$/.test(entry.entity)) continue;
    const on = entry.match_on || [], off = entry.match_off || [];
    const ids = [...on,...off];
    if (!ids.length || !ids.every(id => /^(?:switch|light)\.[a-z0-9_]+$/.test(id)) ||
        new Set(ids).size !== ids.length) continue;
    presets.set(entry.entity, Object.fromEntries(ids.map(id=>[id, on.includes(id)?"on":"off"])));
  }
  return presets;
}

  const splitStyles = {
    "jelly-scene-card": `
      .card { flex-direction:column; justify-content:center; padding:10px 14px; gap:9px; box-sizing:border-box; }
      .header { writing-mode:horizontal-tb; transform:none; max-width:none; justify-content:flex-start; padding:0; }
      .title { font-size:16px; font-weight:650; line-height:20px; letter-spacing:-.02em; }
      .scene-viewport { flex:0 1 60px; margin:0; }
      .scene-list { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); }
      .scene-list .scene-btn { width:100%; min-width:0; height:100%; flex-direction:column; }
    `,
  };

  const widgetStyles = {
    "jelly-solar-card": `
      @container (max-height:160px) {
        .card { padding:8px 12px; gap:3px; }
        .bars { height:24px; }
      }
    `,
    "jelly-vacuum-card": `
      @container (max-height:160px) {
        .card { padding:8px 14px; gap:4px; }
        .actions { gap:4px; }
        .actions button { min-height:34px; }
      }
      .card[data-state="off"] .run { background:var(--jelly-surface-2); color:var(--jelly-text); }
    `,
    // Layer selection and preset proximity describe position, not motion.
    // Leave the active directional button (Stop) in the Jelly accent.
    "jelly-curtain-card": `
      .card[data-mode] .header-icon { width:36px; height:36px; background:rgba(0,0,0,.22); }
      .card[data-mode] .cover-icon { color:var(--jelly-text); opacity:.68; }
      .card[data-mode] .status { color:var(--jelly-text-2); }
      .card[data-mode] .closure-rim { stroke:var(--jelly-text-2); opacity:.52; }
      .card[data-mode] .fill { background:var(--jelly-text-2); opacity:.52; }
      .card[data-mode] .layer-chip[data-active="true"] {
        background:var(--jelly-surface-2); color:var(--jelly-text);
        box-shadow:inset 0 0 0 1.5px rgba(205,214,244,.52);
      }
      .card[data-mode] :is(.lbtn[data-closed],.preset) {
        background-color:var(--jelly-surface-2); color:var(--jelly-text);
      }
      /* One five-button strip for single covers, beside or below the header. */
      .card[data-mode="single"][data-layers="single"] {
        display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); align-items:center;
        padding:8px 14px; gap:5px; box-sizing:border-box;
      }
      .card[data-mode="single"][data-layers="single"] .header {
        grid-column:1/-1; grid-row:1; padding:0; min-width:0; gap:10px;
      }
      .card[data-mode="single"][data-layers="single"] :is(.controls,.presets) {
        display:contents; position:static; opacity:1;
      }
      .card[data-mode="single"][data-layers="single"] .ctl-close { order:1; }
      .card[data-mode="single"][data-layers="single"] :is(.ctl,.preset) {
        width:100%; min-width:0; box-sizing:border-box; height:44px;
        padding:0; border-block:4px solid transparent; background-clip:padding-box; border-radius:10px;
      }
      .card[data-mode="single"][data-layers="single"] button:disabled { opacity:.58; }
      .card[data-mode="single"][data-layers="single"] .bar-row {
        position:absolute; bottom:0; inset-inline:0; padding:0;
      }
      .card[data-mode="single"][data-layers="single"] .bar { height:4px; }
      @container curtain-card (min-width:450px) and (max-height:100px) {
        .card[data-mode="layered"] {
          display:grid; grid-template-columns:minmax(0,52fr) minmax(0,48fr);
          align-items:center; padding:8px 8px 8px 12px; gap:6px;
        }
        .card[data-mode="layered"] .header { gap:5px; }
        .card[data-mode="layered"] .lcontrols { min-width:0; gap:3px; }
      }
      @container curtain-card (min-width:450px) {
        .card[data-mode="single"][data-layers="single"] {
          grid-template-columns:minmax(0,1fr) repeat(5,clamp(42px,9cqw,64px));
        }
        .card[data-mode="single"][data-layers="single"] .header { grid-column:1; }
      }
    `,
    "jelly-scene-card": `
      .scene-viewport { margin-inline: 6px; }
      .scene-list { box-sizing: border-box; gap: 5px; padding: 0; }
      .scene-list::before, .scene-list::after { display: none; }
      .scene-btn {
        flex: 1 0 var(--jelly-scene-width,70px); min-width: var(--jelly-scene-width,70px); max-width: none; width: auto;
        height: min(60px, 100%); min-height: 44px; box-sizing: border-box;
        justify-content: center; gap: 4px; padding: 3px;
        border-radius: 10px; background: #36364a; color: #d9dcf0;
      }
      .scene-btn .scene-icon, .scene-btn[data-active="true"] .scene-icon,
      .scene-btn[data-placeholder="true"] .scene-icon {
        background: transparent; box-shadow: none; width: 19px; height: 19px;
      }
      .scene-btn .scene-icon ha-icon, .scene-btn[data-active="true"] .scene-icon ha-icon {
        --mdc-icon-size: 19px; opacity: 1; color: inherit;
      }
      .scene-name { color: inherit; font-size: var(--jelly-scene-font,14px); line-height: 16px; }
      .scene-count:empty { display: none; }
      .scene-btn[data-active="true"] { background: #cba6f7; color: #241d30; }
      @container scene-card (max-height: 80px) {
        .header { padding: 3px 4px; }
      }`,
    "jelly-knob-card": `.knob-svg { touch-action: none; }`,
  };

  // Shared motion for panel widgets and the overview.
  const timing = { press:120, change:180, reveal:240, move:280 };
  const ease = "cubic-bezier(.2,0,0,1)";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");


  // Read geometry once, before starting animations or mounting the first batch.
  // Distance is in viewport fractions so a wide tablet still has diagonal bands.
  // Park the next floor only after it has left the viewport. Its first
  // visible frame is already at the entrance pose, including on slow drags.
  const arrivalScale = "scale(.82)";
  function stageCards(nodes, stage) {
    for(const el of nodes) {
      el.style.transform=stage ? arrivalScale : "";
      el.style.opacity=stage ? "0" : "";
    }
  }
  function floorWave(nodes, cold) {
    const rects = Array.from(nodes, el=>({el, r:el.getBoundingClientRect()}))
      .filter(({r})=>r.width && r.height);
    const left = Math.min(...rects.map(({r})=>r.left));
    const top = Math.min(...rects.map(({r})=>r.top));
    const ranks = new Map(rects.map(({el,r})=>[el, Math.hypot(
      (r.left-left)/Math.max(1,innerWidth), (r.top-top)/Math.max(1,innerHeight))]));
    const extent = Math.max(.01,...ranks.values());
    // Stagger by continuous distance. A cold slot keeps its own skeleton until
    // real content arrives, so a slow mount cannot spend its entrance unseen.
    // Overlap the entrances across 1.29s without delaying navigation or input.
    const stagger = 740, duration = 550;
    const pending = new Set(ranks.keys());
    const animations = [];
    const start = performance.now();
    const reveal = el => {
      if (!pending.delete(el)) return;
      const offset = Math.round(stagger*ranks.get(el)/extent);
      const delay = cold ? Math.max(0,offset-Math.round(performance.now()-start)) : offset;
      animations.push(el.animate([
        // Keep delayed controls out of hit testing until they start appearing.
        {opacity:0, visibility:"hidden", transform:arrivalScale},
        {opacity:1, visibility:"visible", transform:"scale(1)"}
      ], {id:"jelly-floor-wave", duration, delay,
        fill:"backwards", easing:"cubic-bezier(.18,.57,.24,1)"}));
    };
    for (const el of ranks.keys()) {
      if (!el.hasAttribute("data-loading")) reveal(el);
    }
    return {ranks, reveal, cancel:()=>{
      pending.clear();
      animations.forEach(anim=>anim.cancel());
    }};
  }

  // Draw in a separate clipped layer. Never change a control's layout, focus,
  // delayed double-tap recognizer or native pointer capture.
  function touchFeedback(event, path, managed) {
    if (!managed && reduced.matches) return;
    const hit = path.find(n=>n.matches?.("button,.back-btn,.content,.member-row,.scene-btn,.lbtn,.ctl,.preset,.layer-chip,.knob-btn,.fan-pill,.toggle,[role=button]"))
      || path.find(n=>n.matches?.(".header") && n.querySelector(".master-toggle"));
    if (!hit || hit.matches(":disabled,[aria-disabled=true]") ||
        path.some(n=>n.matches?.(".swipe-track,.knob-svg,.picker-wheel,input,[role=slider]"))) return;
    const rect=hit.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x=event.clientX-rect.left, y=event.clientY-rect.top;
    const radius=Math.hypot(Math.max(x,rect.width-x), Math.max(y,rect.height-y));
    const clip=document.createElement("span"), ink=document.createElement("span");
    clip.setAttribute("aria-hidden","true");
    clip.dataset.jellyInk="";
    clip.style.cssText="pointer-events:none;position:fixed;overflow:hidden;z-index:2147483646;contain:strict;";
    Object.assign(clip.style,{left:rect.left+"px",top:rect.top+"px",width:rect.width+"px",
      height:rect.height+"px",borderRadius:getComputedStyle(hit).borderRadius});
    ink.style.cssText="display:block;position:absolute;border-radius:50%;background:#e0caff;pointer-events:none";
    Object.assign(ink.style,{left:(x-radius)+"px",top:(y-radius)+"px",width:2*radius+"px",height:2*radius+"px"});
    clip.append(ink);
    document.body.append(clip);
    const ripple=ink.animate([{transform:"scale(.03)",opacity:.24},
      {transform:"scale(.7)",opacity:.13,offset:.5},{transform:"scale(1)",opacity:0}],
      {duration:timing.press*2,easing:ease});
    const remove=()=>clip.remove();
    ripple.onfinish=ripple.oncancel=remove;
    return ()=>{ripple.cancel();remove();};
  }

  const motionCss = `
    :host { --jelly-change:${timing.change}ms ${ease}; --jelly-reveal:${timing.reveal}ms ${ease} }
    .motion-note {position:absolute;bottom:6px;left:50%;transform:translateX(-50%);z-index:3;
      font:500 12px/1.35 system-ui;color:#f4edff;background:#373348;
      padding:5px 9px;border-radius:9px;white-space:nowrap;pointer-events:none}
    .poster{position:relative}
    .member-row,.master-toggle,.group-card,.members,.card,ha-card { touch-action:pan-y }
    .member-row,.master-toggle,.ctl,.preset,.lbtn,.scene-btn,.layer-chip,.fan-pill,.knob-btn {
      transition:background-color var(--jelly-change),color var(--jelly-change) }
    .member-toggle-knob,.toggle-knob {transition:transform var(--jelly-change)}
    .closure-rim path {transition:stroke-dasharray 220ms linear}
    .bar .fill {transition:width 220ms linear}
    .bars .bar {transition:height var(--jelly-reveal)}
    .flip.has-flip > .card {transition-duration:${timing.move}ms}
    .swipe-chevrons.idle .chev:nth-child(n) {animation-iteration-count:2!important}

    /* Only marks already painted by the thermostat use this gradient. */
    :host([data-cooling]) .card:not([data-state="off"]) .knob-spokes line {
      stroke:url(#jelly-cool) var(--jelly-accent,#cba6f7)!important }
    @keyframes jelly-violet { 0%,100% {stop-color:#b692e6} 50% {stop-color:#e0c3ff} }
    :host([data-cooling]) #jelly-cool stop {animation:jelly-violet 6s ease-in-out infinite}
    :host([data-cooling]) #jelly-cool stop:nth-child(2) {animation-delay:-2s}
    :host([data-cooling]) #jelly-cool stop:nth-child(3) {animation-delay:-4s}
    .spin[data-spinning] {animation:none!important}
    @keyframes jelly-turn {to {transform:rotate(360deg)}}
    :host([data-fan]) .fan-pill[data-on=true] .fan-pill-icon {
      display:inline-flex;transform-origin:center;animation:jelly-turn 54s linear infinite!important }
    :host([data-fan=full]) .fan-pill[data-on=true] .fan-pill-icon {animation-duration:36s!important}

    /* A 1px baseline is drawn for a real zero. Only measured generation earns yellow. */
    .bars .bar {background:var(--jelly-text-2);opacity:.55}
    .bars .bar[data-yield] {background:var(--solar);opacity:1}
    @keyframes jelly-sun {
      0%,100% {background-color:var(--solar);box-shadow:0 0 0 #ffcf5200}
      48% {background-color:#fff5ba;box-shadow:0 0 5px #ffce5999}
    }
    .card[data-producing] .bars .bar[data-current][data-yield] {
      animation:jelly-sun 3.6s ease-in-out infinite }
    @keyframes jelly-water {
      0%{opacity:0;transform:scale(.6)} 22%{opacity:.34} 90%,100%{opacity:0;transform:scale(1.22)}
    }
    .card[data-state=on] .photo::before,.card[data-state=on] .photo::after {
      content:"";position:absolute;box-sizing:border-box;left:10%;width:80%;height:26%;bottom:3%;
      border:1.5px solid #9cbfff;border-radius:50%;pointer-events:none;
      animation:jelly-water 6.25s ease-out -1s infinite }
    .card[data-state=on] .photo::after {animation-delay:-4.125s}
    .photo img,.photo ha-icon {z-index:1}
    @keyframes jelly-play {0%,100%{opacity:1}50%{opacity:.69}}
    .card[data-playing] .status::before {
      content:"▶";display:inline-block;margin-right:5px;font-size:.82em;
      animation:jelly-play 7s ease-in-out infinite }
    :host([data-quiet]) :is(.chev,.spin,.bar,#jelly-cool stop,.fan-pill-icon),
    :host([data-quiet]) .photo::before,:host([data-quiet]) .photo::after,
    :host([data-quiet]) .status::before {animation-play-state:paused!important}
    :host([data-offline]) :is(.spin,.bar,#jelly-cool stop,.fan-pill-icon),
    :host([data-offline]) .status::before {animation:none!important}
    @media(prefers-reduced-motion:reduce){
      :host(:not([data-panel-motion])) .fan-pill[data-on=true] .fan-pill-icon {animation:none!important}
      :host(:not([data-panel-motion])) .card[data-state=on] .photo::before,
      :host(:not([data-panel-motion])) .card[data-state=on] .photo::after {animation:none!important;display:none}
      :host(:not([data-panel-motion])) .card[data-playing] .status::before,
      :host(:not([data-panel-motion])) .card[data-producing] .bars .bar[data-current][data-yield] {animation:none!important}
      :host(:not([data-panel-motion])) *, :host(:not([data-panel-motion])) *::before,
      :host(:not([data-panel-motion])) *::after {animation:none!important;transition:none!important}
      :host(:not([data-panel-motion])) .photo::before,:host(:not([data-panel-motion])) .photo::after {display:none}
    }
  `;

  function syncActivity(el,h) {
    const live=h?.connected!==false;
    el.toggleAttribute("data-offline",!live);
    if(el.localName!=="jelly-knob-card")return;
    const climate=h?.states?.[el.config?.entity];
    const fan=h?.states?.[el.config?.fan_entity];
    el.toggleAttribute("data-cooling",live && !!climate &&
      !["unknown","off","unavailable"].includes(climate.state) && climate.attributes.hvac_action==="cooling");
    const speed=live && fan?.state==="on" ? (fan.attributes.percentage===100?"full":"on") : null;
    if(!speed)el.removeAttribute("data-fan");
    else if(el.dataset.fan!==speed)el.dataset.fan=speed;
  }

  function mountGradient(root){
    const svg=root.querySelector(".knob-svg");
    if(!svg || svg.querySelector("#jelly-cool"))return;
    const ns="http://www.w3.org/2000/svg";
    const gradient=document.createElementNS(ns,"linearGradient");
    gradient.id="jelly-cool";
    gradient.setAttribute("gradientUnits","userSpaceOnUse");
    gradient.setAttribute("x1","20");gradient.setAttribute("x2","240");
    for(const offset of ["0","0.5","1"]){
      const stop=document.createElementNS(ns,"stop");
      stop.setAttribute("offset",offset);stop.setAttribute("stop-color","#cba6f7");
      gradient.append(stop);
    }
    svg.prepend(gradient);
  }

  // Keep decoded artwork in the same bounds during a track change. Never
  // copy a URL into CSS or issue a second request for an image.
  function artworkTransition(img, enabled){
    if(!img || img.dataset.motionArt)return;
    img.dataset.motionArt="true";
    let previous;
    img.addEventListener("load",()=>{
      if(!img.isConnected || img.hidden || !img.naturalWidth)return;
      if(previous && enabled()){
        const old=previous;
        old.setAttribute("aria-hidden","true");
        old.style.cssText+=";position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;border-radius:inherit";
        img.parentElement.append(old);
        const fade=old.animate([{opacity:1},{opacity:0}],{duration:timing.reveal,easing:ease});
        fade.onfinish=fade.oncancel=()=>old.remove();
      }
      const canvas=document.createElement("canvas");
      const scale=Math.min(1,360/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      canvas.getContext("2d")?.drawImage(img,0,0,canvas.width,canvas.height);
      canvas.style.objectFit=getComputedStyle(img).objectFit;
      previous=canvas;
    });
    img.addEventListener("error",()=>{previous=null});
  }

  // Use the card's own pending/confirmation lifecycle, without issuing
  // commands or interpreting a successful service call as device feedback.
  function pendingFeedback(el,root){
    if(!el.optimisticToggle || !el._dropPending)return;
    const toggle=el.optimisticToggle, drop=el._dropPending;
    const label=document.createElement("span");
    label.className="motion-note";
    label.setAttribute("role","status");
    label.hidden=true;
    const card=root.querySelector("ha-card");
    if(!card)return;
    card.style.position ||= "relative";
    card.append(label);
    let timer;
    el.optimisticToggle=function(...args){
      const result=toggle.apply(this,args);
      clearTimeout(timer);
      label.hidden=true;
      timer=setTimeout(()=>{
        if(!this.isConnected || !this._pendingToggles.length)return;
        label.textContent="Waiting for update…";
        label.hidden=false;
      },450);
      return result;
    };
    el._dropPending=function(pending,rollback){
      const result=drop.call(this,pending,rollback);
      if(!this._pendingToggles.length){
        clearTimeout(timer);
        label.hidden=!rollback;
        if(rollback){
          label.textContent="Change not confirmed";
          timer=setTimeout(()=>label.hidden=true,2600);
        }
      }
      return result;
    };
  }
  // Wall-only layout. Keep Jelly's picker, directory and SIP dial event.
  function panelDial(card,root){
    const side=root.querySelector('.right-panel'), wheel=root.querySelector('.picker-wheel');
    if(!side || !wheel || !card._picker || side.querySelector('.hold-dial'))return;
    const style=document.createElement('style');
    style.textContent=`
      .header,.picker-item ha-icon{display:none}
      .body{gap:8px;padding:0 10px 0 6px}
      .picker-panel{flex:1;min-width:0;width:auto}
      .picker-wheel{touch-action:none;mask-image:linear-gradient(transparent,#000 11%,#000 89%,transparent)}
      .picker-highlight{height:40px;inset-inline:0;border:0;background:#cba6f71c;border-radius:11px}
      .picker-item{box-sizing:border-box;height:40px;padding:0 0 0 9px;gap:0;pointer-events:auto;
        font-size:clamp(13px,5.55cqw,16px);font-weight:500;letter-spacing:-.25px;color:#b4b5ce}
      .picker-item.selected{color:#e2c8ff;font-weight:650}
      .right-panel{width:31%;gap:7px}
      .right-panel .dial-title{font-size:13px;font-weight:600;color:#cacedf}
      .hold-dial{width:100%;min-height:66px;padding:6px 0;box-sizing:border-box;border:0;
        background:#94e2d517;color:#94e2d5;display:grid;place-items:center;gap:3px;
        font:600 clamp(11px,4.3cqw,13px)/1.2 system-ui;cursor:pointer;border-radius:15px;
        touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
      .hold-dial svg{width:34px;height:34px;transform:none}
      .hold-dial .progress{stroke-dasharray:100;stroke-dashoffset:100}
      .hold-dial.holding{background:#94e2d52e}
      .hold-dial.holding .progress{stroke-dashoffset:0;transition:stroke-dashoffset 650ms linear}
      .hold-dial:disabled{opacity:.45}
      @container sip-card (max-width:255px){.picker-item{padding-left:4px;font-size:13px}.body{gap:4px;padding-inline:5px}}
    `;
    root.append(style);
    card._swipe?.destroy();
    side.innerHTML=`<span class="dial-title">Intercom</span>
      <button class="hold-dial" type="button">
        <svg viewBox="0 0 36 36" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="18" cy="18" r="16" opacity=".18"/>
          <circle class="progress" cx="18" cy="18" r="16" pathLength="100" transform="rotate(-90 18 18)"/>
          <path fill="currentColor" stroke="none" d="M12 9.5h2l2.1 5-2.2 2.1a14 14 0 0 0 5.5 5.5l2.1-2.2 5 2.1v2c0 1.5-1.3 2.8-3 2.5A18 18 0 0 1 9.5 12.5c-.3-1.7 1-3 2.5-3Z"/>
        </svg><span>Hold to dial</span>
      </button>`;
    const btn=side.querySelector('button'), picker=card._picker;
    // Remeasure after styling, including when an inactive page becomes visible.
    card._buildPicker();
    let tap,hold;
    const selected=()=>wheel.querySelector('.picker-item.selected');
    const sync=()=>{
      const item=selected();
      btn.disabled=!item;
      btn.setAttribute('aria-label','Hold to dial '+(item?.textContent||'a room'));
      if(hold && item!==hold.item)cancel();
    };
    function cancel(){
      if(hold)clearTimeout(hold.timer);
      hold=null;
      btn.classList.remove('holding');
    }
    new MutationObserver(sync).observe(wheel.querySelector('.picker-track'),{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
    sync();
    wheel.tabIndex=0;
    wheel.setAttribute('aria-label','Intercom rooms');
    wheel.addEventListener('pointerdown',e=>{
      cancel();
      const item=e.target.closest('.picker-item');
      tap=item && e.isPrimary ? {x:e.clientX,y:e.clientY,index:Number(item.dataset.index)} : null;
    });
    wheel.addEventListener('pointermove',e=>{if(tap&&Math.hypot(tap.x-e.clientX,tap.y-e.clientY)>7)tap=null});
    wheel.addEventListener('pointercancel',()=>tap=null);
    wheel.addEventListener('pointerup',()=>{
      if(tap)picker.selectIndex(tap.index);
      tap=null;
    });
    wheel.addEventListener('keydown',e=>{
      if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
      e.preventDefault();cancel();
      picker.selectIndex(picker.selectedIndex+(e.key==='ArrowDown'?1:-1));
    });
    const centered=item=>{
      const a=wheel.getBoundingClientRect(),b=item?.getBoundingClientRect();
      return !!b?.height && Math.abs(b.y+b.height/2-a.y-a.height/2)<2 && !wheel.classList.contains('grabbing');
    };
    function start(e){
      const item=selected();
      if(hold||!centered(item)||document.hidden)return;
      const press=hold={item,x:e.clientX,y:e.clientY,id:e.pointerId};
      btn.classList.add('holding');
      press.timer=setTimeout(()=>{
        if(hold!==press)return;
        cancel();
        if(card.isConnected&&!document.hidden&&selected()===item&&centered(item))card._onDial();
      },650);
    }
    btn.addEventListener('contextmenu',e=>e.preventDefault());
    btn.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      btn.setPointerCapture(e.pointerId);start(e);
    });
    btn.addEventListener('pointermove',e=>{
      if(hold&&hold.id===e.pointerId&&Math.hypot(hold.x-e.clientX,hold.y-e.clientY)>14)cancel();
    });
    btn.addEventListener('keydown',e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)start(e)}
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture','blur','keyup'])btn.addEventListener(type,cancel);
  }
  // Wall-only controls. The underlying knob still owns the scale, step,
  // gradient and service dispatch. Mirror both display and hit coordinates.
  function guardCoolingDial(el,root) {
    const svg=root.querySelector(".knob-svg"), value=root.querySelector(".value-wrap");
    const label=root.querySelector(".knob-label");
    if(!el.config?.cooling_arc || !svg || !value)return;
    const style=document.createElement("style");
    style.textContent=`
      .knob-svg {transform:scaleX(-1);pointer-events:none;touch-action:pan-y!important}
      .knob-svg[data-edit] {pointer-events:auto;touch-action:none!important;cursor:grab}
      .knob-svg[data-edit] .knob-outer-arc {stroke:#cba6f7;stroke-width:2}
      .knob-svg[data-empty] .knob-spokes {visibility:hidden}
      .value-wrap {position:relative;pointer-events:auto;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
      .value-wrap[data-edit]::before {content:"";position:absolute;right:calc(100% + 3px);top:35%;width:14px;height:16px;
        background:center/contain no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 18 20' fill='none' stroke='%23cba6f7' stroke-width='2'%3E%3Crect x='3' y='9' width='12' height='9' rx='2'/%3E%3Cpath d='M6 9V5a4 4 0 018 0M9 12v3'/%3E%3C/svg%3E")}
      .knob-label[data-undo] .status {visibility:hidden}
      .dial-undo {position:absolute;bottom:0;pointer-events:auto;border:0;background:none;padding:0;
        cursor:pointer;color:#dabaff;white-space:nowrap;font:600 min(13px,7cqw)/1.15 system-ui}
      .dial-undo::after {content:"";position:absolute;inset:-4px -6px -6px}
      @keyframes undoFade {80%{opacity:1}100%{opacity:.55}}
      @media(prefers-reduced-motion:no-preference){.dial-undo {animation:undoFade 10s linear}}
    `;
    root.append(style);
    const undo=document.createElement("button");
    undo.className="dial-undo";
    undo.hidden=true;
    label.append(undo);
    let hold,drag,lockTimer,undoTimer,original;
    const available=()=>canOperate(el) && el.hass?.connected!==false && !el.hasAttribute("data-offline") &&
      !["off","unavailable","unknown",undefined].includes(el.stateObj()?.state);
    function lock(){
      clearTimeout(lockTimer);
      svg.removeAttribute("data-edit");
      value.removeAttribute("data-edit");
      value.setAttribute("aria-pressed","false");
    }
    function extend(){
      clearTimeout(lockTimer);
      if(svg.hasAttribute("data-edit"))lockTimer=setTimeout(lock,5000);
    }
    function unlock(){
      if(!available())return;
      svg.setAttribute("data-edit","");
      value.setAttribute("data-edit","");
      value.setAttribute("aria-pressed","true");
      extend();
    }
    value.setAttribute("role","button");
    value.tabIndex=0;
    value.setAttribute("aria-label","Hold to unlock temperature dial");
    value.title="Hold to unlock temperature dial";
    lock();
    function cancelHold(){clearTimeout(hold?.timer);hold=null;}
    value.addEventListener("keydown",e=>{
      if(["Enter"," "].includes(e.key)){e.preventDefault();unlock();}
    });
    value.addEventListener("contextmenu",e=>e.preventDefault());
    value.addEventListener("pointerdown",e=>{
      if(!e.isPrimary || e.button!==0 || !available())return;
      cancelHold();
      value.setPointerCapture(e.pointerId);
      hold={id:e.pointerId,x:e.clientX,y:e.clientY,timer:setTimeout(unlock,500)};
    });
    value.addEventListener("pointermove",e=>{
      if(hold && Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>=8)cancelHold();
    });
    for(const type of ["pointerup","pointercancel","lostpointercapture"])
      value.addEventListener(type,cancelHold);

    const draw=el._drawKnob.bind(el);
    el._drawKnob=v=>{
      svg.toggleAttribute("data-empty",v>=el._getMax());
      draw(v);
    };
    svg.toggleAttribute("data-empty",el._currentValue>=el._getMax());
    function forget(){
      clearTimeout(undoTimer);
      original=null;
      undo.hidden=true;
      label.removeAttribute("data-undo");
    }
    const send=el._sendValue.bind(el);
    el._sendValue=next=>{
      if(!available())return;
      const targets=el.dialTargets || [el.stateObj().attributes.temperature];
      if(!original && targets.every(Number.isFinite) && targets.some(v=>v!==next))
        original=targets.slice();
      if(original){
        const distinct=[...new Set(original)];
        undo.textContent="↶ "+(distinct.length===1?"Restore "+distinct[0]+"°":distinct.join("° / ")+"°");
        undo.setAttribute("aria-label","Restore "+original.join(" and ")+" degrees");
        undo.hidden=false;
        label.setAttribute("data-undo","");
        clearTimeout(undoTimer);
        undoTimer=setTimeout(forget,10000);
        for(const a of undo.getAnimations())a.currentTime=0;
      }
      extend();
      send(next);
    };
    undo.addEventListener("click",e=>{
      e.stopPropagation();
      if(!original || !available() || drag)return;
      const targets=original;
      forget();lock();
      if(targets.length===1){
        el._setValueOptimistic(targets[0]);
        send(targets[0]);
      }else el.restorePair(targets);
    });
    // Intercept the native knob handlers, which otherwise also commit on cancel.
    function finish(commit){
      if(!drag)return;
      const d=drag;
      drag=null;
      if(svg.hasPointerCapture(d.id))svg.releasePointerCapture(d.id);
      const next=commit && available() ? d.preview : d.start;
      el._setValueOptimistic(next);
      if(next!==d.start)el._sendValue(next);
      extend();
    }
    for(const type of ["pointerdown","pointermove","pointerup","pointercancel","lostpointercapture"]){
      svg.addEventListener(type,e=>{
        e.stopImmediatePropagation();
        if(type==="pointerdown"){
          if(!e.isPrimary || e.button!==0 || drag || !svg.hasAttribute("data-edit") || !available())return;
          svg.setPointerCapture(e.pointerId);
          clearTimeout(lockTimer);
          drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:el._currentValue,preview:el._currentValue};
        }else if(drag && drag.id===e.pointerId){
          if(type!=="pointermove")return finish(type==="pointerup");
          if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5 && drag.preview===drag.start)return;
          const box=svg.getBoundingClientRect();
          const x=box.left+box.width/2-e.clientX,y=e.clientY-box.top-box.height/2;
          if(Math.hypot(x,y)<box.width*.22)return;
          const angle=(Math.atan2(y,x)*180/Math.PI+450)%360;
          if(angle>140 && angle<220)return;
          drag.preview=el._angleToValue(angle);
          el._setValueOptimistic(drag.preview);
        }
      },true);
    }
    const reset=()=>{cancelHold();finish(false);lock();};
    new MutationObserver(()=>{if(el.hasAttribute("data-quiet"))reset();if(!available()){reset();forget();}}).observe(el,
      {attributes:true,attributeFilter:["data-quiet","data-offline"]});
    new MutationObserver(()=>{if(!available()){reset();forget();}}).observe(root.querySelector(".front-face"),
      {attributes:true,attributeFilter:["data-state"]});
  }
  function dressCard(el) {

    const root=el.shadowRoot;
    if(!root || root.querySelector("style[data-jelly-motion]"))return;
    const style=document.createElement("style");
    style.dataset.jellyMotion="";
    style.textContent=motionCss;
    root.append(style);
    if(el.localName==="jelly-sip-card")panelDial(el,root);
    if(el.localName==="jelly-knob-card"){mountGradient(root);guardCoolingDial(el,root);}
    if(["jelly-group-toggle-card","jelly-toggle-card","jelly-knob-card"].includes(el.localName))pendingFeedback(el,root);
    if(["jelly-tv-card","jelly-apple-tv-card"].includes(el.localName))artworkTransition(root.querySelector(".poster img"),()=>!el.hasAttribute("data-quiet"));
    // React to actual changes, never simulate a device reporting success.
    const animate=(node,frames,ms)=>{
      if(!node || el.hasAttribute("data-quiet") || (reduced.matches && !el.hasAttribute("data-panel-motion")))return;
      node.animate(frames,{duration:ms,easing:"ease-out"});
    };
    if (el.localName==="jelly-solar-card") {
      const bars=root.querySelector(".bars");
      if(bars){
        // Both the embedded and HA cards write the measured percentage to
        // inline height. Read the target, never the animated height or min-height.
        let entered=false;
        const paintBars=()=>{
          for(const bar of bars.children){
            bar.toggleAttribute("data-yield",!bar.hasAttribute("data-empty") &&
              Number.parseFloat(bar.style.height)>0);
          }
          if(entered || !bars.querySelector("[data-current]"))return;
          entered=true;
          animate(bars,[{opacity:.4,transform:"scaleY(.25)",transformOrigin:"bottom"},{opacity:1,transform:"scaleY(1)",transformOrigin:"bottom"}],timing.reveal);
        };
        new MutationObserver(paintBars).observe(bars,{childList:true,attributes:true,
          subtree:true,attributeFilter:["style","data-empty","data-current"]});
        paintBars();
      }
    }
    // A single visual response per change. Initial state is covered by the
    // card entrance. Never pulse an unavailable control or animate a dial drag.
    if (["jelly-group-toggle-card","jelly-toggle-card"].includes(el.localName)) {
      const changes=new MutationObserver(records=>{
        if(!el.isConnected || el.hasAttribute("data-quiet"))return;
        const seen=new Set();
        for(const {target,oldValue,attributeName} of records){
          const next=target.getAttribute(attributeName);
          if(!oldValue || !next || oldValue===next || ["unknown","unavailable"].includes(next))continue;
          const node=
            target.querySelector(".member-icon, .master-toggle, ha-icon") || target;
          if(!node || seen.has(node))continue;
          seen.add(node);
          animate(node,[{opacity:.54},{opacity:1}],timing.change);
        }
      });
      changes.observe(root,{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:["data-state","data-on"]});
    }
    root.addEventListener("load",e=>{
      if(e.target.localName==="img")animate(e.target,[{opacity:.3},{opacity:1}],timing.change);
    },true);
  }

  function bindFloorGesture(root, emit, canStart, managed) {
    let drag, swallow = false;
    const blocked = ".knob-svg,.picker-wheel,.swipe-track,.hold-dial,.fan-pill,input,select,textarea,[role=slider],[contenteditable=true],video";
    const blockedPath = path => path.some(n => n.matches?.(blocked) ||
      (n.matches?.(".scene-list,.scene-viewport") && n.scrollWidth > n.clientWidth + 2));
    const finish = (e, cancelled) => {
      const d = drag;
      if (!d || (e.pointerId != null && d.id !== e.pointerId)) return;
      drag = null;
      if (cancelled)d.clearInk?.();
      if (!d.horizontal) return;
      swallow = true;
      emit(cancelled ? "cancel" : "end", cancelled ? d.dx : e.screenX - d.start,
        Math.max(1, e.timeStamp - d.time));
      if (d.host.hasPointerCapture?.(d.id)) d.host.releasePointerCapture(d.id);
    };
    root.addEventListener("pointerdown", e => {
      if (!e.isPrimary || e.button !== 0) return;
      swallow = false;
      const path = e.composedPath();
      if(!canStart(e))return;
      const clearInk=touchFeedback(e,path,managed());
      if(blockedPath(path) || (root.clientWidth<=599 && path.some(n=>n.matches?.(".clusters"))))return;
      const target=path[0];
      drag = { clearInk, id:e.pointerId, start:e.screenX, y:e.screenY, time:e.timeStamp,
        host:root === document ? document.documentElement : root, target, dx:0 };
    }, true);
    root.addEventListener("pointermove", e => {
      const d = drag;
      if (!d || d.id !== e.pointerId) return;
      if(d.target.closest?.(".value-wrap[data-edit]")){drag=null;return;}
      const dx = e.screenX - d.start, dy = e.screenY - d.y;
      if (!d.horizontal) {
        if (Math.max(Math.abs(dx),Math.abs(dy)) < 8) return;
        d.clearInk?.();
        if (Math.abs(dy) > Math.abs(dx)*1.15) {drag=null;return;}
        if (Math.abs(dx) < Math.abs(dy)*1.15) return;
        d.horizontal = true;
        // Cancel the widget's hold/double-tap recognizer before taking capture.
        d.cancelEvent=new PointerEvent("pointercancel",{bubbles:true,composed:true,pointerId:d.id});
        d.target.dispatchEvent(d.cancelEvent);
        try {d.host.setPointerCapture(d.id);} catch {}
        emit("start",0,0);
      }
      d.dx = dx;
      emit("move",dx,e.timeStamp-d.time);
      if (e.cancelable) e.preventDefault();
    },{capture:true,passive:false});
    root.addEventListener("pointerup",e=>finish(e,false),true);
    root.addEventListener("pointercancel",e=>{if (e!==drag?.cancelEvent) finish(e,true);},true);
    window.addEventListener("blur",e=>finish(e,true));
    root.addEventListener("click",e=>{
      if (!swallow || !e.detail) return;
      swallow=false;
      e.preventDefault(); e.stopImmediatePropagation();
    },true);
  }
  // END shared Jelly motion
  const CSS = `
    :host { display:block; height:var(--wall-height,100dvh); position:relative; overflow:hidden;
      background:#181825; color:#cdd6f4; font-family:Inter, var(--paper-font-body1_-_font-family, system-ui, sans-serif);
      container-type:size; container-name:wall; -webkit-tap-highlight-color:transparent; user-select:none; -webkit-user-select:none; }
    .root { display:flex; flex-direction:column; height:100%; }
    /* All page container queries must see the same
       panel dimensions. Keep the host at its real size for HA and rotation. */
    .root.fit-panel {
      container:wall / size; position:absolute; left:50%; top:50%;
      width:1280px; height:800px; --wall-height:800px;
      transform:translate(-50%,-50%) scale(var(--fit-scale));
    }
    header { flex:0 0 auto; display:flex; align-items:center; gap:20px; padding:0 20px; height:54px;
      box-sizing:border-box; border-bottom:1px solid rgba(255,255,255,.07); background:#1e1e2e; }
    nav { display:flex; position:relative; height:100%; }
    .tab { appearance:none; background:none; border:0; color:#9399b2; font:inherit; font-size:15px; font-weight:600;
      padding:0 18px; min-width:48px; cursor:pointer; transition:color .25s; }
    .tab[aria-selected="true"] { color:#fff; }
    .ink { position:absolute; bottom:0; left:0; height:3px; border-radius:3px 3px 0 0; background:#cba6f7;
      transition:transform .35s cubic-bezier(.3,.8,.3,1), width .35s cubic-bezier(.3,.8,.3,1); }
    .title { font-size:19px; font-weight:600; color:#fff; margin-left:8px; display:flex; align-items:center; gap:10px; }
    .dots { display:flex; gap:5px; align-items:center; }
    .dot { width:6px; height:6px; border-radius:3px; background:#585b70; transition:width .3s, background .3s; }
    .dot.on { width:18px; background:#cba6f7; }
    .sp { flex:1; }
    .date { font-size:14px; color:#a6adc8; }
    .time { font-size:22px; font-weight:600; color:#fff; font-variant-numeric:tabular-nums; }
    .link-state { position:absolute; top:56px; left:50%; transform:translateX(-50%);
      z-index:10; background:#302838; color:#f9d698; padding:7px 14px; border-radius:16px;
      font-size:14px; white-space:nowrap; box-shadow:0 3px 12px #0005; }
    .viewport { flex:1 1 auto; min-height:0; overflow:hidden; position:relative; touch-action:pan-y; }
    .track { display:flex; height:100%; will-change:transform; transition:transform .24s cubic-bezier(.25,.8,.25,1); }
    .track.drag { transition:none; }
    .page { flex:0 0 100%; width:100%; height:100%; box-sizing:border-box; overflow-x:hidden; overflow-y:auto;
      overscroll-behavior:contain; -webkit-overflow-scrolling:touch; touch-action:pan-y; padding:12px 16px 16px; }
    .stack { display:flex; flex-direction:column; gap:12px; height:100%; min-height:640px; }
    .sec { display:grid; grid-template-columns:repeat(var(--columns,4), minmax(0,1fr)); gap:12px; min-height:0; }
    .main { flex:465 1 0; grid-template-rows:repeat(48, minmax(0,1fr)); row-gap:0; }
    .main > .slot { margin-bottom:12px; }
    .page[data-preset="split"] .slot {background:#252537}
    @container wall (min-width:941px) {
      /* The first tile spans the first two tracks, then transfers 30px to lighting.
         Its grid has three 12px gaps and 2.72 total fractional units. */
      .page[data-preset="split"] .main {
        --unit: calc((100% - 36px) / 2.72);
        grid-template-rows: max(230px,calc(1.08 * var(--unit) - 18px))
          minmax(180px,1fr) clamp(66px,10%,82px) max(125px,calc(.52 * var(--unit)));
        row-gap:12px;
      }
      .page[data-preset="split"] .main > .slot { margin-bottom:0; }
      /* Match the climate tracks. Keep lighting on its independent 48-row grid. */
      .page[data-preset="utility"] .stack { container-type:size; }
      .page[data-preset="utility"] .main {
        --climate-height:max(230px,calc(1.08 * (100cqh - 36px) / 2.72 - 18px));
      }
      /* Align lights and climate, then share the curtain strip with a compact toggle. */
      .page[data-preset="utility"] .main[data-layout="paired"] {
        --strip:clamp(66px,10cqh,82px);
        grid-template-rows:var(--climate-height) minmax(0,1fr) var(--strip);
        row-gap:12px;
      }
      .page[data-preset="utility"] .main[data-layout="paired"] > .slot { margin-bottom:0; }
      .page[data-preset="utility"] .main[data-layout="paired"] > .slot[data-compact-switch] {
        justify-self:end; width:92px;
      }
      .page[data-preset="utility"] .main[data-layout="paired"] > .slot[data-curtain]:has(+ [data-compact-switch]) {
        margin-right:104px;
      }
      /* All rows inherit the same four equal columns from .sec. */
      .page[data-preset="utility"] .utility { flex:0 0 max(125px,calc(.52 * (100cqh - 36px) / 2.72)); }
      .page[data-preset="utility"] .main:not([data-layout]) > .slot[data-knob] {
        grid-row:1 / 49; align-self:start; height:var(--climate-height); margin-bottom:0;
      }
      .page[data-preset="utility"] .main:not([data-layout]) > .slot[data-curtain] {
        grid-row:1 / 49; margin-top:calc(var(--climate-height) + 12px);
      }
    }

    .scenes { flex:74 1 0; }
    .utility { flex:186 1 0; }
    .slot { grid-column:var(--c); grid-row:var(--r, auto); min-width:0; min-height:0; display:block; position:relative;
      border-radius:22px; overflow:hidden; }
    .slot > * { display:block; width:100%; height:100%; }
    .main > .slot[style*="/ 49"] { margin-bottom:0; }
    .err { padding:12px; font-size:12px; color:#f38ba8; background:#26263a; height:100%; box-sizing:border-box; }
    .reduce .track { transition-duration:.01s; }
    @media (prefers-reduced-motion: reduce) { .track, .ink, .dot { transition-duration:.01s; } }

    .track { transition-duration:195ms; }
    .page { contain:layout paint; }
    .dots { position:relative; gap:0; }
    .dot { display:grid; place-items:center; width:40px; height:44px; background:none;
      padding:0; border:none; cursor:pointer; touch-action:pan-y; }
    .dot::before { content:""; border-radius:3px; width:6px; height:6px; background:#777a94; }
    .dots::after { content:""; position:absolute; left:10px; top:19px; width:20px; height:6px;
      background:#cba6f7; border-radius:4px; pointer-events:none; transform:translateX(var(--pos,0px));
      transition:transform 195ms cubic-bezier(.25,.8,.25,1); }
    .dots.tracking::after { transition:none; }
    .slot[data-loading]::after,.page[data-loading]::after { content:""; position:absolute; inset:0;
      pointer-events:none; border-radius:22px; background:
        linear-gradient(95deg,transparent 28%,#ffffff0a 48%,transparent 67%) 100% 0/240% 100%,
        linear-gradient(#424257 0 0) 16px 16px/36% 10px no-repeat,
        linear-gradient(#39394e 0 0) 16px 54%/62% 14px no-repeat,
        linear-gradient(#363648 0 0) 16px 82%/45% 8px no-repeat,#252537;
      animation:sweep 1.4s linear 2; }
    .floor-shell {position:absolute;inset:12px 16px 16px;display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:2fr 2fr 1fr;gap:12px;background:#181825;z-index:2}
    .page[data-life] {position:relative}
    .page[data-life]:not([data-life="active"]) [data-loading]::after {animation:none}
    .page[data-life][data-loading]::after {display:none}
    .page[data-loading] {position:relative}
    .page[data-loading]::after {inset:12px 16px 16px}
    .slot[data-knob][data-loading]::after {background:radial-gradient(circle closest-side,#252537 65%,#3c3c51 66% 73%,#252537 74%)}
    @keyframes sweep { to { background-position:-100% 0,16px 16px,16px 54%,16px 82%; } }
    /* The slot moves once. Late data fades into its stationary frame. */
    .panel-motion .page[data-life="active"] .slot[data-arriving] > * {
      animation: jelly-content-in 125ms ease-out;
    }
    @keyframes jelly-content-in { from {opacity:.25} to {opacity:1} }
    .root.reduce [data-loading]::after { animation:none }
    .root.reduce .track,.root.reduce .dots::after { transition-duration:85ms }
    @media(prefers-reduced-motion:reduce){
      .root:not(.panel-motion) [data-loading]::after {animation:none}
      .root:not(.panel-motion) .track,.root:not(.panel-motion) .dots::after {transition-duration:0ms}
    }
    .slot[data-failed]::after {content:"Widget unavailable";position:absolute;inset:0;display:grid;place-items:center;background:#272739;color:#f5c2e7}
    /* Responsive: narrower than 3 columns of comfort → 2 columns, scrolling vertically */
    @container wall (max-width: 940px) {
      .stack { height:auto; min-height:0; }
      .sec { grid-template-columns:repeat(2, minmax(0,1fr)); grid-auto-rows:minmax(200px, auto); }
      .main { grid-template-rows:none; row-gap:12px; flex:none; }
      .main > .slot { grid-column:auto; grid-row:auto; margin-bottom:0; min-height:230px; }
      .main > .slot:has(jelly-curtain-card) { min-height:120px; align-self:start; height:120px; width:100%; }
      .main > .slot[data-master-only] { min-height:68px; height:68px; align-self:start; }
      .main > .slot[data-knob] { min-height:360px; }
      .scenes, .utility { flex:none; }
      .scenes > .slot { grid-column:1 / -1; min-height:100px; }
      .utility > .slot { grid-column:auto; min-height:210px; }
      .date { display:none; }
      .title .dots { display:none; }
    }
    @container wall (max-width: 560px) {
      /* Single-column rows follow the 120px curtain cards on both floors. */
      .page[data-preset="split"] .main,
      .page[data-preset="utility"] .main { grid-auto-rows:auto; }
      .page[data-preset="split"] .main > .slot:has(> jelly-scene-card) { min-height:120px; }
      .page[data-preset="utility"] .scenes { grid-auto-rows:68px; --jelly-scene-width:44px; --jelly-scene-font:12px; }
      .page[data-preset="utility"] .scenes > .slot { min-height:0; }
      .page[data-preset="utility"] .utility > .slot:has(> jelly-sip-card) { display:none; }

      .sec { grid-template-columns:minmax(0,1fr); }
      header { gap:8px; padding:0 8px; }
      .tab { padding:0 11px; }
      .title { display:none; }
    }
  `;

  class PagesStrategy extends HTMLElement {
    static generate(config) {
      return {title:config.title, swipe_nav:{enable:false}, views:paths(config).map(page => ({
        path:page, title:label(config, page), type:"panel", theme:config.theme,
        icon:config.floors[page].icon || "mdi:view-dashboard",
        cards:[{...config, type:"custom:jelly-pages-card", page, sync_url:true}]
      }))};
    }
    static getConfigElement() { return document.createElement("jelly-pages-editor"); }
  }

  class JellyPages extends HTMLElement {
    static getConfigElement() { return document.createElement("jelly-pages-editor"); }
    static getStubConfig() {
      return {type:"custom:jelly-pages-card",floor_sleep:true,visible_floors:["one","two","three"],
        floors:{one:{...newLayout(),title:"One"},two:{...newLayout(),title:"Two"},three:{...newLayout(),title:"Three"}}};
    }

    get panelContacts() {
      return this._contacts.filter(r => r.extension !== this.localExtension);
    }

    callPanel(extension, floor) {
      const room = this.panelContacts.find(r => r.extension === extension);
      if (!room || this._pages[this._index] !== floor || !canOperate(this) ||
          document.hidden || Date.now() - (this.lastCall || 0) < 2500) return;
      const {panel_package:pkg,panel_user_agent:agent}=this._config;
      if (!agent || !navigator.userAgent.includes(agent) || !/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/.test(pkg)
          || !this._contacts.some(r => r.extension === this.localExtension) || this._moving || this._lost) {
        this.dispatchEvent(new CustomEvent("hass-notification", {
          bubbles:true, composed:true, detail:{message:"Use a configured wall tablet to call a room."}
        }));
        return;
      }
      this.lastCall = Date.now();
      const fields = ["action="+pkg+".CALL", "package="+pkg,
        "S.destination=" + room.extension, "S.display_name=" + encodeURIComponent(room.name),
        "B.video=true", "S.request_id=wall-" + this.lastCall, "end"];
      window.location.assign("intent:#Intent;" + fields.join(";"));
    }

    constructor() {
      super();
      this._hass = null;
      this._index = 2;
      this._cards = [];
      this._records = new Map();
      this._visibility = () => {
        this._quiet();
        if(document.hidden){clearTimeout(this._retry);return;}
        if(!this._moving){this._resume();this._flush();}
        this._checkLink();
      };

      this._built = false;
      this._dx = 0;
      this.attachShadow({ mode: "open" });
      this._onResize = () => {
        const width=this.clientWidth;
        const height=Math.max(240,window.innerHeight-this.getBoundingClientRect().top);
        this.style.setProperty("--wall-height",height+"px");
        const root=this._nodes.root;
        const fit=this.localName==="jelly-pages-card" && window.innerWidth>window.innerHeight &&
          width>=640 && height>=410 && (width<1280 || height<800);
        this._fitScale=fit ? Math.min(width/1280,height/800) : 1;
        root.classList.toggle("fit-panel",fit);
        if(fit)root.style.setProperty("--fit-scale",String(this._fitScale));
        else root.style.removeProperty("--fit-scale");
        this._pageWidth = this.shadowRoot.querySelector(".viewport").clientWidth;
        this._applyOffset(false);
        this._syncUi();
      };
      this._onPop = () => { const i = this._pageFromUrl(); if (i != null && i !== this._index) this._go(i, false); };
    }

    setConfig(config) {
      const pages=paths(config);
      if(this._built) {
        this.disconnectedCallback();
        this._cards=[];
        this._records.clear();
        this._built=false;
        this._incoming=null;
        this._lost=0;
        this.shadowRoot.replaceChildren();
      }
      this._config=config;
      this._pages=pages;
      this._contacts=(config.contacts || []).filter(r=>/^\d{1,15}$/.test(r.extension));
      this.localExtension=null;
      try {
        if (config.panel_identity_key) this.localExtension=localStorage.getItem(config.panel_identity_key);
      } catch {}
      this._index=this._pageFromUrl() ?? Math.max(0,pages.indexOf(config.page));
      if (this.isConnected) this.connectedCallback();
    }


    set hass(h) {
      const previous=this._hass;
      this._hass = h;

      if(h.connected===false || previous?.connected===false || !previous)this._link(h.connected!==false);
      if(h.connected===false || this._moving || document.hidden || this._updateFrame)return;
      // Keep the newest snapshot when telemetry arrives in bursts.
      this._updateFrame=requestAnimationFrame(()=>{
        this._updateFrame=0;
        if(this.isConnected && !this._moving && !document.hidden)this._flush();
      });
    }
    get hass() { return this._hass; }

    // HA owns the socket and resubscribes on reconnect. Keep the last painted
    // snapshot inert rather than substituting "off" for a missing connection.
    _link(ok) {
      if(!this._built)return;
      const note=this.shadowRoot.querySelector(".link-state");
      const view=this.shadowRoot.querySelector(".viewport");
      if(!note || !view)return;
      if(ok){
        clearTimeout(this._retry);
        if(this._lost){
          for(const record of this._records.values())record.last=null;
          this._lost=0;
          note.hidden=true;
          view.inert=previewContext(this);
          this._quiet();
        }
        return;
      }
      if(!this._lost){
        this._lost=Date.now();
        note.hidden=false;
        view.inert=true;
        this._quiet();
      }
      const elapsed=Date.now()-this._lost;
      note.textContent=elapsed<15000?"Reconnecting · controls paused":"Offline · last known values";
      clearTimeout(this._retry);
      if(document.hidden || !this.isConnected)return;
      // Reload only managed panels. Never loop while HA or the LAN is down.
      if(elapsed>=60000 && this._panelMotion && this._config.panel_identity_key && navigator.onLine && !previewContext(this)){
        try {
          const key="jelly.lastRecovery";
          if(Date.now()-Number(sessionStorage.getItem(key))>900000){
            sessionStorage.setItem(key,String(Date.now()));
            location.reload();
            return;
          }
        } catch {}
      }
      this._retry=setTimeout(()=>this._checkLink(),5000);
    }
    async _checkLink(){
      const h=this._hass;
      if(!h || document.hidden || !this.isConnected || this._checking || previewContext(this))return;
      if(h.connected===false){this._link(false);return;}
      if(!h.callWS || !this._panelMotion)return;
      // A sleeping WebView can still report connected on a dead socket.
      this._checking=true;
      let timer;
      try {
        await Promise.race([h.callWS({type:"get_config"}),
          new Promise((_,reject)=>{timer=setTimeout(reject,5000);})]);
        if(this.isConnected && this._hass?.connected!==false && this._lost){
          this._link(true);
          if(!this._moving && !document.hidden)this._flush();
        }
      }catch{
        if(this.isConnected && h.connection===this._hass?.connection)this._link(false);
      }finally{clearTimeout(timer);this._checking=false;}
    }

    _register(el, cfg, slot) {
      const page = slot.closest(".page").dataset.p;
      const dependencies = new Set();
      const collect = value => {
        if (typeof value === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(value)) dependencies.add(value);
        else if (value && typeof value === "object") Object.values(value).forEach(collect);
      };
      collect(cfg);
      // Let unknown widgets resolve their own dependencies.
      const known = /^custom:jelly-(home|knob|group-toggle|curtain|scene|solar|sip|printer|apple-tv)(-card)?$/.test(cfg.type);
      this._records.set(el,{page, ids:known ? [...dependencies] : null, slot, cfg});
      this._cards.push(el);
      el.toggleAttribute("data-panel-motion",!!this._panelMotion);
      if(el.localName.startsWith("jelly-"))dressCard(el);
      this._deliver(el,true);
      el.toggleAttribute("data-quiet",!!(this._static || this._lost || this._moving ||
        document.hidden || page!==this._pages[this._index]));
      if(el.localName==="jelly-overview-card")this._quiet();
    }

    _deliver(el, initial=false) {
      const entry=this._records.get(el), h=this._hass;
      if (!entry || !h || this._lost || h.connected===false || (!initial && entry.page!==this._pages[this._index])) return;
      const {last,ids,cfg}=entry;
      const solar=cfg.type==="custom:jelly-solar-card";
      const minute=cfg.type==="custom:jelly-home-card" || solar ? Math.floor(Date.now()/60000) : 0;
      // A name-selected TV has no fixed entity ID. Follow the same entity
      // and device registries the Apple TV adapter uses for selection.
      if(cfg.type==="custom:jelly-apple-tv-card" && cfg.device_name &&
          (entry.entities!==h.entities || entry.devices!==h.devices || !entry.resolved)){
        entry.entities=h.entities;
        entry.devices=h.devices;
        entry.resolved=Object.values(h.entities||{}).filter(e=>e.platform==="apple_tv" &&
          e.entity_id.startsWith("media_player.")).map(e=>e.entity_id).concat(ids || []);
        entry.last=null;
      }
      if (ids && entry.last && last.connected===h.connected && last.config===h.config &&
          last.language===h.language && last.locale===h.locale && entry.minute===minute &&
          !el._pendingToggles?.length && (entry.resolved||ids).every(id=>{
            if(last.states[id]!==h.states[id] || last.entities?.[id]!==h.entities?.[id])return false;
            const members=h.states[id]?.attributes?.entity_id;
            return !Array.isArray(members) || members.every(m=>last.states[m]===h.states[m] &&
              last.entities?.[m]===h.entities?.[m]);
          })) return;
      try {
        // Re-check visibility and connectivity at dispatch, including delayed
        // tap and undo callbacks that can outlive the original HA snapshot.
        const dispatch=(...args)=>canOperate(el)?this._hass.callService(...args):Promise.resolve();
        if(cfg.type==="custom:jelly-knob-card" && cfg.partner){
          const pair=[cfg.entity,cfg.partner],units=pair.map(id=>h.states[id]);
          const pairReady=()=>pair[0]!==pair[1] && pair.every(id=>/^climate\.[a-z0-9_]+$/.test(id) &&
            ![undefined,"unknown","unavailable"].includes(this._hass?.states[id]?.state));
          const ready=h.connected!==false&&pairReady();
          const [a,b]=units;
          el.dialTargets=units.map(s=>s?.attributes.temperature);
          el.restorePair=targets=>{
            if(!canOperate(el)||!ready||!pairReady()||targets?.length!==2||!targets.every(Number.isFinite))return;
            pair.forEach((entity_id,i)=>dispatch("climate","set_temperature",{entity_id,temperature:targets[i]}));
          };
          const mismatch=ready&&(a.state!==b.state||a.attributes.temperature!==b.attributes.temperature);
          const primary=ready?(a.state==='off'?b:a):{state:'unavailable',attributes:{}};
          const temps=units.map(s=>s?.attributes.current_temperature).filter(Number.isFinite);
          const merged={...primary,entity_id:cfg.entity,attributes:{...primary.attributes,
            current_temperature:temps.length?temps.reduce((x,y)=>x+y)/temps.length:null}};
          const states=Object.create(h.states);
          states[cfg.entity]=merged;
          el.hass={...h,states,callService:(domain,action,data,...rest)=>{
            if(domain==='climate'){
              if(!ready||!pairReady()||data.entity_id!==cfg.entity)return Promise.resolve();
              data={...data,entity_id:pair};
            }
            return dispatch(domain,action,data,...rest);
          }};
          if(el.$status&&(!ready||mismatch))el.$status.textContent=ready?'ACs differ':'AC unavailable';
        }else if(cfg.type==="custom:jelly-scene-card" && cfg.lighting_only){
          const lightingPresets=entry.presets ??= lightingScenes(cfg.entries);
          const states=Object.create(h.states);
          for(const [id] of lightingPresets) states[id]={entity_id:id,state:"unknown",attributes:{}};
          el.hass={...h,states,callService:(domain,action,data)=>{
            const entities=lightingPresets.get(data.entity_id);
            if(!entities||domain!=='scene'||action!=='turn_on'||h.connected===false)
              return Promise.reject(new Error('Scene unavailable'));
            if(!canOperate(el))return Promise.resolve();
            if(Object.keys(entities).some(id=>!['on','off'].includes(this._hass.states[id]?.state)))
              return Promise.reject(new Error('Light unavailable'));
            return dispatch('scene','apply',{entities:{...entities}});
          }};
        }else el.hass={...h,callService:dispatch};
        syncActivity(el,h);
        entry.slot.removeAttribute("data-failed");
        entry.last=h;
        entry.minute=minute;
        this._ready(entry.slot);
      } catch (err) {
        console.warn("Jelly card update failed",el.localName,err);
        this._ready(entry.slot);
        entry.slot.dataset.failed="true";
      }
    }
    _flush() {
      if(this._lost || this._hass?.connected===false)return;
      for (const card of this._cards) {
        if (this._records.has(card)) this._deliver(card);

      }
    }
    _quiet() {
      for (const [el,entry] of this._records) {
        const quiet=!!this._lost || this._moving || document.hidden || entry.page!==this._pages[this._index];
        el.toggleAttribute("data-quiet",quiet || this._static);
        if(el.localName==="jelly-overview-card")el.setVisible?.(!quiet,this._static,this._panelMotion);
      }
      for(const el of this.shadowRoot.querySelectorAll("jelly-vacuum-card[data-demo]")){
        el.toggleAttribute("data-quiet",this._static || this._moving || document.hidden ||
          el.closest(".page").dataset.p!==this._pages[this._index]);
      }

    }
    _ready(slot) {
      if (!slot?.hasAttribute("data-loading")) return;
      if(slot.classList.contains("page")){
        clearTimeout(slot.deadline);
        slot.querySelector(".floor-shell")?.remove();
      }
      if(this._panelMotion && slot.classList.contains("slot") &&
         slot.closest(".page")?.dataset.life==="active" && this._wave?.ranks.has(slot)){
        slot.dataset.arriving="";
        setTimeout(()=>slot.removeAttribute("data-arriving"),200);
      }
      slot.removeAttribute("data-loading");
      this._wave?.reveal(slot);
      if(this._panelMotion && slot.closest(".page")?.dataset.life==="active")this._planPrime();
    }
    _settle() {
      clearTimeout(this._settleTimer);
      this._moving=false;
      // A slow drag shortens just that slide. Preserve the actual motion preference.
      this._reduce=this._static;
      this._nodes.root.classList.toggle("reduce",this._static);
      if(this._cursor!==this._index){
        this._cursor=this._index;
        this._placeRing();
        this._applyOffset(false);
      }
      this.shadowRoot.querySelector(".root").classList.remove("moving");
      if(this._pendingEntrance && this._incoming)this._stagePage(this._incoming,false);
      this._pendingEntrance=false;
      this._resume();
      this._incoming=null;
      this._flush();
      this._quiet();
    }
    getCardSize() { return 12; }
    getGridOptions() { return { columns: 12, rows: "auto" }; }

    connectedCallback() {
      if (!this._config || this._timer) return;
      if (!this._built) this._build();
      document.addEventListener("visibilitychange",this._visibility);
      if(this._hass)this._link(this._hass.connected!==false);
      this._visibility();
      window.addEventListener("online",this._visibility);
      window.addEventListener("pageshow",this._visibility);
      window.addEventListener("resize", this._onResize);
      window.addEventListener("popstate", this._onPop);
      window.addEventListener("location-changed", this._onPop);
      this._tick();
      this._timer = setInterval(() => this._tick(), 10000);
      requestAnimationFrame(() => { this._onResize(); this._syncUi(); });
      if (typeof ResizeObserver !== "undefined") {
        this._ro = new ResizeObserver(this._onResize);
        this._ro.observe(this);
      }
    }
    disconnectedCallback() {
      this._stopPrime();
      this._wave?.cancel();
      this._wave=null;
      window.removeEventListener("resize", this._onResize);
      window.removeEventListener("popstate", this._onPop);
      window.removeEventListener("location-changed", this._onPop);
      document.removeEventListener("visibilitychange",this._visibility);
      window.removeEventListener("online",this._visibility);
      window.removeEventListener("pageshow",this._visibility);
      clearTimeout(this._retry);
      cancelAnimationFrame(this._updateFrame);
      this._updateFrame=0;
      clearInterval(this._timer);
      this._timer=null;
      cancelAnimationFrame(this._batch);
      for(const pg of this.shadowRoot.querySelectorAll(".page")){
        clearTimeout(pg.standby);
        clearTimeout(pg.expiry);
        pg.expiry=null;
      }
      clearTimeout(this._watch);
      clearTimeout(this._settleTimer);
      cancelAnimationFrame(this._paint);
      this._source=null;
      this._moving=false;
      this._paint=0;
      this._ro?.disconnect();
    }

    // ── URL helpers ───────────────────────────────────────────
    _pageFromUrl() {
      if(!(this._config.sync_url ?? this._config.type==="custom:jelly-pages"))return null;
      const seg = location.pathname.split("/").filter(Boolean).pop();
      const i = this._pages.indexOf(seg);
      return i >= 0 ? i : null;
    }
    _writeUrl(i) {
      if(previewContext(this) || !(this._config.sync_url ?? this._config.type==="custom:jelly-pages"))return;
      const parts = location.pathname.replace(/\/$/,"").split("/");
      if (this._pages.includes(parts[parts.length - 1])) parts[parts.length - 1] = this._pages[i];
      else { if (parts[parts.length - 1] === "") parts.pop(); parts.push(this._pages[i]); }
      const url = parts.join("/") + location.search + location.hash;
      try { history.pushState(history.state, "", url); } catch (_) { /* ignore */ }
    }

    // ── Build ─────────────────────────────────────────────────
    _build() {
      this._built = true;
      this._lazy=this._config.floor_sleep===true;
      const r = this.shadowRoot;
      r.innerHTML = `<style>${CSS}
        .root:not(.tabs) header nav { display:none; }
        .root:not(.tabs) header { position:relative; }
        .root:not(.tabs) header .title { display:flex; margin-left:0; position:absolute; left:50%; transform:translateX(-50%); }
        .root:not(.tabs) header .dots { display:flex; }
        .root.no-header header { display:none; }
        .root.no-header .page { padding:0; }
        @container wall (max-width:560px){
          .root:not(.tabs) header .title {position:static;transform:none}
          header .ttl {display:none}
          .root.tabs header .date {display:none}
          nav {overflow:auto}
        }
      </style>
        <div class="root">
          <header>
            <nav role="tablist">${this._pages.map((p, i) =>
              `<button class="tab" role="tab" data-i="${i}">${p.toUpperCase()}</button>`).join("")}
              <div class="ink"></div></nav>
            <div class="title"><span class="ttl"></span><span class="dots" role="tablist" aria-label="Floor">${this._pages.map((id,i) => `<button type="button" role="tab" class="dot"  data-i="${i}"></button>`).join("")}</span></div>
            <div class="sp"></div>
            <div class="date"></div><div class="time"></div>
          </header>
          <div class="link-state" role="status" hidden></div>
          <div class="viewport"><div class="track">${this._pages.map((p) => `<section class="page" data-p="${p}"></section>`).join("")}</div></div>
        </div>`;
      const root=r.querySelector(".root");
      root.querySelector(".viewport").inert=previewContext(this);
      root.classList.toggle("no-header",this.localName==="jelly-layout-card");
      root.classList.toggle("tabs",this._config.show_tabs===true);
      r.querySelectorAll(".dot").forEach((dot,i)=>dot.setAttribute("aria-label",label(this._config,this._pages[i])));
      this._wireSwipe(root);
      r.querySelectorAll(".tab").forEach((b) =>
        b.addEventListener("click", () => this._go(Number(b.dataset.i), true)));
      r.querySelectorAll(".page").forEach((pg) => {
        const id = pg.dataset.p;
        pg.setAttribute("aria-hidden",String(id!==this._pages[this._index]));
        const floor = this._config.floors[id];
        pg.dataset.preset=floor.preset || "grid";
        if(this._lazy)return this._layout(pg);
        if (floor?.sections) {
          this._fill(pg, floor.sections);
        } else if (floor?.cards?.length) {
          this._mount(pg, floor.cards.length===1 ? floor.cards[0] : floor);
        } else {
          pg.innerHTML = '<p style="margin:24px;color:#a6adc8">No widgets configured yet.</p>';
        }
      });

      this._syncUi();
    }

    // Keep only layout and configuration for an unvisited or expired floor.
    // The SIP service runs in Android. These cards are only its dial controls.
    _layout(pg) {
      pg.queue=[];
      pg.dataset.life="cold";
      const floor=this._config.floors[pg.dataset.p];
      if(floor.sections) {
        this._fill(pg,floor.sections);
        if(this._panelMotion && pg.dataset.p!==this._pages[this._index])
          stageCards(pg.querySelectorAll(".stack .slot"),true);
      }
      else {
        pg.innerHTML='<div class="floor-shell" aria-hidden="true">'+
          '<div class="slot" data-loading></div>'.repeat(12)+'</div>';
        pg.queue.push([pg,floor.cards?.length===1 ? floor.cards[0] : floor]);
      }
    }
    _park(pg){
      if(pg.expiry)return;
      pg.standby=setTimeout(()=>{
        if(pg.dataset.life==="warm" && pg!==this._incoming){
          pg.dataset.life="standby";
          for(const entry of this._records.values())if(entry.page===pg.dataset.p)entry.last=null;
        }
      },30000);
      pg.expiry=setTimeout(()=>this._release(pg),150000);
    }
    _release(pg) {
      clearTimeout(pg.standby);
      pg.expiry=null;
      if(!this.isConnected || pg.dataset.p===this._pages[this._index])return;
      const cards=[...this._records].filter(([,entry])=>entry.page===pg.dataset.p);
      if(this._moving || cards.some(([el])=>el._pendingToggles?.length)){
        pg.expiry=setTimeout(()=>this._release(pg),5000);
        return;
      }
      clearTimeout(pg.deadline);
      for(const [el] of cards)this._records.delete(el);
      this._cards=this._cards.filter(el=>this._records.has(el));

      pg.replaceChildren();
      pg.removeAttribute("data-loading");
      this._layout(pg);
    }
    _stagePage(pg,stage) {
      if(!pg || pg.dataset.life==="cold" || this._static)return;
      const overview=pg.querySelector("jelly-overview-card");
      if(overview){overview.stage?.(stage,this._static);return;}
      const cards=pg.querySelectorAll(".stack .slot");
      stageCards(cards,stage);
      if(!stage){
        this._wave=floorWave(cards,false);
        // Launch every placeholder on the same timeline as prepared widgets.
        // reveal consumes each slot once, so later data cannot replay the wave.
        if(this._panelMotion)for(const slot of cards)this._wave.reveal(slot);
      }
    }
    // Prime the largest grid on idle panels without duplicating a live widget.
    _planPrime() {
      if(!this._lazy || !this._panelMotion || this._moving || document.hidden ||
         !this.isConnected || this._primeTimer || this._primeIdle || this._priming)return;
      const pg=[...this.shadowRoot.querySelectorAll(".page")].filter(p=>p.querySelector(".stack"))
        .sort((a,b)=>b.querySelectorAll(".slot").length-a.querySelectorAll(".slot").length)[0];
      if(pg?.dataset.p===this._pages[this._index])return;
      if(!pg?.queue?.length || !pg.querySelector(".stack"))return;
      const active=this.shadowRoot.querySelector('.page[data-life="active"]');
      if(!active || active.queue.length || active.matches("[data-loading]") ||
         active.querySelector("[data-loading]"))return;
      const prime=async()=>{
        this._primeIdle=null;
        if(this._moving || document.hidden || !this.isConnected || !this._hass ||
           pg.dataset.life==="active" || !pg.queue.length)return;
        if(pg.dataset.life==="cold"){
          pg.dataset.life="warm";
          this._stagePage(pg,true);
          this._park(pg);
        }
        this._priming=true;
        try {await this._mount(...pg.queue.shift());}
        finally {this._priming=false;this._planPrime();}
      };
      this._primeTimer=setTimeout(()=>{
        this._primeTimer=null;
        if(window.requestIdleCallback)this._primeIdle=requestIdleCallback(prime,{timeout:65});
        else prime();
      },pg.dataset.life==="cold"?350:35);
    }
    _stopPrime() {
      clearTimeout(this._primeTimer);
      if(this._primeIdle)cancelIdleCallback(this._primeIdle);
      this._primeTimer=this._primeIdle=null;
    }
    _resume() {
      if(!this._lazy || !this.isConnected)return;
      cancelAnimationFrame(this._batch);
      for(const pg of this.shadowRoot.querySelectorAll(".page")){
        if(pg.dataset.p!==this._pages[this._index]){
          if(pg.dataset.life!=="cold"){
            if(pg.dataset.life==="active" || pg===this._incoming)this._stagePage(pg,true);
            if(pg.dataset.life!=="standby")pg.dataset.life="warm";
            this._park(pg);
          }
          continue;
        }
        clearTimeout(pg.standby);
        clearTimeout(pg.expiry);
        pg.expiry=null;
        const entering = pg.dataset.life !== "active";
        const cold = pg.dataset.life === "cold";
        pg.dataset.life="active";
        if (entering) this._arrival=(this._arrival||0)+1;
        if (entering && cold && !this._reduce && pg.querySelector(".stack")) {
          const wave = this._wave = floorWave(pg.querySelectorAll(".stack .slot"),cold);
          // Keep the existing frame budget. Slow cards retain their placeholders.
          pg.queue.sort(([a],[b])=>(wave.ranks.get(a)??Infinity)-(wave.ranks.get(b)??Infinity));
        }
        if(this._panelMotion && pg.queue.length){
          const priority=([,cfg])=> /knob|group-toggle/.test(cfg.type)?0:
            /solar|printer|vacuum|apple-tv|media/.test(cfg.type)?2:1;
          pg.queue.sort((a,b)=>priority(a)-priority(b));
        }
        const step=()=>{
          if(!this.isConnected || document.hidden || this._moving || pg.dataset.life!=="active")return;
          const start=performance.now();
          // Overlap nearby entrances without mounting the whole page in one frame.
          for(let i=0;i<(this._panelMotion?1:3) && pg.queue.length;i++){
            const [slot,cfg]=pg.queue.shift();
            if(slot===pg){
              pg.dataset.loading="";
              pg.deadline=setTimeout(()=>{
                if(!pg.hasAttribute("data-loading"))return;
                this._ready(pg);
                pg.insertAdjacentHTML("beforeend",'<div class="err" role="status">Page unavailable</div>');
              },12000);
            }
            this._mount(slot,cfg);
            if(performance.now()-start>6)break;
          }
          if(pg.queue.length)this._batch=requestAnimationFrame(step);
        };
        if(pg.queue.length)this._batch=requestAnimationFrame(step);
      }
      this._planPrime();
    }

    _fill(pageEl, layout) {
      const stack = document.createElement("div");
      stack.className = "stack";
      pageEl.appendChild(stack);
      for (const section of layout) {
        const sec = document.createElement("div");
        sec.className = "sec " + (section.kind || "utility");
        if (section.layout === "paired") sec.dataset.layout = "paired";
        sec.style.setProperty("--columns", section.columns || 4);
        stack.appendChild(sec);
        for (const tile of section.cards) {
          const slot = document.createElement("div");
          slot.className = "slot";
          slot.style.setProperty("--c", tile.column || "auto");
          if (tile.row) slot.style.setProperty("--r", tile.row);
          if (tile.card.compact_switch) slot.dataset.compactSwitch = "1";
          if (tile.card.type === "custom:jelly-curtain-card") slot.dataset.curtain = "1";
          if (tile.card.type === "custom:jelly-knob-card") slot.dataset.knob = "1";
          if (tile.card.type === "custom:jelly-group-toggle-card" && tile.card.master_only) slot.dataset.masterOnly = "1";
          slot.dataset.loading="";
          sec.appendChild(slot);
          if(pageEl.queue)pageEl.queue.push([slot,tile.card]);
          else this._mount(slot, tile.card);
        }
      }
    }

    async _mount(slot, cfg) {
      const tag = cfg.type.replace(/^custom:/, "");
      try {
        if(["jelly-pages-card","jelly-layout-card"].includes(tag))throw new Error("Place an individual card here.");
        if (!cfg.type.startsWith("custom:")) {
          const helpers = await window.loadCardHelpers();
          if(slot.dataset.life==="cold" || !this.shadowRoot.contains(slot))return;
          const card = helpers.createCardElement(cfg);
          slot.appendChild(card);
          this._register(card,cfg,slot);
          return;
        }
        if (!customElements.get(tag)) {
          await Promise.race([customElements.whenDefined(tag),
            new Promise((_, rej) => setTimeout(() => rej(new Error(`${tag} not loaded`)), 8000))]);
        }
        if(!this.shadowRoot.contains(slot))return;
        const el = document.createElement(tag);
        // Jelly binds gestures when assets load. Connect first so connectedCallback
        // cannot bind a second set of handlers for the same controls.

        if (tag === "jelly-sip-card" && cfg.panel_intercom) {
          const entries = this.panelContacts.map(({extension,name,icon})=>({extension,name,icon}));
          const floor = slot.closest(".page").dataset.p;
          cfg = {...cfg, entries};
          el.addEventListener("jelly-sip-dial", e => {
            if (e.target === el) this.callPanel(entries[e.detail.index]?.extension, floor);
          });
        }
        if(previewContext(this))el.preview=true;
        slot.appendChild(el);
        await el.setConfig(JSON.parse(JSON.stringify(cfg)));
        if(!this.shadowRoot.contains(el))return;
        if(tag==="jelly-curtain-card" && cfg.unlinked){
          // Keep the shared card's missing-cover layout and disabled presets.
          const render=el.render.bind(el);
          el.render=()=>{
            render();
            if(el.$status)el.$status.textContent="Motor not linked";
          };
          el.inert=true;
        }
        // Keep Jelly's group status and gestures while exposing only the master switch.
        if (tag === "jelly-group-toggle-card" && cfg.master_only) {
          const style = document.createElement("style");
          style.textContent = `
            .card[data-dense] .member-list, .card .header::after { display:none; }
            .card[data-dense] .header { height:100%; box-sizing:border-box; padding-block:0; align-items:center; }
            .card[data-dense] .toggle { top:50%; transform:translateY(-50%); }
          `;
          if (cfg.compact_switch) {
            style.textContent += `
              .card[data-dense] .header { flex-direction:column; justify-content:center; gap:2px; padding:4px; }
              .card[data-dense] .header-icon { width:30px; height:30px; background:none; }
              .card[data-dense] .header-icon .entity-icon { --mdc-icon-size:25px; opacity:1; }
              .card[data-dense] .info { flex:none; text-align:center; }
              .card[data-dense] .title { font-size:12px; line-height:16px; }
              .card[data-dense] .status,.card[data-dense] .toggle { display:none; }
              .card[data-state="on"] .header { background:#443851; }
              .card[data-state="unavailable"] .title { display:none; }
              .card[data-state="unavailable"] .status { display:block; font-size:11px; }
            `;
            const header = el.shadowRoot.querySelector(".header");
            if (header) {
              header.classList.add("master-toggle");
              header.tabIndex = 0;
              header.setAttribute("role","button");
              header.setAttribute("aria-label", cfg.name);
              header.addEventListener("keydown", e => {
                if (!e.repeat && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  el._handleMasterToggle();
                }
              });
            }
          }
          el.shadowRoot.appendChild(style);
        }
        const splitStyle = slot.closest(".page").dataset.preset === "split" && splitStyles[tag];
        if (widgetStyles[tag] || splitStyle) {
          const style = document.createElement("style");
          style.textContent = (widgetStyles[tag] || "") + (splitStyle || "");
          el.shadowRoot.appendChild(style);
        }
        if (cfg.demo_data === true) {
          if(tag!=="jelly-vacuum-card")throw new Error("Unsupported preview");
          await attachVacuumDemo(el,cfg);
          el.dataset.demo="";
          el.toggleAttribute("data-panel-motion",!!this._panelMotion);
          dressCard(el);
          this._quiet();
          this._ready(slot);
          return;
        }
        this._register(el,cfg,slot);
      } catch (e) {
        const d = document.createElement("div");
        d.className = "err";
        d.textContent = `${cfg.name || cfg.widget || tag}: ${e.message || e}`;
        this._ready(slot);
        slot.replaceChildren(d);
      }
    }

    // Navigation. Keep one transform for the strip and one for the indicator.
    _width() { return this._pageWidth || this.clientWidth || 1; }
    // Keep one live instance per floor. Move only the off-screen neighbour
    // across the seam, without detaching any controls.
    _placeRing() {
      const count=this._pages.length;
      if(count<3)return;
      this._nodes.track.querySelectorAll(".page").forEach((page,i)=>{
        let delta=i-this._index;
        if(delta>count/2)delta-=count;
        if(delta< -count/2)delta+=count;
        const shift=this._cursor+delta-i;
        page.style.transform=shift ? "translate3d("+shift*100+"%,0,0)" : "";
      });
    }
    _applyOffset(animate, dx=0) {
      const {track,dots}=this._nodes || {};
      if (!track) return;
      track.classList.toggle("drag",!animate);
      dots.classList.toggle("tracking",!animate);
      track.style.transform='translate3d('+(-this._cursor*this._width()+dx)+'px,0,0)';
      const pos=Math.min(this._pages.length-1,Math.max(0,this._index-dx/this._width()));
      dots.style.setProperty("--pos",40*pos+"px");
    }
    _begin() {
      this._stopPrime();
      clearTimeout(this._settleTimer);
      if (!this._moving) {
        this._wave?.cancel();
        this._wave=null;
        this._moving=true;
        this._nodes.root.classList.add("moving");
        if(!this._panelMotion)this._quiet();
        else this.shadowRoot.querySelector("jelly-overview-card")?.setVisible?.(false,this._static,true);
      }
    }
    _go(i,writeUrl) {
      const prev=this._index;
      this._begin();
      const count=this._pages.length;
      this._index=count>=3 ? ((i%count)+count)%count : Math.max(0,Math.min(count-1,i));
      let step=this._index-prev;
      if(step>count/2)step-=count;
      if(step< -count/2)step+=count;
      this._cursor+=step;
      this._placeRing();
      const next=this._nodes.track.querySelectorAll(".page")[this._index];
      if(this._incoming && this._incoming!==next){
        this._wave?.cancel();
        this._wave=null;
        this._stagePage(this._incoming,true);
        this._pendingEntrance=false;
        this._incoming=null;
      }
      if(this._panelMotion && next?.dataset.life==="cold" && next.querySelector(".stack"))
        next.dataset.life="warm";
      if(next?.dataset.life==="standby")next.dataset.life="warm";
      if(next?.dataset.life==="warm" && next!==this._incoming){
        this._incoming=next;
        // The slide owns the compositor until transitionend. Start the grid
        // wave in _settle, before mounting or updating any incoming widgets.
        this._pendingEntrance=!!(this._panelMotion && next.querySelector(".stack"));
        if(!this._pendingEntrance)this._stagePage(next,false);
      }
      this._applyOffset(true);
      this._syncUi();
      if (prev!==this._index && writeUrl) this._writeUrl(this._index);
      this._settleTimer=setTimeout(()=>this._settle(),this._reduce?95:this._panelMotion?245:210);
    }
    _syncUi() {
      const r=this.shadowRoot;
      // On managed touch panels, inert invalidates the entire card tree on
      // each swipe. The viewport clips other pages and shields taps in flight.
      r.querySelectorAll(".page").forEach((p,i)=>{
        if(!this._panelMotion)p.inert=i!==this._index;
        p.setAttribute("aria-hidden",String(i!==this._index));
      });
      r.querySelectorAll(".tab,.dot").forEach(t=>t.setAttribute("aria-selected",String(+t.dataset.i===this._index)));
      r.querySelector(".ttl").textContent=label(this._config,this._pages[this._index]);
      const active=r.querySelector('.tab[aria-selected="true"]');
      const ink=r.querySelector(".ink");
      ink.style.width=active.offsetWidth+"px";
      ink.style.transform="translateX("+active.offsetLeft+"px)";
    }
    _gesture(phase,dx,dt,source="panel") {
      const n=this._nodes;
      if (!n || !Number.isFinite(dx) || !Number.isFinite(dt)) return;
      if (phase==="start") {
        if(this._source)return;
        this._source=source;
        // Pick up an interrupted slide at its displayed position, not its target.
        this._origin=this._moving ? new DOMMatrixReadOnly(getComputedStyle(n.track).transform).m41+this._cursor*this._width() : 0;
        this._begin();
        this._watch=setTimeout(()=>this._gesture("cancel",0,0,source),2500);
        this._sample=performance.now();
        this._late=0;
        this._count=0;
        return;
      }
      if (source!==this._source) return;
      clearTimeout(this._watch);
      if (phase==="move") {
        this._watch=setTimeout(()=>this._gesture("cancel",0,0,source),2500);
        const edge=this._pages.length<3 && ((this._index===0 && dx>0)||(this._index===this._pages.length-1 && dx<0));
        // Gesture events measure screenX, but the track uses layout pixels.
        const delta=dx/(this._fitScale||1);
        this._dx=this._origin+(edge ? Math.min(48,Math.abs(delta)*.18)*Math.sign(delta) : delta);
        if(this._count===0 && !this._paint)this._applyOffset(false,this._dx);
        if(!this._paint) this._paint=requestAnimationFrame(()=>{
          const now=performance.now();
          if(now-this._sample>32)this._late++;
          this._sample=now; this._count++;
          this._paint=0;
          this._applyOffset(false,this._dx);
        });
        return;
      }
      cancelAnimationFrame(this._paint);
      this._paint=0;
      this._source=null;
      const distance=Math.abs(dx);
      const commit=phase==="end" && (distance>=Math.min(72,this._width()*.13) ||
        (distance>=30 && distance/Math.max(dt,1)>.38));
      if(this._count>=5 && this._late>this._count*.35) {
        this._reduce=true;
        n.root.classList.add("reduce");
      }
      this._go(this._index-(commit?Math.sign(dx):0),true);
    }
    _wireSwipe(root) {
      this._nodes={root,track:root.querySelector(".track"),dots:root.querySelector(".dots")};
      this._cursor=this._index;
      this._placeRing();
      root.style.touchAction="pan-y";
      root.addEventListener("focusin",e=>{
        const hidden=e.composedPath().find(el=>el.matches?.('.page[aria-hidden="true"]'));
        if(hidden)root.querySelector('.dot[aria-selected="true"]')?.focus({preventScroll:true});
      });
      this.dataset.motion="2";
      this._panelMotion=this._config.panel_motion===true && (!this._config.panel_identity_key ||
        this._contacts.some(r=>r.extension===this.localExtension));
      root.classList.toggle("panel-motion",this._panelMotion);
      this._static=!this._panelMotion && reduced.matches;
      this._reduce=this._static;
      root.classList.toggle("reduce",this._reduce);
      bindFloorGesture(root,(...args)=>this._gesture(...args),()=>this._pages.length>1 && !this._source,()=>this._panelMotion);
      // Keep accepting new swipes without adding a full-screen compositing layer.
      const guard=e=>{
        if(!this._moving || !e.composedPath().includes(this._nodes.track))return;
        if(e.cancelable)e.preventDefault();
        e.stopImmediatePropagation();
      };
      for(const type of ["pointerdown","pointerup","click","dblclick"])root.addEventListener(type,guard,true);
      root.querySelectorAll(".dot").forEach(dot=>dot.onclick=()=>this._go(+dot.dataset.i,true));
      this._nodes.track.addEventListener("transitionend",e=>{
        if (e.target===this._nodes.track && e.propertyName==="transform" && !this._source && this._moving)this._settle();
      });
    }
    // ── Clock ─────────────────────────────────────────────────
    _tick() {
      const r = this.shadowRoot;
      if (!r || !this._built) return;
      if(!this._moving && !document.hidden)for(const [el,entry] of this._records){
        if(["custom:jelly-solar-card","custom:jelly-home-card"].includes(entry.cfg.type))this._deliver(el);
      }
      const tz = this._hass?.config?.time_zone;
      const now = new Date();
      let o = {};
      if (tz) o.timeZone = tz;
      try {
        const time = new Intl.DateTimeFormat("en-GB", { ...o, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
        const date = new Intl.DateTimeFormat("en-GB", { ...o, weekday: "short", day: "numeric", month: "short" }).format(now).replace(",", "");
        const te = r.querySelector(".time"), de = r.querySelector(".date");
        if (te.textContent !== time) te.textContent = time;
        if (de.textContent !== date) de.textContent = date;
      } catch (_) { /* ignore */ }
    }
  }

  class JellyLayout extends JellyPages {
    static getConfigElement(){return document.createElement("jelly-layout-editor")}
    static getStubConfig(){return newLayout()}
    setConfig(config){
      super.setConfig({floors:{layout:config},visible_floors:["layout"]});
    }
  }

  for(const [tag,element] of [
    ["ll-strategy-dashboard-jelly-pages", PagesStrategy],
    ["jelly-pages-card", JellyPages],
    ["jelly-layout-card", JellyLayout]
  ])if(!customElements.get(tag))customElements.define(tag,element);
  registerCard("jelly-pages-card","Jelly Pages","Swipe between pages with a persistent clock and page indicators.");
  registerCard("jelly-layout-card","Jelly Layout","Place and resize widgets in a responsive grid.");
