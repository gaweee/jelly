import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

const appNames = {"com.google.ios.youtube":"YouTube","com.netflix.netflix":"Netflix","com.disney.disneyplus":"Disney+"};
const states = {playing:"Playing",paused:"Paused",buffering:"Buffering",idle:"Idle",on:"On",off:"Off",standby:"Standby",unknown:"Unknown",unavailable:"Unavailable"};
function timecode(seconds) {
  const n=Math.floor(seconds), minutes=Math.floor(n/60), sec=String(n%60).padStart(2,"0");
  return minutes<60 ? minutes+":"+sec : Math.floor(minutes/60)+":"+String(minutes%60).padStart(2,"0")+":"+sec;
}

class JellyTVCard extends JellyCardBase {
  static get cardTag() { return "jelly-tv-card"; }
  static get cardDomains() { return ["media_player"]; }
  static get editorSchema() {
    return {schema:[{name:"entity",required:true,selector:{entity:{domain:"media_player"}}},{name:"name",selector:{text:{}}}],labels:{entity:"Media player",name:"Display name"}};
  }
  _applyCardDimensions() {}
  getGridOptions() { return {columns:6,rows:3,min_columns:4,min_rows:3}; }
  getCardSize() { return 3; }

  disconnectedCallback() {
    clearInterval(this.clock);
    this.clock=null;
    super.disconnectedCallback();
  }

  render() {
    if (!this.hass || !this._assetsLoaded) return;
    const player=this.stateObj(), attrs=player?.attributes || {}, state=player?.state || "unavailable";
    const active=["playing","paused","buffering"].includes(state);
    this.qs(".card").toggleAttribute("data-playing",state==="playing");
    this.qs(".title").textContent=this.config.name || attrs.friendly_name || "TV";
    this.qs(".status").textContent=states[state] || state;
    const title=active && (attrs.media_series_title || attrs.media_title);
    const app=attrs.app_name || appNames[attrs.app_id?.toLowerCase()];
    this.qs(".program strong").textContent=title || (active || state==="idle" || state==="on" ? app || "" : "");
    const episode=[];
    if (active && attrs.media_season!=null) episode.push("S"+attrs.media_season);
    if (active && attrs.media_episode!=null) episode.push("E"+attrs.media_episode);
    let detail=episode.join(" ");
    if (active && /^youtube$/i.test(app) && attrs.media_artist !== title) {
      detail=attrs.media_artist || detail;
    }
    if (/^netflix$/i.test(app) && /\bS\d+\s*[:·-]?\s*E\d+\b/i.test(title || "")) detail="";
    if (!detail && active && /disney\s*(\+|plus)/i.test(app || "")) {
      // Disney+ often omits season/episode fields; fall back to supplied secondary text.
      const seen=[title,app].map(v=>String(v ?? "").trim().toLowerCase());
      detail=[attrs.media_title,attrs.media_artist,attrs.media_album_name]
        .map(v=>typeof v==="string" ? v.trim() : "")
        .find(v=>v && !seen.includes(v.toLowerCase())) || "";
    }
    this.qs(".subtitle").textContent=[detail,title && app].filter(Boolean).join(" · ");
    const img=this.qs("img"), icon=this.qs(".poster ha-icon"), src=active ? attrs.entity_picture : "";
    if (src!==this.artwork) {
      this.artwork=src;
      img.hidden=true;
      icon.hidden=false;
      if (src) {
        img.onload=()=>{img.hidden=false;icon.hidden=true;};
        img.onerror=()=>{img.hidden=true;icon.hidden=false;};
        img.src=src;
      } else { img.onload=null; img.removeAttribute("src"); }
    }
    const position=attrs.media_position, duration=attrs.media_duration;
    const timed=active && Number.isFinite(position) && position>=0 && Number.isFinite(duration) && duration>0;
    this.qs(".timeline").hidden=!timed;
    const timestamp=Date.parse(attrs.media_position_updated_at);
    this.playback=timed ? {position,duration,timestamp:state==="playing"?timestamp:NaN} : null;
    this.tick();
    if (timed && state==="playing" && Number.isFinite(timestamp) && this.isConnected) {
      this.clock ??=setInterval(()=>this.tick(),1000);
    } else { clearInterval(this.clock); this.clock=null; }
  }

  tick() {
    if (!this.playback) return;
    const {position,duration,timestamp}=this.playback;
    const elapsed=Number.isFinite(timestamp) ? Math.max(0,(Date.now()-timestamp)/1000) : 0;
    const current=Math.min(duration,position+elapsed);
    const progress=this.qs("progress");
    progress.max=duration; progress.value=current;
    this.qs(".times span:first-child").textContent=timecode(current);
    this.qs(".times span:last-child").textContent=timecode(duration);
  }
}
if (!customElements.get("jelly-tv-card")) customElements.define("jelly-tv-card",JellyTVCard);

registerCard("jelly-tv-card", "Jelly TV Card", "Read-only now-playing artwork, episode and playback progress.");
