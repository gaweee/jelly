// A fixed, visual overview composed from Jelly widgets. All household data
// comes from selectors in the dashboard. Controls are translated through
// explicit, typed targets and checked again at the moment of use.
import { registerCard } from "./register.js";
import JellyCardBase from "./jelly-base.js";
import {dressCard, syncActivity, artworkTransition, stageCards, floorWave} from "./h3-pages.js";
const template = `<style>
:host{--jelly-surface:#272739;--jelly-surface-2:#343447;--jelly-text:#d9dcf0;--jelly-text-2:#afb3ca;--jelly-on:#cba6f7;--jelly-accent:#cba6f7;--jelly-off:#52536a;--jelly-radius:19px;display:block;height:calc(var(--wall-height,100dvh) - 82px);min-height:240px;overflow:auto;position:relative}
*{box-sizing:border-box}:host{margin:0;background:#191925;color:#d9dcf0;font:15px Inter,-apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif}button{font:inherit;color:inherit;cursor:pointer;border:0;background:#36364a;border-radius:10px}button:focus-visible{outline:2px solid #cba6f7}button:active{transform:scale(.97)}header{height:54px;background:#202030;border-bottom:1px solid #39394d;display:flex;align-items:center;gap:24px;padding:0 22px}header b:first-child{height:100%;border-bottom:3px solid #cba6f7;display:grid;place-items:center;padding:0 7px}header span,time,small{color:#afb3ca}header strong{border-left:1px solid #444459;padding-left:20px}header small{margin-left:auto;font-size:11px;letter-spacing:.13em}time{font-variant-numeric:tabular-nums}main{padding:14px;display:grid;grid-template-columns:minmax(260px,1.16fr) minmax(225px,1fr) minmax(225px,1fr) minmax(210px,.9fr);grid-template-rows:minmax(290px,1.25fr) minmax(230px,1fr) 106px;gap:12px;height:calc(100% - 54px);min-height:705px}.card{border-radius:19px;background:#272739;padding:16px;min-width:0;overflow:hidden;display:flex;flex-direction:column;position:relative}.head,.line,.ctrl,.summary,.forecast,.sceneRow,.devices{display:flex;align-items:center;gap:8px}.head{font-weight:650;font-size:16px;letter-spacing:-.02em}.icon{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;vertical-align:middle;flex:none}.mute,.sub{color:#afb3ca}.sub{font-size:12px}.lilac{color:#cba6f7}.mint{color:#94e2d5}.gold{color:#f9e2af}.hero{background:radial-gradient(ellipse at 60% 58%,#414055,#2b2b40 69%)}.hero h1{font-size:25px;letter-spacing:-1px;margin:0}.hero .weather{display:flex;align-items:center;gap:6px;margin-top:4px;color:#c5c8dd}.hero img{width:100%;height:calc(100% - 99px);object-fit:contain;position:absolute;top:55px;left:0}.forecast{margin-top:auto;border-top:1px solid #505064;padding-top:9px;justify-content:space-between}.forecast span{font-size:12px;display:flex;align-items:center;gap:4px}.forecast .icon{width:15px}.right{margin-left:auto}.ac .head{justify-content:space-between}.ac .sub{margin-top:2px}.toggle{width:40px;height:24px;padding:3px;border-radius:20px;background:#4a4b61;display:inline-flex;align-items:center;flex:none}.toggle:before{content:'';width:18px;height:18px;border-radius:20px;background:#cdd0e7}.toggle.on{background:#cba6f7}.toggle.on:before{margin-left:auto;background:#262638}.dial{position:relative;flex:1;min-height:132px;display:grid;place-items:center}.dial svg.scale{position:absolute;width:100%;height:100%;max-width:224px}.read{z-index:1;text-align:center;padding-top:14px}.degree{font-size:43px;font-weight:350;letter-spacing:-2px}.degree em{font-style:normal;font-size:15px;letter-spacing:0;color:#adb0c6}.read small{display:block;font-size:12px}.ctrl{justify-content:center;margin-top:-17px;z-index:1}.ctrl button{width:43px;height:36px;font-size:20px}.acFoot{margin-top:10px;display:flex;gap:6px}.acFoot button,.acFoot span{flex:1;display:flex;justify-content:center;align-items:center;gap:5px;font-size:12px;padding:9px 3px;border-radius:10px}.sel{background:#443851;color:#d6b4fc}.pill{background:#303044;color:#b5b8cf}.gates{gap:8px}.gates button{display:flex;align-items:center;gap:9px;text-align:left;min-height:42px;padding:8px 11px}.gates button .icon:last-child{margin-left:auto;width:15px}.rail{grid-column:4;grid-row:1/3;display:flex;flex-direction:column;gap:12px;min-height:0}.rail .card{padding:14px}.rail .recent{flex:1}.rail .inter{gap:8px}.inter button{display:flex;align-items:center;justify-content:space-between;padding:9px 10px;font-size:13px}.activity{list-style:none;margin:8px 0 0;padding:0}.activity li{padding:8px 0;border-top:1px solid #3a3a4c;font-size:13px;line-height:1.2}.activity small{display:block;margin-top:3px;font-size:11px}.energy .head .icon{color:#f9e2af}.power{display:flex;gap:24px;margin:13px 0 0}.power b{font-size:26px;font-weight:500}.power em{font-style:normal;font-size:13px}.power label{display:block;font-size:12px;margin-top:1px}.graph{flex:1;width:100%;min-height:40px;margin-top:8px}.axis{display:flex;justify-content:space-between;color:#afb3ca;font-size:10px}.energy footer{margin-top:9px;font-size:12px;color:#c4c7dc}.lighting{grid-column:2/4}.lightBody{margin-top:12px;display:grid;grid-template-columns:.95fr 1.4fr;gap:14px;flex:1;min-height:0}.zones{display:flex;flex-direction:column;gap:2px}.zones button{flex:1;text-align:left;background:transparent;border-radius:8px;padding:4px 9px;font-size:14px}.zones .active{background:#40364f;color:#dbbbff}.zoneDetail{border-left:1px solid #414157;padding-left:14px}.zoneDetail h3{margin:0 0 9px;font-size:16px}.lamp{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid #343449;font-size:13px}.lamp .toggle{margin-left:auto}.lamp .icon{width:16px}.scenes{grid-column:1/4;justify-content:center}.sceneRow{margin-top:9px;gap:8px}.sceneRow button{display:flex;align-items:center;justify-content:center;gap:8px;flex:1;height:40px;font-size:14px}.sceneRow .active{background:#cba6f7;color:#241d30}.sonos{justify-content:center}.sonos .line{margin-top:8px}.sonos button{height:38px;width:42px;margin-left:auto}.sonos strong{font-size:14px}.sonos .sub{display:block}.toast{position:fixed;bottom:12px;left:50%;transform:translateX(-50%);border-radius:10px;background:#ddd4ef;color:#252237;padding:10px 20px;box-shadow:0 4px 14px #1118;z-index:5}.toast:empty{display:none}
@media(max-width:940px){main{grid-template-columns:repeat(2,minmax(0,1fr));height:auto;grid-template-rows:none}.card{min-height:150px}.hero,.ac{height:285px}.rail,.lighting,.scenes{grid-column:auto;grid-row:auto}.rail{grid-column:2;grid-row:2/4}.rail .card,.sonos,.scenes{min-height:95px}.scenes,.lighting{grid-column:1/-1}.lightBody{min-height:180px}.sceneRow{flex-wrap:wrap}header{gap:13px}}

:host{--card-background-color:#272739;--secondary-background-color:#343447;--primary-text-color:#d9dcf0;--secondary-text-color:#afb3ca;--accent-color:#cba6f7;--disabled-text-color:#52536a;--ha-card-border-radius:19px}
main{grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:minmax(240px,1.22fr) minmax(220px,1fr) minmax(136px,.56fr);min-height:680px}.bare{display:grid;place-items:center;min-width:0;min-height:0}.bare img{width:100%;height:100%;object-fit:contain}.pieces{display:grid;grid-template-rows:1.1fr 1fr;gap:10px;min-height:0}.pieces .card,.recent,.sonos{padding:14px 16px}.gates .line{gap:6px}.gates button{justify-content:center;flex:1;min-height:35px;font-size:12px;white-space:nowrap}.gates .line .icon{margin:0;width:15px}.porchlight{display:flex;align-items:center;justify-content:space-between;font-size:13px}.ev .line{justify-content:space-between}.ev b{font-size:23px;font-weight:500}.ev .bar{height:5px;border-radius:5px;background:#424357;margin:8px 0}.ev .bar:before{content:'';display:block;width:68%;height:100%;background:#94e2d5;border-radius:5px}.recent .activity li{padding:12px 0}.scenes{grid-column:2/4;grid-row:3}.sonos{grid-column:4;grid-row:3}.sceneRow{gap:5px}.sceneRow button{height:60px;flex-direction:column;gap:4px}.sonos .line{margin-top:14px}.snap{min-height:0;min-width:0;overflow:hidden;border-radius:19px;background:#272739}.snap>*{width:100%;height:100%}.sip{grid-column:1;grid-row:3}.solar{display:flex;flex-direction:column}.solar jelly-sensor-graph{min-height:0;flex:1}.solar .energyfoot{font-size:12px;color:#b7bacf;padding:0 15px 13px}.goldline{color:#cba6f7}.blueline{color:#89b4fa}.trackinfo{font-size:12px;color:#acb0c7}.porchlight .toggle{height:22px;width:36px}
@media(max-width:940px){main{height:auto;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:none}.snap,.pieces,.bare{height:250px}.scenes,.sonos,.sip{grid-column:auto;grid-row:auto}.sip,.sonos,.scenes{height:160px}.scenes{grid-column:1/-1}.pieces .card{min-height:0}.sceneRow{flex-wrap:nowrap}}
 .solar>.energyfoot{height:auto;box-sizing:border-box}.solar>jelly-sensor-graph{height:auto;min-height:0;display:block}.gates .porchlight button{margin-left:auto;flex:none;min-height:0;padding:2px;justify-content:flex-start}.gates .porchlight{margin-top:auto}.porchlight button.on:before{margin-left:auto}
.clusters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;grid-column:2/4;min-width:0;min-height:0}.sceneBand{grid-row:3;grid-column:2/4;display:grid;grid-template-columns:minmax(0,1fr) 80px;gap:8px}.sceneBand .scenes{grid-column:auto;grid-row:auto;min-width:0}.ev .line{position:relative;z-index:1}.ev .charge{display:grid;gap:3px;margin:auto 0}.ev .charge b{font-size:25px}.ev .carArt{position:absolute;right:9px;top:28%;width:54%;height:56%;object-fit:contain}.ev .bar{flex:none;margin:0}.sonos .album{width:60px;height:60px;border-radius:7px;object-fit:cover}.sonos .artist{display:block;color:#afb3ca;font-size:12px;margin:3px 0}.sonos .line{gap:8px}.sonos button{flex:none}
@media(max-width:940px){.clusters,.sceneBand{grid-column:1/-1;grid-row:auto}.sceneBand .yard{height:160px}}

.pieces{grid-template-rows:minmax(114px,max-content) minmax(0,1fr);gap:9px}.pieces .gates{padding:10px 13px;gap:6px;justify-content:space-between}.gates .head{justify-content:space-between}.gates .porchlight{display:flex;gap:6px;align-items:center;margin:0}.porchlight .icon{width:14px;height:14px}.gates .porchlight button{height:22px;min-height:22px;width:37px}.gateButtons{display:flex;gap:6px}.gates .gateButtons button{display:grid;place-items:center;min-height:0;height:60px;align-content:center;gap:4px;padding:0;flex:1;font-size:13px;font-weight:500}.gateButtons .icon{width:22px!important;height:22px;margin:0!important}.pieces .ev{display:grid;grid-template-rows:auto minmax(0,1fr) auto;padding:11px 14px;gap:4px}.evHead,.evFoot{display:flex;align-items:center;gap:8px}.evHead strong{font-size:16px}.chargeState{margin-left:auto;font-size:12px;color:#94e2d5}.chargeState:before{content:'●';font-size:8px;margin-right:5px}.chargeState.idle{color:#afb3ca}.vehicle{width:100%;height:100%;min-height:0;object-fit:contain}.evFoot b{font-size:16px}.evFoot .shortbar{width:36px;height:3px;border-radius:4px;background:linear-gradient(to right,#94e2d5 68%,#444559 68%)}.rate{margin-left:auto;font-size:11px}.recent .activity{overflow-y:auto;min-height:0}.recent .activity li{padding:12px 0}
@media(min-width:941px){main{grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:minmax(188px,.78fr) minmax(60px,.30fr) minmax(260px,1.12fr) minmax(125px,.52fr)}.bare,.ac{grid-row:1/3}.bare{grid-column:1}.ac[data-zone="Living + dining"]{grid-column:2}.ac[data-zone="Kitchen"]{grid-column:3}.solar{grid-row:1/3;grid-column:4}.pieces{grid-row:3;grid-column:1}.clusters{grid-row:3;grid-column:2/4}.shades{grid-row:3;grid-column:4}.sip,.sceneBand,.sonos{grid-row:4}.solar>.energyfoot{font-size:10px;padding-bottom:8px}}
@media(max-width:940px){.pieces{height:300px}.pieces .gates{min-height:0}.recent .activity{max-height:220px}}
:host>header{display:none}:host{background:#191925;touch-action:pan-y}main{padding:0;height:100%;min-height:0}.bare{position:relative}.bare:before{content:"LIVE · AC, FAN + LIGHTS";position:absolute;top:4px;left:4px;background:#94e2d5;color:#1e1e2e;border-radius:6px;padding:3px 8px;font:700 11px system-ui;letter-spacing:.06em}@media(max-width:940px){main{height:auto}}@media(min-width:941px) and (max-height:662px){main{min-height:662px}}
@media(min-width:941px){
  main {--row-transfer:30px; --arc-compensation:27px}
  main > :is(.bare,.ac,.solar){margin-bottom:var(--row-transfer)}
  main > :is(.pieces,.clusters,.shades){margin-top:calc(-1 * var(--row-transfer))}
}
.sonos {justify-content:flex-start;padding:8px 12px}
.sonos .head {min-height:36px}
.sonos .head button {width:38px;height:36px}
.sonos .line {margin-top:4px;flex:1;min-height:0}
.sonos .album {border-radius:14px;flex:none}
.gateButtons button:disabled{opacity:.45}.sonos .head span,.sonos .track>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sonos .track{min-width:0}.sonos .track strong{display:block}
.sonos .head{min-height:28px}.sonos .head button{height:28px;width:34px}
.sonos .cover{width:42px;height:42px;flex:none;position:relative;display:grid;place-items:center;background:#36364a;border-radius:9px}
.sonos .cover .album{position:absolute;inset:0;width:100%;height:100%;border-radius:inherit}
.sonos .cover{width:54px;height:54px;overflow:hidden;border-radius:12px}
.sonos .track{flex:1}
.sonos .era100,.sonos[data-rest] .note{display:none}
.sonos[data-rest]{background:linear-gradient(112deg,#26283b,#1e1e2e 78%)}
.sonos[data-rest] .cover{width:34%;height:100%;max-height:112px;overflow:visible;
  background:radial-gradient(ellipse,#49495e70,transparent 72%)}
.sonos[data-rest] .era100{display:block;position:absolute;inset:0;width:100%;height:100%;
  object-fit:contain;filter:drop-shadow(0 3px 4px #0005)}
.sonos[data-rest] .track strong{font-size:17px;line-height:21px;font-weight:600}
.sonos[data-rest] .sub{display:block;font-size:13px;line-height:17px;margin-top:4px;color:#a6adc8}
.sonos .track .caption{display:block;width:max-content;white-space:nowrap}
.sonos .track .caption:empty{display:none}
.sonos .track [data-scroll]{text-overflow:clip}
.sonos .transport{flex:none;margin-left:auto}
.sonos .transport button{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;position:relative;margin:0;padding:0}
.sonos .pause,.sonos[data-playing] .play{display:none}
.sonos[data-playing] .pause{display:block}
.sonos[data-playing] .cover{color:#dcc3ff;background:#47385e}
.sonos[data-playing] .head .icon,.sonos[data-playing] .sub{color:#cba6f7}
/* Keep a 46px touch target while scaling only the pause visuals. */
.sonos[data-playing] .transport button{background:transparent;color:#231633}
.sonos[data-playing] .transport button::after{content:"";position:absolute;inset:10%;border-radius:50%;background:#cba6f7;pointer-events:none}
.sonos[data-playing] .transport button svg{position:relative;z-index:1;transform:scale(.8)}
.sonos[data-playing] .transport button::before{content:"";position:absolute;inset:calc(10% - 1px);pointer-events:none;border:2px solid #d6b2ff;border-radius:50%;opacity:0}
.sonos [hidden]{display:none}.sonos button:disabled{opacity:.4;cursor:default}
main[hidden]{display:none!important}#waiting{padding:20px}.gate-note{font-size:11px}.gate-note:empty{display:none}.solar jelly-solar-card{display:block;width:100%;height:100%}
.mobileFan,.roomNav {display:none}
@media (max-width:599px) {
  :host {touch-action:auto}
  main {height:auto;gap:12px}
  main > :not(.ac) {grid-column:1/-1;min-width:0}
  main > .ac {height:clamp(226px,64vw,270px)}
  .bare {height:auto;aspect-ratio:700/560;grid-template-rows:minmax(0,1fr);grid-template-columns:minmax(0,1fr)}
  .bare img {min-height:0;min-width:0}
  .solar {height:230px}
  .pieces {height:auto;grid-template-rows:auto clamp(204px,60vw,270px);gap:12px}
  .pieces .gates {gap:5px;padding:12px}
  main > .sip {display:none}
  .mobileFan {display:flex;gap:14px;min-height:0}
  .mobileFan .head {justify-content:space-between}
  .mobileFan output {color:#94e2d5;font-size:13px}
  .fanSpeeds,.roomNav {display:flex;gap:6px}
  .fanSpeeds button,.roomNav button {flex:1;min-height:44px;font-size:14px}
  .fanSpeeds button[aria-pressed=true],.roomNav button[aria-current=true] {background:#cba6f7;color:#241d30}
  .fanSpeeds button:disabled {opacity:.5}
  .clusters {display:flex;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:none}
  .clusters::-webkit-scrollbar {display:none}
  .clusters .snap {flex:0 0 100%;scroll-snap-align:start;height:240px}
  .sceneBand {grid-template-columns:1fr}
  .sceneBand .yard {height:116px}
  .sceneRow {gap:5px}
  .sceneRow button {min-width:0;padding:2px;font-size:12px;flex-direction:column;height:72px}
  .sonos {min-height:145px}
}

.shades{display:grid;grid-template-rows:repeat(2,minmax(0,1fr));gap:9px;min-width:0;min-height:0}
.shades jelly-curtain-card{display:block}
@media(max-width:940px){
  .shades{grid-column:1/-1;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:120px}
  .shades .snap{height:120px}
}
@media(max-width:599px){
  .shades{grid-template-columns:1fr;grid-template-rows:repeat(2,120px);gap:12px}
}
.bare:before{display:none}
.bare{grid-template: minmax(0,1fr) / minmax(0,1fr)}
.sceneRow button:disabled{opacity:.45}
.sceneRow button[aria-busy=true]{box-shadow:inset 0 0 0 2px #cba6f7;background:#544568}
.sceneStatus{margin-left:auto;font-size:12px;color:#cba6f7;font-weight:500}
  /* Travel from the rim to the edge of the gutter, then reset invisibly. */
  @keyframes mediaPulse {
    0% {opacity:0;transform:scale(.98)}
    12% {opacity:.72;transform:scale(1.06)}
    46% {opacity:.38;transform:scale(1.29)}
    78%,100% {opacity:0;transform:scale(1.44)}
  }
  :host(:not([data-quiet])) .sonos[data-playing] .transport button::before{animation:mediaPulse 3s linear infinite}
  :host(:not([data-quiet])) .sonos .transport button,:host(:not([data-quiet])) .sonos .cover{transition:background-color 180ms ease,color 180ms ease}
</style><div id="waiting" role="status">Waiting for Home Assistant…</div><main hidden>
<div class="bare"><img data-image="home" alt="Home"></div><div class="snap ac" data-zone="Living + dining"><jelly-knob-card id="living-climate"></jelly-knob-card></div><div class="snap ac" data-zone="Kitchen"><jelly-knob-card id="kitchen-climate"></jelly-knob-card></div>

<div class="snap solar"><jelly-solar-card></jelly-solar-card></div>
<div class="pieces"><article class="card gates"><div class="head">Car porch<span class="porchlight"><i data-i="bulb"></i><button class="toggle" title="Porch lighting" aria-label="Toggle porch lighting" aria-pressed="false"></button></span></div><div class="gate-note" role="status"></div><div class="gateButtons"><button title="Side door" aria-label="Side door" data-gate="side_gate" disabled><i data-i="door"></i><span>Side door</span></button><button title="Gate" aria-label="Gate" data-gate="driveway_gate" disabled><i data-i="gate"></i><span>Gate</span></button></div></article>
<article class="card ev"><div class="evHead"><strong>Vehicle</strong><span class="chargeState"></span></div><img class="vehicle" alt="Vehicle" data-image="vehicle"><div class="evFoot"><b>Telemetry unavailable</b><small class="rate"></small></div></article></div>

<article class="card mobileFan">
  <div class="head">Living room fan <output></output></div>
  <div class="fanSpeeds" role="group" aria-label="Living room fan speed">
    <button disabled data-percent="0">Off</button>
    <button disabled data-percent="50">Half speed</button>
    <button disabled data-percent="100">Full speed</button>
  </div>
</article>
<nav class="roomNav" aria-label="Room lights">
  <button aria-current="true">Living</button><button>Dining</button><button>Kitchen</button>
</nav>
<div class="clusters"><div class="snap"><jelly-group-toggle-card id="living"></jelly-group-toggle-card></div><div class="snap"><jelly-group-toggle-card id="dining"></jelly-group-toggle-card></div><div class="snap"><jelly-group-toggle-card id="kitchen"></jelly-group-toggle-card></div></div><div class="shades">
  <div class="snap"><jelly-curtain-card id="front"></jelly-curtain-card></div>
  <div class="snap"><jelly-curtain-card id="blind"></jelly-curtain-card></div>
</div>
<div class="snap sip"><jelly-sip-card></jelly-sip-card></div><div class="sceneBand"><article class="card scenes"><div class="head">Scenes<span class="sceneStatus" role="status"></span></div><div class="sceneRow"></div></article>
<div class="snap yard"><jelly-toggle-card></jelly-toggle-card></div></div><article class="card sonos" aria-label="Sonos">
  <div class="head"><i data-i="speaker"></i><span>Sonos</span><button type="button" data-media="details" aria-label="Open Sonos player details" title="Player details" disabled>⋯</button></div>
  <div class="line">
    <div class="cover" aria-hidden="true">

      <img class="era100" alt="" data-image="speaker">
      <svg class="note" width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
        <path d="M20 3a1 1 0 0 0-1.2-.98l-12 2.5A1 1 0 0 0 6 5.5v10.2a4 4 0 0 0-1.5-.2C2.57 15.5 1 16.84 1 18.5s1.57 3 3.5 3 3.5-1.34 3.5-3V9l10-2.1v6.3a4 4 0 0 0-1.5-.2c-1.93 0-3.5 1.34-3.5 3s1.57 3 3.5 3 3.5-1.34 3.5-3z"/>
      </svg>
      <img class="album" alt="" referrerpolicy="no-referrer" hidden>
    </div>
    <div class="track"><strong><span class="caption">Waiting for Home Assistant</span></strong><span class="artist"><span class="caption"></span></span><span class="sub"></span></div>
    <div class="transport" hidden>
      <button type="button" data-media="primary" aria-label="Play">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path class="play" d="M7 4.8q0-1.6 1.5-.8l12 7.2q1.3.8 0 1.6l-12 7.2Q7 20.8 7 19.2Z"/>
          <path class="pause" d="M5 5q0-1 1-1h3q1 0 1 1v14q0 1-1 1H6q-1 0-1-1zM14 5q0-1 1-1h3q1 0 1 1v14q0 1-1 1h-3q-1 0-1-1z"/>
        </svg>
      </button>
    </div>
  </div>
</article></main><div class="toast" role="status"></div>
`;
const paths={power:'M12 2v10M6.4 5.5a9 9 0 1 0 11.2 0',brick:'M2 9h16v10H2zM18 9l4-3v10l-4 3M2 9l4-3h16M5 6V3h5v3m3 0V3h5v3',sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2 M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0',rain:'M5 15a4 4 0 1 1 1-8 6 6 0 0 1 11-1 5 5 0 0 1 1 10H6m2 2-1 3m6-3-1 3m6-3-1 3',gate:'M2 5h2v15H2zM20 5h2v15h-2zM4 7h16v11H4zM5 10.5h14M5 14.5h14',door:'M4 21h16M6 21V3h12v18m-3-10v2',chev:'m9 5 7 7-7 7',phone:'M6 3l3 4-2 3q2 5 7 7l3-2 4 3-2 3C10 22 1 13 3 5z',activity:'M2 12h5l3-8 4 16 3-8h5',bulb:'M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8zM9 20h6m-5 2h4',fan:'M12 10c-6-8 4-12 5-5 0 2-2 4-4 6m1 1c9-3 10 7 4 7-3 0-4-3-5-5m-2 0c-2 9-11 5-8 0 2-2 5-2 8-2',snow:'M12 2v20M3 7l18 10M3 17 21 7',speaker:'M5 3h14v18H5zM15 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0M11 7h2',home:'m2 11 10-8 10 8M5 10v11h14V10',cook:'M3 10h18l-2 9H5zm5-3c-2-2 2-3 0-5m5 5c-2-2 2-3 0-5',dine:'M5 2v6m3-6v6M3 7q2 5 6 0m-3 3v12m12-20q-6 5-4 11h4m0-11v20',wine:'M6.5 3h11l1 6a6.5 6.5 0 0 1-13 0zM6 9c4-3 8 3 12 0M12 15.5V21m-4 0h8',away:'M3 3h10v5m0 9v4H3zM9 12h13m-4-4 4 4-4 4'};
const icon=k=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>';
const groups={living:['Track','Cove','Shelf','Corridor downlight'],dining:['Pendant','Downlight','Ambient'],kitchen:['Island pendant','Downlight','Cove']};
const lightingIcons={Track:'track-light',Cove:'led-strip-variant',Shelf:'led-strip-variant','Corridor downlight':'light-recessed',Pendant:'ceiling-light',Downlight:'light-recessed',Ambient:'led-strip-variant','Island pendant':'ceiling-light'};
const presets = [['play','Play','brick'],['prep','Prep','cook'],['host','Host','dine'],['lounge','Lounge','wine'],['all_off','Leave','away']];
const coverFeatures={open_cover:1,close_cover:2,set_cover_position:4,stop_cover:8};
function sonosState(hass, id) {
  if (hass.connected === false) return { state:'disconnected' };
  if (!id) return { state:'unpaired' };
  const entity = hass.states[id];
  if (!entity) return {state:'missing'};
  if (hass.entities?.[id]?.platform !== 'sonos') return {state:'mismatch'};
  const { state, attributes: a } = entity;
  if (['unknown', 'unavailable'].includes(state)) return { state };
  const features = a.supported_features || 0;
  const active = ['playing', 'paused', 'buffering'].includes(state);
  let artwork = '';
  if (active && a.entity_picture) {
    try {
      const url = new URL(a.entity_picture, location.origin);
      if (!url.username && !url.password && url.origin === location.origin &&
          url.pathname === '/api/media_player_proxy/'+id) artwork = url.href;
    } catch { /* Some sources have no usable artwork. */ }
  }
  const actions = [];
  if (state === 'playing' && (features & 1)) actions.push('media_pause');
  if (['paused', 'idle', 'on'].includes(state) && (features & 16384)) actions.push('media_play');
  return {
    state, actions, artwork, details: true,
    title: active ? a.media_title || a.media_channel || a.source || '' : '',
    artist: active ? a.media_artist || '' : '',
    album: active ? a.media_album_name || '' : ''
  };
}

function sceneStatus(h, config) {
  const result = {available:[], running:'', active:''};
  const known = id => ['on','off'].includes(h.states[id]?.state);
  if (h.connected === false || config.scene_guard && !known(config.scene_guard)) return result;
  let latest = -1;
  for (const [key] of presets) {
    const get = field => config[key+'_'+field];
    const target = get('script');
    if (!target || !known(target)) continue;
    const script = h.states[target];
    result.available.push(key);
    if (script.state === 'on') result.running = key;
    const matches = (ids, value) => ids.every(id => h.states[id]?.state === value);
    const on = get('on') || [], off = get('off') || [];
    if (!matches(on,'on') || !matches(off,'off')) continue;
    let checks = on.length + off.length;
    const ok = [0,1,2,3].every(i => (get(i+'_bulbs') || []).every(id => {
      checks++;
      const lamp = h.states[id], a = lamp?.attributes || {};
      const noWhite = a.color_temp_kelvin == null && get('allow_unknown')?.includes(id);
      return lamp?.state === 'on' && Math.abs(a.brightness-get(i+'_pct')*2.55)<=5 &&
        (noWhite || Math.abs(a.color_temp_kelvin-get(i+'_kelvin'))<=100);
    }));
    if (!ok || !checks) continue;
    const when = Date.parse(script.attributes?.last_triggered)||0;
    if (when > latest) { latest = when; result.active = key; }
  }
  return result;
}

const sections=[];
function section(title) {
  const fields=[];
  sections.push({title,fields});
  return (name,label,domain,multiple=false) => fields.push({
    name,label,selector:typeof domain==='object'?domain:domain?{entity:{domain,multiple}}:{text:{}}
  });
}
const home = section('Overview');
home('home_image','Home image path');
home('vehicle_name','Vehicle name');
home('vehicle_image','Vehicle image path');
home('solar','Solar power','sensor');
home('daily','Energy today','sensor');
home('sonos_entity','Sonos','media_player');
home('speaker_name','Speaker title');
home('speaker_model','Speaker model');
home('speaker_image','Speaker image path');
const comfort = section('Climate and shades');
comfort('climate','Main climate','climate');
comfort('partner','Optional second climate','climate');
comfort('kitchen_climate','Kitchen','climate');
comfort('fan','Ceiling fan','fan');
comfort('front','Front curtains','cover');
comfort('blind','Kitchen blind','cover');
const entry = section('Entrance and yard');
entry('porch','Porch light','light');
entry('yard','Yard lights','light');
entry('side_gate','Side door · UniFi Access button','button');
entry('driveway_gate','Gate · UniFi Access button','button');
for (const [room,names] of Object.entries(groups)){
  const group = section(room[0].toUpperCase()+room.slice(1)+' lights');
  group(room,'Master light group','light');
  names.forEach((name,i)=>{
    group(room+'_'+i,name,'light');
    group(room+'_'+i+'_name','Label · '+name);
  });
}
const scenes = section('Lighting scenes');
scenes('scene_title','Title');
scenes('scene_guard','Optional controller script required for availability','script');
for(const [key,label] of presets){
  const scene = section('Scene · '+label);
  scene(key+'_name','Label');
  scene(key+'_script','Activate script','script');
  scene(key+'_on','Must be on','light',true);
  scene(key+'_off','Must be off',{entity:{domain:['light','climate'],multiple:true}});
  for(let i=0;i<4;i++){
    const prefix = key+'_'+i+'_';
    scene(prefix+'bulbs','Lamp group '+(i+1),'light',true);
    scene(prefix+'pct','Brightness (%)',{number:{min:1,max:100,step:1,mode:'box'}});
    scene(prefix+'kelvin','Colour temperature (K)',{number:{min:1000,max:10000,step:1,mode:'box'}});
  }
  scene(key+'_allow_unknown','Allow missing colour temperature','light',true);
}

class OverviewEditor extends HTMLElement {
  constructor(){
    super();
    this.attachShadow({mode:'open'}).innerHTML = '<style>summary{cursor:pointer;padding:14px 0;font-weight:600}details{border-bottom:1px solid var(--divider-color,#8885)}ha-form{display:block;margin:8px 0 16px}</style><p>Choose a fixed set of room controls. Use local image paths starting with /local/ or /media/. Only configure entry buttons intended for one-touch access. Scene matches clear when a monitored device changes.</p>';
    for(const {title,fields} of sections){
      const group=document.createElement('details'), heading=document.createElement('summary');
      heading.textContent=title;
      group.append(heading);
      this.shadowRoot.append(group);
      group.ontoggle=()=>{
        if(!group.open || group.querySelector('ha-form')) return;
        const form=document.createElement('ha-form');
        form.schema=fields.map(({name,selector})=>({name,selector}));
        form.computeLabel=field=>fields.find(f=>f.name===field.name)?.label;
        form.hass=this._hass;
        form.data=this.config;
        form.addEventListener('value-changed',e=>{
          e.stopPropagation();
          const config={...this.config};
          for(const {name} of fields){
            const value=e.detail.value[name];
            if(value==null || value==='') delete config[name]; else config[name]=value;
          }
          this.setConfig(config);
          this.dispatchEvent(new CustomEvent('config-changed',{detail:{config},bubbles:true,composed:true}));
        });
        group.append(form);
      };
    }
    this.shadowRoot.querySelector('details').open=true;
  }
  setConfig(config){this.config=config;for(const form of this.shadowRoot.querySelectorAll('ha-form'))form.data=config;}
  set hass(h){this._hass=h;for(const form of this.shadowRoot.querySelectorAll('ha-form'))form.hass=h;}
}

class Overview extends HTMLElement {
  static getConfigElement(){return document.createElement('jelly-overview-editor');}
  static getStubConfig(){return {type:'custom:jelly-overview-card'};}
  getCardSize(){return 14;}
  constructor(){
    super();
    this.attachShadow({mode:'open'});
    this.active=true;
  }
  setConfig(input){
    const config={};
    for(const {fields} of sections) for(const {name,selector} of fields){
      const value=input[name];
      if(value==null || value==='')continue;
      const e=selector.entity;
      if(e){
        const valid=id=>typeof id==='string' && /^[a-z_]+\.[a-z0-9_]+$/.test(id) && [].concat(e.domain).includes(id.split('.')[0]);
        if(e.multiple?(!Array.isArray(value)||!value.every(valid)):!valid(value)) throw Error('Invalid entity for '+name);
      }else if(selector.text && typeof value!=='string')throw Error('Invalid text for '+name);
      config[name]=value;
    }
    if(config.partner && config.partner===config.climate)throw Error('Select two different climate units');
    this.config=config;
    this.lights={yard:config.yard,porch:config.porch};
    for(const [room,names] of Object.entries(groups)){
      this.lights[room]=config[room];
      names.forEach((_,i)=>this.lights[room+'_'+i]=config[room+'_'+i]);
    }
    this.shades={front:config.front,blind:config.blind};
    this.zones={living_dining:config.partner?[config.climate,config.partner]:[config.climate],kitchen:[config.kitchen_climate]};
    this.sonosEntity = /^media_player\.[a-z0-9_]+$/.test(config.sonos_entity || '') ? config.sonos_entity : null;
    this.gates={};
    for(const key of ['side_gate','driveway_gate']){
      const id=config[key];
      if(typeof id==='string' && /^button\.[a-z0-9_]+$/.test(id)) this.gates[key]=id;
    }

    this.stop();
    if(this.isConnected)return this.start();
  }
  connectedCallback(){if(this.config)this.start();}
  disconnectedCallback(){this.stop();}
  stop(){
    this.controller?.abort();
    this.ready=false;
    this.last=null;
    this.ui=null;
    this.artImage=null;
    this.artUrl=null;
    this.restSince=null;
    clearTimeout(this.mediaTimer);
    this.mediaDeadline=null;
    this.shadowRoot.replaceChildren();
  }
  async start(){
    this.controller=new AbortController();
    const {signal}=this.controller;
    this.shadowRoot.innerHTML=template;
    try{
      const ui=await compose(this,this.shadowRoot,this.config,signal);
      if(signal.aborted)return;
      this.ui=ui;
      this.ready=true;
      this.setVisible(this.active,this.reduce,this.panelMotion);
      if(this.staged)this.stage(true);
    }catch(e){
      if(signal.aborted)return;
      this.shadowRoot.textContent='Overview could not load. Check your widget settings.';
      throw e;
    }
  }
  set hass(h){this.h=h;if(this.active)this.publish();}
  get hass(){return this.h;}
  setVisible(active,reduce=false,panelMotion=false){
    Object.assign(this,{active,reduce,panelMotion});
    this.ui?.visible(active,reduce,panelMotion);
    if(active)this.publish();
  }
  stage(stage,skip=false){
    this.staged=stage;
    this.ui?.stage(stage,skip);
  }
  canControl(){
    if(document.hidden || !this.ready || !this.active || !this.isConnected || !this.h || this.h.connected===false ||
       JellyCardBase.prototype.isEditorPreview.call(this))return false;
    for(let el=this;el;el=el.parentElement||el.getRootNode()?.host){
      if(el.hidden || el.inert || el.preview===true || el.getAttribute('aria-hidden')==='true')return false;
    }
    return true;
  }
  thumbnail(url) {
    if (this.artUrl === url) return this.artData;
    this.artUrl = url;
    this.artData = '';
    this.artImage = null;
    if (!url) return '';
    const img = this.artImage = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (this.artImage !== img || !this.isConnected) return;
      this.artImage = null;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const size = Math.min(img.naturalWidth,img.naturalHeight);
      if (!size) return;
      try {
        canvas.getContext('2d').drawImage(img,(img.naturalWidth-size)/2,
          (img.naturalHeight-size)/2,size,size,0,0,128,128);
        this.artData = canvas.toDataURL('image/jpeg',.87);
      } catch { return; }
      if (this.active !== false) this.publish();
    };
    img.onerror = () => { if (this.artImage === img) this.artImage = null; };
    img.src = url;
    return '';
  }
  // The speaker may remain paused indefinitely. Only expire the presentation.
  displaySonos() {
    const media=sonosState(this.h,this.sonosEntity);
    const resting=['paused','idle'].includes(media.state);
    const now=Date.now();
    const changed=Date.parse(this.h.states[this.sonosEntity]?.last_changed);
    const since=Number.isFinite(changed)?Math.min(changed,now):(this.restSince??now);
    this.restSince=resting?since:null;
    const deadline=resting?since+10*60*1000:null;
    if(deadline!==this.mediaDeadline){
      clearTimeout(this.mediaTimer);
      this.mediaDeadline=deadline;
      if(deadline>now){
        this.mediaTimer=setTimeout(()=>{
          this.mediaDeadline=null;
          if(this.isConnected&&this.active!==false)this.publish();
        },deadline-now);
      }
    }
    if(resting&&deadline<=now){
      return {state:'stopped',actions:media.actions,details:media.details};
    }
    return media;
  }
  publish(force=false) {
    if(!this.ready || !this.h) return;

    const {lights,shades,zones,config}=this;
    const read=id=>{
      const e=this.h.states[id],a=e?.attributes||{};
      return {state:this.h.connected===false?'unavailable':e?.state||'unavailable',temperature:a.temperature,current_temperature:a.current_temperature,hvac_action:a.hvac_action};
    };
    const snapshot={scenes:sceneStatus(this.h,config),lights:{},zones:{},sonos:this.displaySonos()};
    snapshot.sonos.artwork = this.thumbnail(snapshot.sonos.artwork || "");
    for(const [k,id] of Object.entries(lights)) snapshot.lights[k]=read(id).state;
    for(const [k,ids] of Object.entries(zones)) snapshot.zones[k]=ids.map(read);
    const fanId=config.fan;
    snapshot.fan={state:read(fanId).state,percentage:this.h.states[fanId]?.attributes?.percentage??null};
    snapshot.shades={};
    for(const [key,id] of Object.entries(shades)){
      const state=read(id).state, a=this.h.states[id]?.attributes;
      if(['open','closed','opening','closing'].includes(state)){
        snapshot.shades[key]={state,features:a?.supported_features||0,position:a?.current_position};
      }
    }
    snapshot.connected = this.h.connected !== false;
    snapshot.solar = {'sun.sun':{state:this.h.states['sun.sun']?.state}};
    const {language,time_format,number_format}=this.h.locale||{};
    snapshot.solarLocale={language,time_format,number_format};
    for (const id of [config.solar,config.daily]) {
      const sensor = this.h.states[id];
      if (sensor) snapshot.solar[id] = {state:sensor.state,last_updated:sensor.last_updated,attributes:{unit_of_measurement:sensor.attributes.unit_of_measurement}};
    }
    snapshot.gates={};
    snapshot.gateIssues={};
    for(const key of ['side_gate','driveway_gate']){
      const issue = this.gateIssue(key);
      snapshot.gates[key] = !issue;
      if (issue) snapshot.gateIssues[key] = issue;
    }
    const serial=JSON.stringify(snapshot);

    if(force||serial!==this.last)this.ui.update(snapshot);
    this.last=serial;
  }
  gateIssue(key) {
    const id = this.gates[key];
    if (this.h.connected === false) return 'HA disconnected';
    if (!id) return 'Not configured';
    if (!this.h.states[id]) return 'Entity missing';
    if (this.h.entities?.[id]?.platform !== 'unifi_access') return 'Check integration';
    // Stateless HA buttons report unknown until their first press.
    return this.h.states[id].state === 'unavailable' ? 'Unavailable' : '';
  }
  async run(m) {

    if(!this.canControl())throw Error('Controls unavailable');
    const {lights,shades,zones,config}=this;
    const key=m.key;
    if(Object.hasOwn(shades,key)){
      const entity_id=shades[key],s=this.h.states[entity_id];
      if(!['open','closed','opening','closing'].includes(s?.state) ||
         !Object.hasOwn(coverFeatures,m.action) || !(s.attributes.supported_features & coverFeatures[m.action]))throw Error();
      const args={entity_id};
      if(m.action==='set_cover_position'){
        if(![0,50,100].includes(m.value))throw Error();
        args.position=m.value;
      }
      return this.h.callService('cover',m.action,args);
    }
    if(key==='scene'){
      if(m.action!=='activate'||typeof m.value!=='string'||!sceneStatus(this.h,config).available.includes(m.value))
        throw Error('Unavailable lighting preset');
      return this.h.callService('script','turn_on',{entity_id:config[m.value+'_script']});
    }
    if (key === 'sonos') {
      const media = sonosState(this.h, this.sonosEntity);
      if (m.action === 'details' && media.details) {
        this.dispatchEvent(new CustomEvent('hass-more-info', {
          bubbles:true, composed:true, detail:{entityId:this.sonosEntity}
        }));
        return;
      }
      if (!media.actions?.includes(m.action)) throw Error('Unavailable Sonos action');
      return this.h.callService('media_player', m.action, {entity_id:this.sonosEntity});
    }
    let ids,domain,action,data={};
    if(Object.hasOwn(lights,key)&&m.action==='toggle') {
      ids=[lights[key]];domain='light';
      action=this.h.states[ids[0]]?.state==='on'?'turn_off':'turn_on';
    } else if(key==='ceiling_fan'){
      ids=[config.fan];domain='fan';
      const state=this.h.states[ids[0]]?.state;
      if(!['on','off'].includes(state))throw Error();
      if(m.action==='turn_off')action='turn_off';
      else if(m.action==='toggle')action=state==='on'?'turn_off':'turn_on';
      else if(m.action==='set_percentage'&&[0,50,100].includes(m.value)){
        action=m.value===0?'turn_off':'set_percentage';
        if(m.value)data.percentage=m.value;
      }else throw Error();
    } else if(Object.hasOwn(this.gates,key)&&m.action==='unlock'){
      const id=this.gates[key];
      if(this.gateIssue(key))throw Error();
      return this.h.callService('button','press',{entity_id:id});
    } else if(Object.hasOwn(zones,key)){
      ids=zones[key];domain='climate';
      if(m.action==='restore_pair' && key==='living_dining'){
        if(!Array.isArray(m.value)||m.value.length!==ids.length||
          !m.value.every(t=>Number.isFinite(t)&&t>=16&&t<=31)||
          ids.some(id=>!this.h.states[id]||['unknown','unavailable'].includes(this.h.states[id].state)))throw Error();
        return Promise.all(ids.map((entity_id,i)=>this.h.callService('climate','set_temperature',{entity_id,temperature:m.value[i]})));
      }
      if(m.action==='turn_on'){action='set_hvac_mode';data.hvac_mode='cool';}
      else if(m.action==='turn_off')action='turn_off';
      else if(m.action==='set_temperature'&&Number.isFinite(m.value)&&m.value>=16&&m.value<=31){action='set_temperature';data.temperature=m.value;}
      else throw Error();
    } else throw Error();
    if(ids.some(id=>!id||!this.h.states[id]||['unavailable','unknown'].includes(this.h.states[id].state))) throw Error();
    await this.h.callService(domain,action,{...data,entity_id:ids});
  }

}

