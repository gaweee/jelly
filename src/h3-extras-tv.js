import {registerCard} from "./register.js";
import {JELLY_BASE_CSS,JELLY_CARD_ASSETS} from "./generated/inline-assets.js";
import JellyTVCard from "./cards/jelly-tv-card.js";

const logoKeys=["netflix","youtube","disney","apple","prime","max","spotify"];
const labels={
  entity:"Apple TV player",device_name:"Or use an exact Apple TV device name",
  name:"Display name",device_image:"Device image URL (local)",
  poster_sensor:"Optional poster cache sensor",video_sensor:"Optional video thumbnail cache sensor",
  max_height:"Maximum height (px)"
};
const tvSchema=[
  {name:"entity",selector:{entity:{domain:"media_player",integration:"apple_tv"}}},
  {name:"device_name",selector:{text:{}}},
  {name:"name",selector:{text:{}}},
  {name:"device_image",selector:{text:{}}},
  {name:"max_height",selector:{number:{min:100,max:1000,mode:"box",step:1}}},
  {name:"poster_sensor",selector:{entity:{domain:"sensor"}}},
  {name:"video_sensor",selector:{entity:{domain:"sensor"}}},
  ...logoKeys.map(key=>({name:"logo_"+key,selector:{text:{}}}))
];

// Only allow local image paths. Never send player metadata or credentials to remote hosts.
function localImage(path){
  if(typeof path!=="string" || !path.startsWith("/local/"))return "";
  try{
    const url=new URL(path,location.origin);
    if(url.origin===location.origin && url.pathname.startsWith("/local/") &&
       /\.(jpe?g|png|webp|avif|gif)$/i.test(url.pathname))return url.pathname;
  }catch{}
  return "";
}
// Read-only adapter for the existing Jelly TV renderer. No device discovery,
// service calls, pairing flows, playback commands or background network polling.
function selectPlayer(hass, config) {
  if (!config.entity && !config.device_name) return {status:"Waiting for Apple TV"};
  const entities = hass.entities;
  if (!entities) return {status: "Connecting"};
  const candidates = Object.values(entities).filter(e =>
    e.platform === "apple_tv" && e.entity_id.startsWith("media_player.") && !e.disabled_by
  );
  const matches = candidates.filter(e => {
    if (config.entity) return e.entity_id === config.entity;
    const device = hass.devices?.[e.device_id];
    const name = device?.name_by_user || device?.name || hass.states[e.entity_id]?.attributes?.friendly_name;
    return String(name || "").trim().toLowerCase() === config.device_name.toLowerCase();
  });
  if (!matches.length) return {status: config.entity ? "Player not found" : "Waiting for Apple TV"};
  if (matches.length !== 1) return {status: "Select a player"};
  return {id: matches[0].entity_id};
}

function playerState(hass, config) {
  const blank = status => ({state:status, attributes:{}});
  if (hass.connected === false) return blank("Disconnected");
  const {id,status} = selectPlayer(hass,config);
  if (!id) return blank(status);
  const player = hass.states[id];
  if (!player || !["playing","buffering","paused"].includes(player.state))
    return blank(player?.state || "unavailable");
  const a = {...player.attributes};
  // Only allow same-origin HA images from arbitrary player attributes.
  if (a.entity_picture) {
    try {
      const url = new URL(a.entity_picture, location.origin);
      if (url.origin !== location.origin || !url.pathname.startsWith("/api/") || url.username || url.password)
        delete a.entity_picture;
    } catch { delete a.entity_picture; }
  }
  if (!a.media_title && !a.media_series_title && !a.app_name && !a.app_id)
    a.media_title = "Apple TV";
  return {...player,attributes:a};
}

const apps = [
  ["Netflix","com.netflix.netflix",["netflix"]],
  ["YouTube","com.google.ios.youtube",["youtube","com.google.ios.youtubetv","com.google.tv.youtube"]],
  ["Disney+","com.disney.disneyplus",["disney","disney+","disneyplus"]],
  ["Apple TV","com.apple.tv",["apple tv","apple tv+","tv","com.apple.tvapp","com.apple.atv.videos","com.apple.tvwatchlist"]],
  ["Prime Video","com.amazon.aiv.aivapp",["prime video","amazon prime video","amazon prime"]],
  ["HBO Max","com.wbd.stream",["hbo max","max","com.hbo.hbonow"]],
  ["Spotify","com.spotify.client",["spotify"]]
];
function identify(a) {
  const id = String(a.app_id || "").toLowerCase();
  const name = String(a.app_name || "").trim().toLowerCase();
  return apps.find(([,bundle,aliases])=>id===bundle || aliases.includes(id)) ||
         apps.find(([, ,aliases])=>aliases.includes(name));
}

