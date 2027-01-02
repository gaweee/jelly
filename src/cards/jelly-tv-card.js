import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

const appNames = {"com.google.ios.youtube":"YouTube","com.netflix.netflix":"Netflix","com.disney.disneyplus":"Disney+",
  "com.apple.tv":"Apple TV","com.apple.tvapp":"Apple TV","com.amazon.aiv.aivapp":"Prime Video",
  "com.spotify.client":"Spotify","com.wbd.stream":"HBO Max","com.google.tv.youtube":"YouTube"};
const imageId = image => typeof image==="string" ? image : image?.media_content_id;
const clean = text => typeof text==="string" ? text.trim() : "";
const states = {playing:"Playing",paused:"Paused",buffering:"Buffering",idle:"Idle",on:"On",off:"Off",standby:"Standby",unknown:"Unknown",unavailable:"Unavailable"};
function timecode(seconds) {
  const n=Math.floor(seconds), minutes=Math.floor(n/60), sec=String(n%60).padStart(2,"0");
  return minutes<60 ? minutes+":"+sec : Math.floor(minutes/60)+":"+String(minutes%60).padStart(2,"0")+":"+sec;
}

export default class JellyTVCard extends JellyCardBase {
  static get cardTag() { return "jelly-tv-card"; }
  static get cardDomains() { return ["media_player"]; }
  static get editorSchema() {
    return () => ({
      schema:[
        {name:"entity",required:true,selector:{entity:{domain:"media_player"}}},
        {name:"name",selector:{text:{}}},
        {name:"device_image",selector:{media:{accept:["image/*"],image_upload:true,hide_content_type:true}}}
      ],
      labels:{entity:"Media player",name:"Display name",device_image:"Device image (optional)"},
      toForm:cfg=>({...cfg,device_image:typeof cfg.device_image==="string" ?
        {media_content_id:cfg.device_image} : cfg.device_image}),
      fromForm:(cfg,data)=>{
        const next={...cfg,...data,device_image:imageId(data.device_image)};
        for (const key of ["device_image","entity","name","card_units"])
          if (next[key]==null || next[key]==="") delete next[key];
        return next;
      }
    });
  }
  _applyCardDimensions() {}
  getGridOptions() { return {columns:6,rows:3,min_columns:4,min_rows:3}; }
  getCardSize() { return 3; }

  disconnectedCallback() {
    this.stopClock();
    this.request=this.artwork=null;
    super.disconnectedCallback();
  }

  stopClock() {
    clearInterval(this.clock);
    this.clock=null;
  }

  async loadImage(picture,device) {
    const key=JSON.stringify([picture,device]);
    if (this.artwork===key) return;
    this.artwork=key;
    const request=this.request={};
    const poster=this.qs(".poster");
    const current=this.qs(".poster img");
    current.hidden=true;
    current.removeAttribute("src");
    delete poster.dataset.shape;
    for (const source of new Set([picture,device])) {
      if (!source) continue;
      try {
        const url=source.startsWith("media-source://") ?
          (await this.hass.callWS({type:"media_source/resolve_media",media_content_id:source})).url : source;
        if (this.request!==request) return;
        if (!url) continue;
        const img=new Image();
        img.alt="";
        img.draggable=false;
        img.referrerPolicy="no-referrer";
        img.src=url;
        await img.decode();
        if (this.request!==request) return;
        const ratio=img.naturalWidth/img.naturalHeight;
        poster.dataset.shape=source===device ? "device" : ratio<0.9 ? "portrait" : ratio>1.2 ? "wide" : "square";
        current.replaceWith(img);
        return;
      } catch {
        if (this.request!==request) return;
      }
    }
  }

  render() {
    if (!this.hass || !this._assetsLoaded) return;
    const player=this.stateObj(), attrs=player?.attributes || {};
    const state=this.hass.connected===false ? "Disconnected" : !player ? "Player missing" : player.state || "unknown";
    const active=["playing","paused","buffering"].includes(state);
    this.qs(".card").toggleAttribute("data-playing",state==="playing");
    this.qs(".title").textContent=this.config.name || attrs.friendly_name || "TV";
    this.qs(".status").textContent=states[state] || state;

    const app=clean(attrs.app_name) || appNames[clean(attrs.app_id).toLowerCase()] || clean(attrs.source);
    const series=clean(attrs.media_series_title), media=clean(attrs.media_title);
    const title=series || media || app;
    const seen=new Set([title.toLowerCase()]);
    const unique=value=>{
      if (!value || seen.has(value.toLowerCase())) return "";
      seen.add(value.toLowerCase());
      return value;
    };
    const episode=series ? unique(media) : "";
    const numbers=[];
    if (!/\bS\d+\s*[:·-]?\s*E\d+\b/i.test(title+" "+episode)) {
      if (attrs.media_season!=null && attrs.media_season!=="") numbers.push("S"+attrs.media_season);
      if (attrs.media_episode!=null && attrs.media_episode!=="") numbers.push("E"+attrs.media_episode);
    }
    const service=unique(app);
    const detail=numbers.join(" ") || unique(clean(attrs.media_artist)) || unique(clean(attrs.media_album_name));
    this.qs(".program strong").textContent=active ? title || "No title supplied" : "";
    this.qs(".episode").textContent=active ? episode : "";
    this.qs(".subtitle").textContent=active ? [detail,service].filter(Boolean).join(" · ") : "";
    this.qs(".program").hidden=!active;
    this.qs(".hint").textContent=active ? "" : ({
      off:"Turn on the player to start watching",standby:"Wake the player to start watching",
      on:"Ready to play",idle:"Ready to play",unknown:"Waiting for player status",
      unavailable:"Check the player connection","Player missing":"Check the selected media player"
    })[state] || "";
    this.loadImage(active ? clean(attrs.entity_picture) : "",clean(imageId(this.config.device_image)));

    const position=attrs.media_position, duration=attrs.media_duration;
    const timed=active && Number.isFinite(position) && position>=0 && Number.isFinite(duration) && duration>0 && position<=duration;
    this.qs(".timeline").hidden=!timed;
    if (!timed) { this.stopClock(); this.playback=null; return; }
    const timestamp=state==="playing" ? Date.parse(attrs.media_position_updated_at) : NaN;
    this.playback={position,duration,timestamp};
    if (this.tick() && this.isConnected) this.clock??=setInterval(()=>this.tick(),1000);
  }

  tick() {
    const {position,duration,timestamp}=this.playback;
    const elapsed=(Date.now()-timestamp)/1000;
    // Do not infer completion from an old position. Only the player can confirm it.
    const moving=elapsed>=0 && position+elapsed<duration;
    const stale=Number.isFinite(timestamp) && !moving && position<duration;
    const current=moving ? position+elapsed : position;
    if (!moving) this.stopClock();
    this.qs(".estimate").textContent=stale ? "Last reported" : "";
    const progress=this.qs("progress");
    progress.max=duration; progress.value=current;
    this.qs(".times span:first-child").textContent=timecode(current);
    this.qs(".times span:last-child").textContent=timecode(duration);
    return moving;
  }
}
if (!customElements.get("jelly-tv-card")) customElements.define("jelly-tv-card",JellyTVCard);

registerCard("jelly-tv-card", "Jelly TV Card", "Read-only now-playing artwork, episode and playback progress.");