async function compose(host,root,config,signal){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let panelMotion=false, quiet=true, timer;
  const pages=host.getRootNode()?.host;
  for(const el of root.querySelectorAll('[data-i]'))el.outerHTML=icon(el.dataset.i);
  for(const img of root.querySelectorAll('[data-image]')){
    img.draggable=false;
    const path=config[img.dataset.image+'_image'];
    if(path && /^\/(local|media)\//.test(path) && !path.includes('..') && !path.includes('\\'))img.src=path;
    else img.style.visibility='hidden';
  }
  root.querySelector('.evHead strong').textContent=config.vehicle_name||'Vehicle';
  const title=config.speaker_name||'Sonos';
  root.querySelector('.sonos').setAttribute('aria-label',title);
  root.querySelector('.sonos .head span').textContent=title;
  root.querySelector('.scenes .head').firstChild.textContent=config.scene_title||'Scenes';
  // Local aliases let the paired climate and group cards share an isolated
  // HA-shaped snapshot. Only run() resolves actual command targets.
  const states={}, id=(room,i)=>'light.overview_'+room+'_'+i;
  for(const [room,names] of Object.entries(groups)){
    const group='light.overview_'+room;
    states[group]={entity_id:group,state:'unavailable',attributes:{entity_id:names.map((_,i)=>id(room,i))}};
    names.forEach((name,i)=>{
      const entity=id(room,i);
      states[entity]={entity_id:entity,state:'unavailable',attributes:{
        friendly_name:config[room+'_'+i+'_name']||name, icon:'mdi:'+lightingIcons[name]
      }};
    });
  }
  const hass={states,config:{},locale:{language:'en'}};
const cards=[...root.querySelectorAll('jelly-group-toggle-card,jelly-sip-card,jelly-sensor-graph,jelly-toggle-card,jelly-knob-card,jelly-curtain-card')];function refresh(){
  const snapshot={...hass,states:{...states}};
  for(const c of cards){
    const entity=c.config?.entity;
    const members=states[entity]?.attributes?.entity_id||[];
    const key=JSON.stringify([hass.connected,states[entity],...Array.from(members,id=>states[id]),
      c.localName==="jelly-knob-card"?[...climates,livingFan]:null]);
    if(entity && c.lastRenderKey===key && !c._pendingToggles?.length)continue;
    c.lastRenderKey=key;
    c.hass=snapshot;
    syncActivity(c,snapshot);
  }
  refreshFanSpeeds();
}

  const climates=['Living + dining','Kitchen'].map((name,i)=>({
    entity_id:'climate.overview_'+i,state:'unavailable',
    attributes:{friendly_name:name,min_temp:16,max_temp:31,hvac_modes:['off','cool']}
  }));
const livingFan = {
  entity_id: 'fan.overview_ceiling',
  state: 'unknown',
  attributes: {friendly_name: 'Living room fan', percentage: null, percentage_step: 100/6}
};
states[livingFan.entity_id] = livingFan;
for (const [index, ac] of climates.entries()) {
  states[ac.entity_id] = ac;
  const isLiving = index === 0;
  const card = root.querySelector(isLiving ? '#living-climate' : '#kitchen-climate');
  await card.setConfig({
    entity: ac.entity_id, name: ac.attributes.friendly_name, wall_hvac:true, show_step_precision:true, compact: true, cooling_arc: true,
    min: 16, max: 31, step: 0.5, unit: '°C', show_room_temp: true,
    ...(isLiving ? {fan_entity: livingFan.entity_id, fan_name: 'Living room fan'} : {}),
  });
  if(signal.aborted)return;
  const proportions = document.createElement('style');
  proportions.textContent = `
    .card[data-compact="true"] .knob-section {
      container-type:size; display:grid; place-items:center;
    }
    .card[data-compact="true"] .knob-container {
      width:min(90cqw, calc(90cqh + var(--arc-compensation, 0px))); height:auto; aspect-ratio:1;
      max-height:none; flex:none;
    }
    .card[data-compact="true"] .knob-min,
    .card[data-compact="true"] .knob-max { display:none; }
    .card[data-compact="true"] .knob-footer {
      inset:0; display:block; pointer-events:none;
    }
    .card[data-compact="true"] .knob-btn {
      position:absolute; top:90%; transform:translate(-50%,-50%);
      width:36px; height:36px; font-size:22px; pointer-events:auto;
    }
    .knob-btn::before { content:""; position:absolute; inset:-4px; }
    .knob-decr { left:31%; }
    .knob-incr { left:69%; }
    .card[data-compact="true"] .value {font-size:clamp(30px,16cqw,46px)}
    .card[data-compact="true"] .title {font-size:16px}
    .card[data-compact="true"] .status {font-size:13px}
    @media (max-width:599px) {
      .card[data-compact="true"] {padding:44px 0 8px}
      .card[data-compact="true"] .knob-container {width:min(99cqw,100cqh)}
      .card[data-compact="true"] .knob-label {width:61%;top:51%;gap:2px}
      .card[data-compact="true"] .title {font-size:min(16px,8cqw);line-height:1.15}
      .card[data-compact="true"] .value {font-size:min(36px,17cqw)}
      .card[data-compact="true"] .unit {font-size:min(16px,8cqw)}
      .card[data-compact="true"] .status {font-size:min(13px,7cqw);line-height:1.15}
    }
  `;
  card.shadowRoot.append(proportions);

  }
  const thermostat=root.getElementById('living-climate');
const mobileFan = root.querySelector('.mobileFan');
const speedButtons = mobileFan.querySelectorAll('button');
for (const button of speedButtons) {
  button.onclick = () => requestControl('ceiling_fan','set_percentage',Number(button.dataset.percent));
}
const rooms = root.querySelector('.clusters');
const roomButtons = [...root.querySelectorAll('.roomNav button')];
roomButtons.forEach((button,i) => {
  button.onclick = () => rooms.scrollTo({
    left: rooms.children[i].offsetLeft - rooms.children[0].offsetLeft,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  });
});
rooms.addEventListener('scroll', () => {
  const index = Math.round(rooms.scrollLeft / (rooms.children[1].offsetLeft - rooms.children[0].offsetLeft));
  roomButtons.forEach((button,i) => button.setAttribute('aria-current',String(i===index)));
},{passive:true});
function refreshFanSpeeds() {
  const on = livingFan.state === 'on';
  const available = on || livingFan.state === 'off';
  const pct = livingFan.attributes.percentage;
  const label = pct === 100 ? 'Full speed' : pct === 50 ? 'Half speed' : Number.isFinite(pct) ? pct + '%' : 'Fan on';
  mobileFan.querySelector('output').textContent = available ? (on ? label : 'Off') : 'Unavailable';
  for (const button of speedButtons) {
    button.disabled = !available;
    button.setAttribute('aria-pressed',String(available && Number(button.dataset.percent)===(on?pct:0)));
  }
}
for(const z in groups){
  await root.getElementById(z).setConfig({entity:'light.overview_'+z,name:({living:'Living lights',dining:'Dining lights',kitchen:'Kitchen lights'})[z],icon:'mdi:lightbulb-group',dense:true});
  if(signal.aborted)return;
}
const yard=root.querySelector('jelly-toggle-card');
states['light.overview_yard']={entity_id:'light.overview_yard',state:'unavailable',attributes:{friendly_name:'Yard lights'}};
await yard.setConfig({name:'Yard',entity:'light.overview_yard',icon:'mdi:lightbulb-group-outline'});
if(signal.aborted)return;
yard.shadowRoot.querySelector('.content').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();yard._handleToggle()}};
for(const c of root.querySelectorAll('jelly-group-toggle-card')){const st=document.createElement('style');st.textContent='.card[data-dense="true"] .header{padding:12px 9px 8px;gap:5px}.card[data-dense="true"] .header-icon{width:25px;height:25px}.card[data-dense="true"] .toggle{right:8px;width:33px;height:20px}.card[data-dense="true"] .toggle-knob{width:16px;height:16px}.card[data-dense="true"][data-state="on"] .toggle-knob{transform:translateX(13px)}.card[data-dense="true"] .member-icon{margin-left:12px}.card[data-dense="true"] .member-row{min-height:42px;gap:5px;padding-inline:14px 8px}.card[data-dense="true"] .member-name{white-space:normal;line-height:14px}.card .header .title{font-size:14px}.card[data-dense="true"]{--tree-left:14px}';c.shadowRoot.append(st)}
const sty=document.createElement('style');sty.textContent='.card .content{padding:4px}.card .image-placeholder{width:38px;height:38px}.card .image-placeholder .entity-icon{--mdc-icon-size:25px;color:var(--jelly-text-2);opacity:1}.card[data-state="on"] .entity-icon{color:var(--jelly-on)}.card .toggle{display:none}.card .title{font-size:12px}.card[data-state="on"] .content{background:#443851}';yard.shadowRoot.append(sty);
const sip=root.querySelector('jelly-sip-card');
  const entries=(pages?.panelContacts||[]).map(({name,icon,extension})=>({name,icon,extension}));
  await sip.setConfig({name:'Intercom',entries});
  if(signal.aborted)return;
  sip.addEventListener('jelly-sip-dial',e=>{
    const extension=entries[e.detail.index]?.extension;
    if(extension&&host.canControl()&&!signal.aborted)pages?.callPanel?.(extension,host.closest('.page')?.dataset.p);
  });
  const solar=root.querySelector('jelly-solar-card');
  await solar.setConfig({entity:config.solar||'sensor.overview_unconfigured',generation_entity:config.daily,name:'Solar'});