function artworkRequest(state, app, config) {
  const a=state.attributes;
  if (!app || a.entity_picture) return;
  if (app[0]==="YouTube") {
    if (config.video_sensor && a.media_title && a.media_artist)
      return {key:a.media_title+"\0"+a.media_artist, folder:"jelly_youtube", sensor:config.video_sensor};
    return;
  }
  if (app[0]==="Spotify") return;
  const title=a.media_series_title || a.media_title;
  if (!title || !config.poster_sensor) return;
  const kind=a.media_series_title ? "series" : a.media_content_type==="movie" ? "movie" : "screen";
  return {key:kind+"\0"+title, folder:"jelly_catalog", sensor:config.poster_sensor};
}

apps.forEach(([name],i)=>labels["logo_"+logoKeys[i]]=name+" logo URL (local)");

class JellyAppleTV extends JellyTVCard {
  static get cardTag(){return "jelly-apple-tv-card"}
  static getStubConfig(){return {type:"custom:jelly-apple-tv-card"}}
  static get editorSchema(){
    return ()=>({
      schema:tvSchema,labels,
      fromForm(config,data) {
        const next={...config};
        for(const {name} of tvSchema){
          if(data[name]!=null && data[name]!=="")next[name]=data[name];
          else delete next[name];
        }
        if(next.entity && next.entity!==config.entity)delete next.device_name;
        else if(next.device_name)delete next.entity;
        return next;
      }
    });
  }
  async setConfig(config){
    this.config={...config,device_name:config.device_name?.trim()};
    this.style.maxHeight=Number.isFinite(config.max_height)?config.max_height+"px":"";
    this.resetArtwork();
    await this._ensureAssets();
    this.render();
  }
  async _loadAssets(){
    const {html,css}=JELLY_CARD_ASSETS["jelly-tv-card"];
    if(!this.shadowRoot)this.attachShadow({mode:"open"});
    this.shadowRoot.innerHTML=`<style>${JELLY_BASE_CSS}\n${css}\n${appleStyle}</style>${html}`;
    const rest=document.createElement("div");
    rest.className="tv-rest";
    rest.innerHTML='<img alt="" class="hardware" hidden><div><strong>Apple TV</strong><small></small></div>';
    this.qs(".card").append(rest);
    this._assetsLoaded=true;
  }
  disconnectedCallback(){
    super.disconnectedCallback();
    this.resetArtwork();
  }
  resetArtwork(){
    this.lookupKey=this.digest=this.localArt=this.requestKey=null;
    clearTimeout(this.retryTimer);
  }
  stateObj(){return this.player}
  // This view renders a dedicated connection status with the device illustration.
  _updateAvailability(){}
  render(){
    if(!this.hass||!this._assetsLoaded||!this.isConnected)return;
    const player=this.player=playerState(this.hass,this.config);
    const a=player.attributes,app=identify(a);
    const active=["playing","paused","buffering"].includes(player.state);
    const panel=this.qs(".card");
    if(active)delete panel.dataset.rest;
    else {
      const hints={
        off:"Wake with the remote",standby:"Wake with the remote",
        idle:"Choose a show with the remote",on:"Choose a show with the remote",
        Connecting:"Checking player status",Disconnected:"Home Assistant is offline",
        "Waiting for Apple TV":"No player linked","Player not found":"Check the player configuration",
        "Select a player":"Multiple players found"
      };
      panel.dataset.rest=["off","standby","idle","on","Connecting"].includes(player.state)?"idle":"missing";
      this.qs(".tv-rest small").textContent=hints[player.state]||"Check the player connection";
      const hardware=this.qs(".hardware"),image=localImage(this.config.device_image);
      if(!image){hardware.hidden=true;hardware.removeAttribute("src")}
      else if(hardware.getAttribute("src")!==image){
        hardware.onerror=()=>hardware.hidden=true;
        hardware.hidden=false;
        hardware.src=image;
      }
    }
    if(app&&!a.app_name)a.app_name=app[0];
    const poster=this.qs(".poster");
    const logo=active?localImage(this.config["logo_"+(app?logoKeys[apps.indexOf(app)]:"apple")]):"";
    poster.classList.toggle("branded",!!logo);
    poster.style.setProperty("--app-icon",logo?'url("'+logo+'")':"none");
    const request=artworkRequest(player,app,this.config);
    this.resolveArtwork(request);
    poster.classList.toggle("portrait",!!this.localArt&&request?.folder==="jelly_catalog");
    super.render();
    if(!this.config.name)this.qs(".title").textContent="Apple TV";
  }
  // Standby imagery is handled by the dedicated rest view.
  loadImage(picture){return super.loadImage(picture,"")}
  async resolveArtwork(request){
    const key=request?.key;
    if(key!==this.lookupKey){
      this.resetArtwork();
      this.lookupKey=key;
      if(!key)return;
      const data=new TextEncoder().encode(key);
      const bytes=globalThis.crypto?.subtle?await crypto.subtle.digest("SHA-256",data):softwareDigest(data);
      if(this.lookupKey!==key)return;
      this.digest=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
      this.render();
      return;
    }
    if(!key||!this.digest)return;
    const [hash,video]=String(this.hass.states[request.sensor]?.state||"").split(":");
    if(hash!==this.digest || (request.folder==="jelly_youtube" && !/^[a-zA-Z0-9_-]{11}$/.test(video||"")))return;
    if(this.localArt){
      this.player.attributes.entity_picture=this.localArt;
      return;
    }
    if(!this.hass.callWS||this.requestKey)return;
    const id=this.requestKey={};
    const file=request.folder+"/"+hash+".jpg";
    try{
      const {url}=await this.hass.callWS({
        type:"media_source/resolve_media",
        media_content_id:"media-source://media_source/local/"+file
      });
      if(this.requestKey!==id || this.digest!==hash)return;
      if(!url?.startsWith("/media/local/"+file)||url.split("?")[0]!=="/media/local/"+file)throw Error("Unexpected image");
      this.localArt=url;
      this.render();
    }catch{
      if(this.requestKey===id)this.retryTimer=setTimeout(()=>{
        if(this.requestKey===id){this.requestKey=null;this.render()}
      },30000);
    }
  }
}

