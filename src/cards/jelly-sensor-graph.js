import { registerCard } from "../register.js";
import Chart from "chart.js/auto";
import JellyCardBase from "../jelly-base.js";
import { numeric, timestamp, historyPoints, series } from "../utils/graph-history.js";

const HOUR = 3600000;
const RANGES = {"24h":24, "3d":72, "5d":120, "7d":168};
const COLORS = ["#cba6f7","#89b4fa"];

function formats(hass, hours) {
  const profile = hass.locale || {};
  const lang = profile.language || hass.language || undefined;
  const timeZone = profile.time_zone === "local" ? undefined : hass.config?.time_zone;
  const time = new Intl.DateTimeFormat(profile.time_format==="system" ? undefined : lang, {
    timeZone,hour:"2-digit",minute:"2-digit",hourCycle:({"12":"h12","24":"h23"})[profile.time_format]
  });
  const date = new Intl.DateTimeFormat(profile.date_format==="system" ? undefined : lang, {
    timeZone,month:"short",day:"numeric"
  });
  const numericDate = new Intl.DateTimeFormat(lang,{timeZone,year:"numeric",month:"2-digit",day:"2-digit"});
  const day = t => {
    const order=profile.date_format;
    if (order==="custom" && profile.date_format_custom) {
      const n=Object.fromEntries(numericDate.formatToParts(t).map(p=>[p.type,p.value]));
      const month=date.formatToParts(t).find(p=>p.type==="month").value;
      const fields={YYYY:n.year,YY:n.year.slice(-2),MMM:month,MM:n.month,M:n.month.replace(/^0/,""),DD:n.day,D:n.day.replace(/^0/,"")};
      return profile.date_format_custom.replace(/YYYY|YY|MMM|MM|M|DD|D/g,k=>fields[k]);
    }
    if (!["DMY","MDY","YMD"].includes(order)) return date.format(t);
    const parts=Object.fromEntries(date.formatToParts(t).map(p=>[p.type,p.value]));
    return order==="DMY" ? parts.day+" "+parts.month : parts.month+" "+parts.day;
  };
  const numberLocale = ({comma_decimal:"en-US",decimal_comma:"de-DE",space_comma:"fr-FR",none:"en-US"})[profile.number_format];
  const number = new Intl.NumberFormat(numberLocale || (profile.number_format==="system" ? undefined : lang),
    {maximumFractionDigits:3,useGrouping:profile.number_format!=="none"});
  const relative = new Intl.RelativeTimeFormat(lang,{numeric:"always",style:"short"});
  return {
    number:v=>number.format(v),
    minute:t=>Number(time.formatToParts(t).find(p=>p.type==="minute")?.value)||0,
    label:t=>hours===24 ? time.format(t) : day(t),
    full:t=>day(t)+" "+time.format(t),
    age:ms=>{
      const unit=ms>=24*HOUR?"day":ms>=HOUR?"hour":ms>=60000?"minute":"second";
      return relative.format(-Math.floor(Math.max(0,ms)/({day:24*HOUR,hour:HOUR,minute:60000,second:1000})[unit]),unit);
    }
  };
}