if(signal.aborted)return;
const porch=root.querySelector('.porchlight button');
let received=false;
const lightKeys=new Map();
for(const [zone,names] of Object.entries(groups)){
  lightKeys.set('light.overview_'+zone,zone);
  names.forEach((_,i)=>lightKeys.set(id(zone,i),zone+'_'+i));
}
lightKeys.set('light.overview_yard','yard');
const shadeConfigs=[
  {key:'front',entity:'cover.overview_front',name:'Front Curtains',icon_set:'curtain'},
  {key:'blind',entity:'cover.overview_blind',name:'Kitchen Blinds',icon_set:'blind'}
];
const solarSize=document.createElement('style');
solarSize.textContent=`
.card{padding:15px;gap:8px}
.now{font-size:16px;font-weight:600}
.chart:not([hidden]){flex:1;display:flex;flex-direction:column;padding-top:8px}
.bars{flex:1;min-height:0;height:auto}
`;
solar.shadowRoot.append(solarSize);
for(const {key,...config} of shadeConfigs){
  const card=root.getElementById(key);
  states[config.entity]={entity_id:config.entity,state:'unavailable',attributes:{}};
  await card.setConfig(config);
  if(signal.aborted)return;
  const style=document.createElement('style');
  style.textContent=`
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

  .card[data-mode] .ctl[data-active="true"]{color:var(--jelly-on);background:rgba(203,166,247,.16)}
  .card[data-mode]:has(.ctl[data-active="true"]) .fill{background:var(--jelly-on);opacity:1}
  :host(#blind) .ctl[data-active="false"] ha-icon{display:inline-block;transform:rotate(90deg)}
  `;
  card.shadowRoot.append(style);
}
const player = root.querySelector('.sonos');
const cover = player.querySelector('.album');
const transport = player.querySelector('.transport');
const primary = transport.querySelector('[data-media="primary"]');
cover.addEventListener("load",()=>{if(!quiet && (panelMotion || !matchMedia("(prefers-reduced-motion: reduce)").matches))cover.animate([{opacity:.25},{opacity:1}],{duration:160})});
artworkTransition(cover,()=>!quiet);
cover.onerror = () => { cover.hidden = true; };
// Both lines share a reading cycle. Short lines rest while longer ones finish.
const captions=[...player.querySelectorAll('.track .caption')];
let captionKey, captionFrame;
function scheduleCaptions(){
  cancelAnimationFrame(captionFrame);
  captionFrame=requestAnimationFrame(()=>{
    const enabled=!quiet && !document.hidden && (panelMotion || !reduced.matches);
    const widths=captions.map(el=>[el.offsetWidth,el.parentElement.clientWidth]);
    const key=JSON.stringify([enabled,widths,captions.map(el=>el.textContent)]);
    if(key===captionKey)return;
    captionKey=key;
    const gaps=widths.map(([w,box])=>enabled && box>0 ? Math.max(0,w-box) : 0);
    const wait=2500, hold=1800, fade=150;
    const travel=gaps.map(px=>Math.max(700/1.2,px*1000/38.4));
    const total=wait+Math.max(...travel)+hold+2*fade;
    captions.forEach((el,i)=>{
      el.getAnimations().forEach(anim=>anim.cancel());
      el.parentElement.toggleAttribute('data-scroll',gaps[i]>0);
      if(!gaps[i])return;
      const start='translateX(0px)', end='translateX(-'+gaps[i]+'px)';
      el.animate([
        {offset:0,transform:start,opacity:1},
        {offset:wait/total,transform:start,opacity:1},
        {offset:(wait+travel[i])/total,transform:end,opacity:1},
        {offset:1-2*fade/total,transform:end,opacity:1},
        {offset:1-fade/total,transform:end,opacity:0},
        {offset:1-fade/total,transform:start,opacity:0},
        {offset:1,transform:start,opacity:1}
      ],{id:'sonos-read',duration:total,iterations:Infinity,easing:'linear'});
    });
  });
}
const captionObserver=new ResizeObserver(scheduleCaptions);
captionObserver.observe(player.querySelector('.track'));
captions.forEach(el=>captionObserver.observe(el));

  if(signal.aborted){captionObserver.disconnect();return;}
  document.addEventListener('visibilitychange',scheduleCaptions,{signal});