const appleStyle=`
.card {display:grid;grid-template-columns:minmax(0,1fr);align-items:center;padding:14px 18px;gap:18px}
.poster {display:none}
.card:has(.poster img:not([hidden])) {grid-template-columns:minmax(0,40%) minmax(0,1fr)}
.poster:has(img:not([hidden])) {display:grid;align-self:center;width:100%;aspect-ratio:16/9;max-height:100%;border-radius:12px}
.poster img {object-fit:cover}
.details {min-width:0;min-height:0;gap:12px;justify-content:center}
header {display:flex;align-items:center;justify-content:space-between;gap:6px}
.title {color:var(--jelly-text-2,#bac2de);font-size:14px;line-height:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.status {font-size:12px;white-space:nowrap;flex:none}
.program {margin:0;min-width:0}
.program:has(strong:empty):has(.subtitle:empty) {display:none}
.program strong {font-size:19px;line-height:1.2;-webkit-line-clamp:3;overflow-wrap:anywhere}
.subtitle {font-size:13px;line-height:17px;margin-top:5px}
.subtitle:empty {display:none}
.timeline {margin:0}
progress {height:5px}
@container (max-width: 440px) {
  .card {padding:12px;gap:12px}
  .card:has(.poster img:not([hidden])) {grid-template-columns:minmax(0,34%) minmax(0,1fr)}
  .details {gap:8px}
  .program strong {font-size:16px}
  .title {font-size:13px}
}
@container (max-height: 170px) {
  .card {padding:10px 12px;gap:10px}
  .details {gap:6px}
  .program strong {font-size:15px;-webkit-line-clamp:2}
  .subtitle {margin-top:2px;font-size:12px}
}
@container (max-height: 150px) {
  .details {gap:3px}
  .program strong {-webkit-line-clamp:1}
}

.card:has(.poster.branded):not(:has(.poster img:not([hidden]))) {grid-template-columns:min(26%,86px) minmax(0,1fr)}
.poster.branded:not(:has(img:not([hidden]))) {display:block;aspect-ratio:1;width:100%;background:var(--app-icon) center/contain no-repeat;border-radius:20%}
.poster.branded ha-icon {display:none}
.card:has(.poster.portrait img:not([hidden])) {grid-template-columns:min(28%,92px) minmax(0,1fr)}
.poster.portrait:has(img:not([hidden])) {aspect-ratio:2/3;max-height:136px}
.poster.portrait img {object-fit:contain}
@container (max-height:170px) {
  .poster.portrait:has(img:not([hidden])) {max-height:108px}
}

.card[data-rest] {display:flex;flex-direction:column;align-items:stretch;justify-content:center;
  gap:8px;padding:13px 16px;background:linear-gradient(112deg,#26283b,#1e1e2e 78%)}
.card[data-rest] .poster,.card[data-rest] .program,.card[data-rest] .timeline {display:none}
.card[data-rest] .details {display:contents}
.card[data-rest] .title {color:var(--jelly-text,#cdd6f4);font-size:15px;font-weight:600}
.card[data-rest] .status {color:var(--jelly-text-2,#a6adc8);font-size:12px}
.card[data-rest="missing"] .status::before {background:#e5bd87}
.tv-rest {display:none}
.card[data-rest] .tv-rest {display:flex;align-items:center;gap:12px;flex:1;min-height:0}
.tv-rest .hardware {width:45%;height:100%;max-height:112px;object-fit:contain;flex:none;
  filter:drop-shadow(0 3px 4px rgba(0,0,0,.28))}
.card[data-rest="missing"] .hardware {opacity:.8}
.tv-rest strong {display:block;font-size:17px;line-height:21px;font-weight:600;color:var(--jelly-text,#cdd6f4)}
.tv-rest small {display:block;font-size:13px;line-height:17px;margin-top:4px;color:var(--jelly-text-2,#a6adc8)}
@container (max-width:260px) {
  .card[data-rest] {padding:10px;gap:5px}
  .tv-rest .hardware {width:40%}
  .tv-rest small {font-size:12px;line-height:15px}
}
`;
// Android panels without SubtleCrypto still need to compare the helper's
// SHA-256 content key. Used for matching artwork, never for authentication.
function softwareDigest(bytes) {
  const k = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  const hash = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const block = new Uint8Array(Math.ceil((bytes.length+9)/64)*64);
  block.set(bytes);
  block[bytes.length]=128;
  const input = new DataView(block.buffer);
  input.setUint32(block.length-4,bytes.length*8);
  const w = new Uint32Array(64);
  const rot = (x,n) => (x>>>n)|(x<<(32-n));
  for (let offset=0; offset<block.length; offset+=64) {
    for(let i=0;i<16;i++) w[i]=input.getUint32(offset+4*i);
    for(let i=16;i<64;i++) {
      const x=w[i-15],y=w[i-2];
      w[i]=w[i-16]+(rot(x,7)^rot(x,18)^(x>>>3))+w[i-7]+(rot(y,17)^rot(y,19)^(y>>>10));
    }
    let [a,b,c,d,e,f,g,h]=hash;
    for(let i=0;i<64;i++) {
      const t=h+(rot(e,6)^rot(e,11)^rot(e,25))+((e&f)^(~e&g))+k[i]+w[i];
      const u=(rot(a,2)^rot(a,13)^rot(a,22))+((a&b)^(a&c)^(b&c));
      h=g;g=f;f=e;e=(d+t)|0;d=c;c=b;b=a;a=(t+u)|0;
    }
    [a,b,c,d,e,f,g,h].forEach((v,i)=>hash[i]+=v);
  }
  const out=new DataView(new ArrayBuffer(32));
  hash.forEach((v,i)=>out.setUint32(i*4,v));
  return out.buffer;
}

if(!customElements.get("jelly-apple-tv-card"))customElements.define("jelly-apple-tv-card",JellyAppleTV);
registerCard("jelly-apple-tv-card","Jelly Apple TV Card","Read-only Apple TV status with optional local posters and app logos.");