if (!customElements.get("jelly-sensor-graph")) customElements.define("jelly-sensor-graph",
  class JellySensorGraph extends JellyCardBase {
    static minUnits = 4;
    static get cardTag() { return "jelly-sensor-graph"; }
    static get cardDomains() { return ["sensor"]; }
    static get editorSchema() {
      return cfg=>({
        schema:[
          {name:"entity",selector:{entity:{domain:["sensor"]}}},
          {name:"label",selector:{text:{}}},
          {name:"entity2",selector:{entity:{domain:["sensor"],exclude_entities:cfg.entity?[cfg.entity]:[]}}},
          ...(cfg.entity2 ? [{name:"label2",selector:{text:{}}}] : []),
          {name:"name",selector:{text:{}}},
          {name:"range",selector:{select:{mode:"dropdown",options:Object.keys(RANGES).map(value=>({
            value,label:value==="24h"?"24 hours":value[0]+" days"
          }))}}},
          {name:"summary",selector:{boolean:{}}}
        ],
        labels:{entity:"Sensor",label:"First label (optional)",entity2:"Second sensor (optional)",
          label2:"Second label (optional)",name:"Chart title (optional)",range:"Default range",
          summary:"Show minimum, average and maximum"},
        toForm:config=>({range:"3d",card_units:4,...config})
      });
    }

    afterLoad() {
      this.$title=this.qs(".title");
      this.$canvas=this.qs("canvas");
      this.$empty=this.qs(".empty-state");
      this.$readings=this.qs(".readings");
      this.$ranges=this.qs(".ranges");
      this.$ranges.replaceChildren();
      for (const [key,hours] of Object.entries(RANGES)) {
        const button=document.createElement("button");
        button.type="button";
        button.textContent=key;
        button.dataset.range=key;
        button.setAttribute("aria-label",hours===24?"24 hours":hours/24+" days");
        button.onclick=()=>{
          if (key===this._range) return;
          this._range=key;
          this.render();
        };
        this.$ranges.append(button);
      }
      this._key=null;
      clearInterval(this._timer);
      if (!this.isConnected) return;
      this._timer=setInterval(()=>{
        if (!this.isConnected || document.hidden || !this._ids) return;
        if (Date.now()-this._fetched>=299000) this._fetch();
        else this._headers();
      },60000);
    }

    disconnectedCallback() {
      clearInterval(this._timer);
      this._request=null;
      this._chart?.destroy();
      this._chart=null;
      super.disconnectedCallback();
    }

    render() {
      if (!this.hass || !this.$canvas || !this.config?.entity || !this.isConnected) return;
      const cfg=this.config;
      const preset=Object.hasOwn(RANGES,cfg.range)?cfg.range:"3d";
      if (preset!==this._preset) this._range=this._preset=preset;
      const ids=[cfg.entity,cfg.entity2].filter(Boolean);
      const connected=this.hass.connected!==false;
      const sources=JSON.stringify(ids);
      if (sources!==this._sources) {
        this._events=ids.map(()=>[]);
        this._sources=sources;
      }
      const key=JSON.stringify([ids,this._range,connected,this.isEditorPreview()]);
      const profile=JSON.stringify([this.hass.language,this.hass.locale,this.hass.config?.time_zone,this._range]);
      const live=ids.map(id=>this.stateObj(id));
      const configChanged=this._config!==cfg;
      this._config=cfg;
      if (this._profile!==profile) {
        this._profile=profile;
        try { this._fmt=formats(this.hass,RANGES[this._range]); }
        catch { this._fmt=formats({},RANGES[this._range]); }
        this._chart?.destroy();
        this._chart=null;
      } else if (key===this._key && !configChanged && live.every((e,i)=>e===this._live[i])) return;

      this._live=live;
      this._ids=ids;
      for (const button of this.$ranges.children)
        button.setAttribute("aria-pressed",String(button.dataset.range===this._range));
      if (this._key!==key) {
        this._key=key;
        this._history=ids.map(()=>[]);
        this._loading=false;
        this._request=null;
        this._fetch();
      }
      this._update();
    }

    async _fetch() {
      if (!this.hass || this.hass.connected===false || this.isEditorPreview()) return;
      const request=this._request={};
      this._loading=true;
      this._fetched=Date.now();
      const end=this._fetched;
      const start=end-RANGES[this._range]*HOUR;
      const history=await Promise.all(this._ids.map(id=>this._read(id,start,end)));
      if (this._request!==request || !this.isConnected) return;
      this._history=history;
      this._loading=false;
      this._update();
    }

    async _read(id,start,end) {
      const times={start_time:new Date(start).toISOString(),end_time:new Date(end).toISOString()};
      try {
        const rows=await this.hass.callWS({type:"history/history_during_period",...times,
          entity_ids:[id],minimal_response:true,no_attributes:true,significant_changes_only:false});
        if (rows?.[id]?.length) return historyPoints(rows[id]);
      } catch { /* REST can still be available. */ }
      try {
        const rows=await this.hass.callApi("GET","history/period/"+times.start_time+
          "?filter_entity_id="+encodeURIComponent(id)+"&end_time="+times.end_time+"&minimal_response&no_attributes");
        if (rows?.[0]?.length) return historyPoints(rows[0]);
      } catch { /* Try recorded statistics for this exact sensor. */ }
      try {
        const short=end-start<=24*HOUR;
        const rows=await this.hass.callWS({type:"recorder/statistics_during_period",...times,
          statistic_ids:[id],period:short?"5minute":"hour",types:["mean","state"]});
        return historyPoints(rows?.[id]||[],short?300000:HOUR);
      } catch { return []; }
    }

    _update() {
      const end=Date.now(), start=end-RANGES[this._range]*HOUR;
      this._series=this._ids.map((id,i)=>{
        const entity=this.stateObj(id);
        const value=numeric(entity?.state);
        const unit=entity?.attributes?.unit_of_measurement || "";
        const label=(i ? this.config.label2 : this.config.label) || entity?.attributes?.friendly_name || id;
        const history=this._history[i];
        const events=this._events[i];
        const stamp=timestamp(entity?.last_updated ?? entity?.last_changed);
        // Retain transitions seen between recorder refreshes, including disconnections.
        const prev=events.at(-1);
        if (!prev || value!==prev.y || (Number.isFinite(stamp) && stamp>prev.x)) {
          events.push({x:Number.isFinite(stamp)?Math.min(stamp,end):end,y:value});
        }
        const recorded=history.at(-1);
        while (events.length>1 && events[0].x<=Math.max(recorded?.x ?? 0,end-168*HOUR)) events.shift();
        const points=history.slice();
        for (const point of events) {
          if (point.x>(recorded?.x ?? -Infinity) &&
              (point.y!==points.at(-1)?.y || Number.isFinite(stamp))) points.push(point);
        }
        const result=series(points,start,end,RANGES[this._range]*2);
        // A state that HA confirms has held for the entire window can be
        // drawn without treating an outage or a lone new sample as a trend.
        const changed=timestamp(entity?.last_changed ?? entity?.last_updated);
        if (value!==null && changed<=start && points.every(p=>p.x<start || p.y===value) &&
            (recorded?.y===value || !history.length)) {
          result.plot=[{x:start,y:value},{x:end,y:value}];
          result.stats={min:value,average:value,max:value};
        } else if (!history.length && events.length===1) {
          result.plot=[];
          result.stats=null;
        }
        return {...result,value,unit,label,color:COLORS[i]};
      });
      this._headers();
      this._draw(start,end);
    }

    _headers() {
      if (!this._series) return;
      const fmt=this._fmt;
      this.$title.textContent=this.config.name || (this._series.length===1?this._series[0].label:"Sensor history");
      this.$title.title=this.$title.textContent;
      const items=this._series.map(s=>{
        const box=document.createElement("div");
        box.className="reading";
        box.style.setProperty("--series",s.color);
        const add=(cls,text)=>{
          const el=document.createElement("div");
          el.className=cls;
          el.textContent=text;
          box.append(el);
          return el;
        };
        const display=v=>[fmt.number(v),s.unit].filter(Boolean).join(" ");
        if (this._series.length>1 || s.label!==this.$title.textContent)
          add("sensor-name",s.label).title=s.label;
        box.toggleAttribute("data-offline",s.value===null);
        add("value",s.value===null?"Unavailable":display(s.value));
        if (s.value===null && s.last) {
          add("last","Last "+display(s.last.y)+" · "+fmt.age(Date.now()-s.last.x)).title=fmt.full(s.last.x);
        }
        if (this.config.summary && s.stats) {
          const {min,average,max}=s.stats;
          const rounded=Number(average.toFixed(Math.max(Math.abs(max),Math.abs(min))<1?3:1));
          add("summary","Min "+fmt.number(min)+" · Avg "+fmt.number(rounded)+" · Max "+fmt.number(max));
        }
        return box;
      });
      this.$readings.replaceChildren(...items);
      this.$canvas.setAttribute("aria-label",this.$title.textContent+" · "+this._range+" · "+
        items.map(item=>[...item.children].map(el=>el.textContent).join(" ")).join(", "));
    }

    _draw(start,end) {
      const available=this._series.filter(s=>s.plot.length);
      if (!available.length) {
        this._chart?.destroy();
        this._chart=null;
        this.$empty.textContent=this._loading?"Loading history…":"No sensor history available";
        return;
      }
      this.$empty.textContent="";
      const ctx=this.$canvas.getContext("2d");
      const datasets=available.map((s,i)=>({
        label:s.label,data:s.plot,yAxisID:i && available[0].unit!==s.unit?"y2":"y",
        borderColor:s.color,borderWidth:2,spanGaps:false,tension:0.35,cubicInterpolationMode:"monotone",
        fill:true,backgroundColor:({chart})=>{
          const gradient=ctx.createLinearGradient(0,0,0,chart.height||120);
          gradient.addColorStop(0,s.color+"36");
          gradient.addColorStop(1,s.color+"00");
          return gradient;
        },
        pointBackgroundColor:s.color,pointBorderWidth:0,
        pointRadius:({dataIndex:j})=>s.plot[j+1]?.y==null ? 3 : 0
      }));
      const ticks={color:"#a6adc8",font:{size:10,family:"Inter, sans-serif"},maxTicksLimit:4};
      const axis=i=>({
        position:i?"right":"left",grid:{color:"#6c70861c",display:!i},border:{display:false},
        ticks:{...ticks,color:datasets.length>1 && datasets[1].yAxisID==="y2"?available[i].color:ticks.color,
          callback:v=>this._fmt.number(v)}
      });
      const scales={
        x:{type:"linear",min:start,max:end,grid:{display:false},border:{display:false},
          afterBuildTicks:axis=>{
            const hours=RANGES[this._range];
            const narrow=axis.chart.width<360;
            const count=hours===24 ? (narrow?3:6) : (narrow && hours>72?2:Math.min(hours/24,5));
            const first=start+(end-start)/(2*count);
            const offset=hours===24 ? this._fmt.minute(first)*60000 + first%60000 : 0;
            axis.ticks=Array.from({length:count},(_,j)=>({value:first-offset+(end-start)*j/count}));
          },
          ticks:{...ticks,maxTicksLimit:6,maxRotation:0,callback:v=>this._fmt.label(v)}},
        y:axis(0)
      };
      if (datasets[1]?.yAxisID==="y2") scales.y2=axis(1);
      if (this._chart) {
        this._chart.data.datasets=datasets;
        this._chart.options.scales=scales;
        this._chart.update("none");
        return;
      }
      this._chart=new Chart(ctx,{type:"line",data:{datasets},options:{
        responsive:true,maintainAspectRatio:false,animation:false,events:[],scales,
        plugins:{legend:{display:false},tooltip:{enabled:false}},layout:{padding:{right:4}}
      }});
    }
  }
);
registerCard("jelly-sensor-graph","Jelly Sensor Graph","Compare numeric sensor readings over time");