function renderSonos(media = {state:'unpaired'}) {
  const labels = {unpaired:'No speaker configured',missing:'Speaker entity missing',mismatch:'Check Sonos entity',disconnected:'Home Assistant disconnected',unavailable:'Speaker unavailable',unknown:'Status unknown',
    off:'Off',standby:'Standby',on:'Ready',idle:'Idle',paused:'Paused',stopped:'Stopped',buffering:'Buffering',playing:'Playing'};
  player.toggleAttribute("data-playing",media.state==="playing");
  const status = labels[media.state] || 'Status unknown';
  const rest = ['idle','stopped','off','standby','on'].includes(media.state);
  player.toggleAttribute('data-rest',rest);
  const lines=[rest ? (config.speaker_model||'Speaker') : media.title || status,[media.artist,media.album].filter(Boolean).join(' · ')];
  captions.forEach((el,i)=>{if(el.textContent!==lines[i])el.textContent=lines[i]});
  scheduleCaptions();
  player.querySelector('.sub').textContent = rest || media.title ? status : '';
  if ((cover.getAttribute('src') || '') !== (media.artwork || '')) {
    cover.hidden = !media.artwork;
    if (media.artwork) cover.src = media.artwork;
    else cover.removeAttribute('src');
  }
  const actions = media.actions || [];
  const pause = actions.includes('media_pause');
  primary.dataset.action = pause ? 'media_pause' : 'media_play';
  primary.setAttribute('aria-label', pause ? 'Pause' : 'Play');
  transport.hidden = !actions.includes(primary.dataset.action);
  for (const button of player.querySelectorAll('[data-media]')) {
    const action = button.dataset.action || button.dataset.media;
    button.disabled = action === 'details' ? !media.details : !actions.includes(action);
  }
}
player.addEventListener('click', event => {
  const button = event.target.closest('[data-media]');
  if (button && !button.disabled) requestControl('sonos', button.dataset.action || button.dataset.media);
});

function requestControl(key,action,value) {
  if(!received){toast('Waiting for Home Assistant');return;}
  if(action==='unlock')toast('Sending request…');

  if(signal.aborted || !host.canControl())return;
  return host.run({key,action,value}).then(()=>{
    if(action==='unlock' && !signal.aborted)toast('Command sent · check gate position');
  }).catch(()=>{
    if(signal.aborted)return;
    toast('Home Assistant could not apply that change');
    host.publish(true);
  });
}
porch.onclick=()=>requestControl('porch','toggle');

hass.callService=async(domain,service,data)=>{
  const target=data.entity_id;
  if(domain==='cover'){
    const shade=shadeConfigs.find(c=>c.entity===target);
    if(shade)return requestControl(shade.key,service,data.position);
    return;
  }
  if(lightKeys.has(target)&&service==='toggle')return requestControl(lightKeys.get(target),'toggle');
  const zone=climates.find(ac=>ac.entity_id===target);
  if(zone) return requestControl(zone===climates[0]?'living_dining':'kitchen',service==='set_hvac_mode'&&data.hvac_mode==='cool'?'turn_on':service,data.temperature);
  if(target===livingFan.entity_id)return requestControl('ceiling_fan',service,data.percentage);
};

function update(m) {
  hass.config=host.h.config||{};
  hass.locale=host.h.locale||hass.locale;
  const getSolarHistory=query=>host.h.callWS(query);
  root.querySelector('main').hidden = false;
  root.getElementById('waiting').hidden = true;
  hass.connected = m.connected;
  for(const {key,entity} of shadeConfigs){
    const s=m.shades?.[key];
    states[entity]={entity_id:entity,state:s?.state||'unavailable',attributes:{
      supported_features:s?.features||0,current_position:s?.position
    }};
  }
  renderScenes(m.scenes);
  solar.hass = {connected:m.connected, states:m.solar || {}, config:hass.config, locale:m.solarLocale || hass.locale, callWS:config.solar && typeof host.h.callWS==='function' ? getSolarHistory : undefined};
  syncActivity(solar,solar.hass);
  const mediaKey=JSON.stringify(m.sonos);
  if(renderSonos.key!==mediaKey){renderSonos.key=mediaKey;renderSonos(m.sonos);}
  for(const [target,key] of lightKeys) states[target].state=m.lights[key]||'unavailable';
  for(const [index,ac] of climates.entries()){
    const units=m.zones[index===0?'living_dining':'kitchen'];
    const available=units.every(u=>!['unknown','unavailable'].includes(u.state));
    const active=units.find(u=>u.state!=='off')||units[0];
    if(index===0){
      thermostat.dialTargets=units.map(u=>u.temperature);
      thermostat.restorePair=targets=>requestControl('living_dining','restore_pair',targets);
    }
    ac.state=available?active.state:'unavailable';
    ac.attributes.temperature=active.temperature;
    ac.attributes.hvac_action=units.some(u=>u.hvac_action==="cooling")?"cooling":active.hvac_action;
    const readings=units.map(u=>u.current_temperature).filter(Number.isFinite);
    ac.attributes.current_temperature=readings.length?readings.reduce((a,b)=>a+b)/readings.length:undefined;
  }
  livingFan.state=m.fan?.state||'unavailable';
  livingFan.attributes.percentage=m.fan?.percentage??null;
  for(const button of root.querySelectorAll('[data-gate]')) {
    const connected=m.gates?.[button.dataset.gate]===true;
    button.disabled=!connected;
    button.title=button.getAttribute('aria-label')+(connected?'':' · UniFi Access disconnected');
    button.onclick=()=>requestControl(button.dataset.gate,'unlock');
  }
  const issues = [...root.querySelectorAll('[data-gate]')].filter(b=>b.disabled)
    .map(b=>b.getAttribute('aria-label')+' · '+(m.gateIssues?.[b.dataset.gate] || 'Unavailable'));
  root.querySelector('.gate-note').textContent = issues.join(' / ');
  const porchState=m.lights.porch;
  if (!['on','off'].includes(porchState)) root.querySelector('.gate-note').textContent += (issues.length?' / ':'')+'Porch light unavailable';
  porch.classList.toggle('on',porchState==='on');porch.setAttribute('aria-pressed',porchState==='on');
  porch.disabled=!['on','off'].includes(porchState);
  received=true;refresh();
  const pair=m.zones.living_dining;
  if(pair.length>1 && (pair[0].state!==pair[1].state||pair[0].temperature!==pair[1].temperature)){
    thermostat.shadowRoot.querySelector('.status').textContent=pair.map((u,i)=>(i?'B ':'A ')+(u.state==='off'?'Off':u.state==='unavailable'||u.state==='unknown'?'Unavailable':u.temperature+'°')).join(' · ');
  }

  reveal();
}
const presetRow=root.querySelector('.sceneRow');
const presetStatus=root.querySelector('.sceneStatus');
let presetRun='',presetTimer;
for(const [key,label,glyph] of presets){
  const b=document.createElement('button');
  b.type='button';b.dataset.preset=key;b.disabled=true;
  b.innerHTML=icon(glyph); b.append(config[key+'_name']||label);
  b.onclick=()=>requestControl('scene','activate',key);
  presetRow.append(b);
}
function renderScenes(s){
  const running=s?.running||'';
  for(const b of presetRow.children){
    const key=b.dataset.preset;
    b.disabled=!s?.available?.includes(key);
    b.classList.toggle('active',!running&&key===s?.active);
    b.setAttribute('aria-pressed',String(b.classList.contains('active')));
    b.setAttribute('aria-busy',String(key===running));
  }
  if(!s?.available?.length)presetStatus.textContent='Unavailable';
  else if(running){
    clearTimeout(presetTimer);
    presetStatus.textContent='Applying…';
  }else if(presetRun&&s.active!==presetRun){
    presetStatus.textContent='Check lights';
    presetTimer=setTimeout(()=>presetStatus.textContent='',8000);
  }else if(s.active||presetStatus.textContent!=='Check lights')presetStatus.textContent='';
  presetRun=running;
}
function toast(s){const t=root.querySelector('.toast');t.textContent=s;clearTimeout(timer);timer=setTimeout(()=>t.textContent='',1600)}

const main=root.querySelector('main');
main.style.touchAction='pan-y';
const children=[...cards,solar];
const tiles=()=>main.querySelectorAll('.bare,.snap,article.card,.roomNav');
for(const child of children)dressCard(child);
let wave,revealed=false,staged=false;
function reveal(){
  if(revealed || main.hidden || quiet || staged)return;
  revealed=true;
  if(panelMotion || !reduced.matches)wave=floorWave(tiles(),true);
}
function visible(active,reduce,motion){
  panelMotion=motion;
  quiet=!active || reduce;
  host.toggleAttribute('data-quiet',quiet);
  for(const child of children){
    child.toggleAttribute('data-panel-motion',!!motion);
    child.toggleAttribute('data-quiet',quiet);
  }
  if(quiet){wave?.cancel();wave=null;}
  scheduleCaptions();
  reveal();
}
function stage(value,skip){
  if(!revealed || staged===value)return;
  staged=value;
  wave?.cancel();
  stageCards(tiles(),value);
  if(!value && !skip && !quiet)wave=floorWave(tiles(),false);
}
signal.addEventListener('abort',()=>{
  clearTimeout(timer);
  clearTimeout(presetTimer);
  cancelAnimationFrame(captionFrame);
  captionObserver.disconnect();
  wave?.cancel();
},{once:true});
return {update,stage,visible};
}

if(!customElements.get('jelly-overview-editor'))customElements.define('jelly-overview-editor',OverviewEditor);
if(!customElements.get('jelly-overview-card'))customElements.define('jelly-overview-card',Overview);
registerCard('jelly-overview-card','Jelly Overview','An integrated floor with lighting, climate, shades, solar, media and entry controls.');
