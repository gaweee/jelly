// The editor works directly on serializable config. Child widgets own their
// editors, so adding a Jelly widget doesn't require another schema here.
const node=(tag, text)=>{
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  return el;
};
const button=(name,fn,disabled=false)=>{
  const el=node("button",name);
  el.type="button"; el.disabled=disabled; el.onclick=fn;
  return el;
};
function field(label,value,change,options={}){
  const el=node("label",label);
  const input=node(options.choices?"select":"input");
  if(options.choices) {
    for(const item of options.choices) {
      const [v,title]=Array.isArray(item)?item:[item,item];
      input.add(new Option(title,String(v)));
    }
  } else {
    input.type=options.type||"text";
    if(options.min!=null)input.min=options.min;
    if(options.max!=null)input.max=options.max;
    if(options.pattern){input.pattern=options.pattern;input.required=true;}
  }
  if(options.type==="checkbox")input.checked=!!value;
  else input.value=value??"";
  input.onchange=()=>{
    if(!input.reportValidity())return;
    change(options.type==="checkbox"?input.checked:options.type==="number"?input.valueAsNumber:input.value);
  };
  el.append(input);return el;
}
const select=(label,value,choices,change)=>field(label,value,change,{choices});
const toggle=(label,value,change)=>field(label,value,change,{type:"checkbox"});
function replace(items,index,value) {
  return items.map((item,i)=>i===index?value:item);
}
function move(items,from,by){
  const arr=items.slice();
  arr.splice(from+by,0,arr.splice(from,1)[0]);return arr;
}
const initialSection=()=>({kind:"main",columns:4,cards:[]});
const initialLayout=()=>({type:"custom:jelly-layout-card",preset:"grid",sections:[initialSection()]});
const nameOf=cfg=>cfg.name||cfg.title||cfg.type?.replace(/^custom:jelly-|\-card$/g,"");
const displayStyle=`
:host{display:block;color:var(--primary-text-color);font-size:14px}
section,details{padding:12px;border:1px solid var(--divider-color,#8886);border-radius:12px;margin:12px 0}
div{display:flex;gap:8px;align-items:end;flex-wrap:wrap;margin:8px 0}
label{display:grid;gap:6px;flex:1;min-width:96px}
input,button,select{box-sizing:border-box;font:inherit;border:1px solid var(--divider-color,#8888);
  background:var(--card-background-color,#282833);color:inherit;border-radius:8px;padding:8px;min-width:0;min-height:40px}
input:not([type=checkbox]),select{width:100%}
input[type=checkbox]{margin:0;width:22px}
button,summary{cursor:pointer} button:disabled{opacity:.45;cursor:default}
button:hover:not(:disabled),button[aria-pressed=true]{color:var(--primary-color);border-color:currentColor}
summary{font-weight:600}p{line-height:1.45}
.preview{display:grid;height:160px;gap:2px;align-items:stretch;background:var(--divider-color,#8884);border-radius:8px}
.preview button{padding:2px;min-height:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
`;

class LayoutEditor extends HTMLElement {
  constructor(){super();this.attachShadow({mode:"open"});this.section=0;this.tile=0;this.revision=0}
  set hass(h){this._hass=h;if(this.child)this.child.hass=h}
  get hass(){return this._hass}
  setConfig(config){
    // HA echoes the previous event on save. Preserve the focused child editor.
    if(this.config && JSON.stringify(this.config)===JSON.stringify(config))return;
    this.config=structuredClone(config);this.draw();
  }
  commit(config,redraw=true){
    this.config=config;
    if(redraw)this.draw();
    this.dispatchEvent(new CustomEvent("config-changed",{bubbles:true,composed:true,detail:{config:structuredClone(config)}}));
  }
  current(){return this.config}
  save(layout, redraw=true){this.commit(layout,redraw)}
  draw(){
    this.child=null;
    this.revision++;
    const root=this.shadowRoot;
    root.replaceChildren(node("style",displayStyle));
    if(this.pages)this.pageFields(root);
    const layout=this.current();
    if(!layout)return;
    if(!layout.sections){
      this.tiles(root,layout.cards.map(card=>({card})),cards=>this.save({...this.current(),cards:cards.map(t=>t.card)}),null);
      return;
    }
    const sections=layout.sections;
    this.section=Math.max(0,Math.min(this.section,sections.length-1));
    const i=this.section;
    const section=sections[i];
    const update=patch=>this.save({...layout,sections:replace(sections,i,{...section,...patch})});
    const row=node("div");
    row.append(select("Layout",layout.preset||"grid",[["grid","Free grid"],["split","Four rows"],["utility","Utility strip"]],
      value=>this.save({...layout,preset:value})));
    if(section)row.append(select("Section",i,sections.map((s,j)=>[j,s.kind]),value=>{
      this.section=+value;this.tile=0;this.draw();
    }));
    const available=["main","scenes","utility"].filter(k=>!sections.some(s=>s.kind===k));
    for(const kind of available)row.append(button("+ "+kind,()=>{
      this.section=sections.length;this.tile=0;
      this.save({...layout,sections:[...sections,{...initialSection(),kind}]});
    }));
    root.append(row);
    if(!section)return;
    const controls=node("div");
    controls.append(select("Columns",section.columns||4,[1,2,3,4,5,6],value=>update({columns:+value})));
    if(layout.preset==="utility" && section.kind==="main")controls.append(toggle("Paired rows",section.layout==="paired",
      enabled=>update({layout:enabled?"paired":undefined})));
    if(!section.cards.length && sections.length>1)controls.append(button("Remove empty section",()=>{
      this.section=0;this.save({...layout,sections:sections.filter((_,j)=>j!==i)});
    }));
    root.append(controls);
    this.tiles(root,section.cards,cards=>update({cards}),section);
  }
  tiles(root,tiles,save,section){
    const choices=(window.customCards||[]).filter(c=>c.type.startsWith("jelly-") &&
      !["jelly-pages-card","jelly-layout-card"].includes(c.type) && customElements.get(c.type)?.getConfigElement)
      .map(c=>[c.type,c.name]).sort((a,b)=>a[1].localeCompare(b[1]));
    this.tile=Math.max(0,Math.min(this.tile,tiles.length-1));
    const i=this.tile, tile=tiles[i];
    const bar=node("div");
    if(tile)bar.append(select("Widget",i,tiles.map((t,j)=>[j,(j+1)+" · "+nameOf(t.card)]),v=>{
      this.tile=+v;this.draw();
    }));
    if(choices.length && (section || !tile)){
      const add=select("Add widget","",[["","Choose…"],...choices],async tag=>{
        if(!tag)return;
        const revision=this.revision;
        try{
          const ctor=customElements.get(tag);
          const stub=await ctor.getStubConfig?.(this.hass||{states:{}},[],[]);
          if(revision!==this.revision)return;
          const card={...stub,type:"custom:"+tag};
          this.tile=tiles.length;
          const placement=section?this.nextSpace(tiles,section):{};
          save([...tiles,{card,...placement}]);
        }catch(err){root.append(node("p",err.message))}
      });
      bar.append(add);
    }
    root.append(bar);
    if(!tile)return;
    const row=node("div");
    const reorder=by=>{this.tile+=by;save(move(tiles,i,by))};
    row.append(button("Earlier",()=>reorder(-1),!i),button("Later",()=>reorder(1),i===tiles.length-1),
      button("Remove widget",()=>save(tiles.filter((_,j)=>j!==i))));
    root.append(row);
    if(section)this.position(root,tiles,section,save);
    const box=node("section");root.append(box);
    this.nested(box,tile.card,card=>{
      // Keep the nested editor focused while the surrounding controls retain
      // references to this editor's own (cloned) working copy.
      tile.card=structuredClone(card);
      if(!section)this.current().cards[i]=tile.card;
      this.commit(this.config,false);
    });
  }
  rowCount(s){
    if(s.kind!=="main")return 1;
    if(this.current().preset==="split")return 4;
    if(this.current().preset==="utility" && s.layout==="paired")return 3;
    return 48;
  }
  nextSpace(tiles,s){
    const columns=s.columns||4,rows=this.rowCount(s);
    const step=rows===48?12:1;
    for(let y=1;y<=rows;y+=step)for(let x=1;x<=columns;x++){
      const taken=tiles.some(tile=>{
        const [cx,ex=cx+1]=String(tile.column||1).split("/").map(Number);
        const [cy,ey=cy+1]=String(tile.row||1).split("/").map(Number);
        return x>=cx && x<ex && y<ey && y+step>cy;
      });
      if(!taken)return {column:String(x),row:step===1?String(y):y+" / "+(y+step)};
    }
    throw new Error("No free cell. Resize a widget or add a section.");
  }
  position(root,tiles,section,save){
    const columns=section.columns||4, rows=this.rowCount(section);
    const preview=node("div");preview.className="preview";
    preview.style.gridTemplateColumns="repeat("+columns+",minmax(0,1fr))";
    preview.style.gridTemplateRows="repeat("+rows+",minmax(0,1fr))";
    const i=this.tile,tile=tiles[i];
    tiles.forEach((t,j)=>{
      const selectTile=button(nameOf(t.card),()=>{this.tile=j;this.draw()});
      selectTile.style.gridColumn=t.column||"auto";selectTile.style.gridRow=t.row||"auto";
      selectTile.setAttribute("aria-pressed",String(i===j));
      preview.append(selectTile);
    });
    root.append(preview);
    const row=node("div");
    for(const [key,title,count] of [["column","Column",columns],["row","Row",rows]]){
      if(count===1)continue;
      const [start,end]=String(tile[key]||1).split("/").map(Number);
      const span=(end-start)||1;
      const choices=n=>Array.from({length:Math.max(1,n)},(_,j)=>j+1);
      const set=(pos,len)=>save(replace(tiles,i,{...tile,[key]:len===1?String(pos):pos+" / "+(pos+len)}));
      row.append(select(title,start,choices(count-span+1),v=>set(+v,span)),
        select(title+" span",span,choices(count-start+1),v=>set(start,+v)));
    }
    root.append(row);
  }
  async nested(box,card,change){
    const revision=this.revision;
    try {
      const tag=card.type.replace(/^custom:/,"");
      const editor=await customElements.get(tag)?.getConfigElement?.();
      if(revision!==this.revision)return;
      if(!editor)throw Error("This widget has no visual editor.");
      this.child=editor;editor.hass=this.hass;editor.setConfig(structuredClone(card));
      editor.addEventListener("config-changed",e=>{
        e.stopPropagation();
        if(revision===this.revision && e.detail?.config)change(e.detail.config);
      });
      box.append(editor);
    }catch(err){box.append(node("p",err.message))}
  }
}

class PagesEditor extends LayoutEditor {
  get pages(){return true}
  current(){return this.config.floors?.[this.id]}
  save(layout,redraw=true){
    this.commit({...this.config,floors:{...this.config.floors,[this.id]:layout}},redraw);
  }
  pageFields(root){
    const cfg=this.config;
    const floors=cfg.floors||{};
    const visible=cfg.visible_floors||Object.keys(floors);
    if(!floors[this.id])this.id=visible[0]||Object.keys(floors)[0];
    const id=this.id, index=visible.indexOf(id);
    const page=floors[id];
    const row=node("div");
    const choose=value=>{this.id=value;this.tile=0;this.section=0};
    if(page)row.append(select("Page",id,Object.keys(floors).map(p=>[p,(floors[p].title||p)+(visible.includes(p)?"":" (hidden)")]),v=>{
      choose(v);this.draw();
    }));
    const create=single=>{
      let n=Object.keys(floors).length+1;
      while(floors["page-"+n])n++;
      const key="page-"+n;
      choose(key);
      const layout=single?{type:"grid",columns:1,square:false,cards:[]}:initialLayout();
      this.commit({...cfg,visible_floors:[...visible,key],floors:{...floors,[key]:{...layout,title:"Page "+n}}});
    };
    row.append(button("+ Layout page",()=>create(false)),button("+ Single widget",()=>create(true)));
    root.append(row);
    if(!page)return;
    const form=node("div");
    const rename=value=>{
      if(value===id)return;
      if(Object.hasOwn(floors,value)||value==="constructor"){this.draw();root.append(node("p","Choose another unique path."));return}
      choose(value);
      const updated={...floors,[value]:page};delete updated[id];
      this.commit({...cfg,floors:updated,visible_floors:visible.map(p=>p===id?value:p),page:cfg.page===id?value:cfg.page});
    };
    form.append(field("Title",page.title||"",v=>this.save({...page,title:v})),
      field("Path",id,rename,{pattern:"[a-z0-9][a-z0-9_\\-]*"}));
    root.append(form);
    const controls=node("div");
    const reorder=by=>this.commit({...cfg,visible_floors:move(visible,index,by)});
    controls.append(button("Earlier page",()=>reorder(-1),index<1),
      button("Later page",()=>reorder(1),index<0||index===visible.length-1),
      button(index<0?"Show":"Hide",()=>this.commit({...cfg,visible_floors:index<0?[...visible,id]:visible.filter(p=>p!==id)}),
        index>=0&&visible.length===1));
    if(!(page.cards?.length||page.sections?.some(s=>s.cards.length)))controls.append(button("Remove empty page",()=>{
      const updated={...floors};delete updated[id];
      this.commit({...cfg,floors:updated,visible_floors:visible.filter(p=>p!==id)});
    },index>=0&&visible.length===1));
    root.append(controls);
    const display=node("div");
    for(const [key,title] of [["show_tabs","Show tabs"],["floor_sleep","Sleep hidden pages"],["panel_motion","Panel motion"]])
      display.append(toggle(title,cfg[key],v=>this.commit({...cfg,[key]:v})));
    root.append(display);
    if(cfg.type==="custom:jelly-pages-card"){
      const nav=node("div");
      nav.append(select("Start page",visible.includes(cfg.page)?cfg.page:visible[0],visible,v=>this.commit({...cfg,page:v})),
        toggle("Sync URL for panel views",cfg.sync_url,v=>this.commit({...cfg,sync_url:v})));
      root.append(nav);
    }
    const optional=node("details");
    optional.append(node("summary","Optional wall panel directory"));
    const contacts=cfg.contacts||[];
    for(const key of ["panel_identity_key","panel_user_agent","panel_package"])
      optional.append(field(key.replaceAll("_"," "),cfg[key]||"",value=>this.commit({...cfg,[key]:value})));
    contacts.forEach((contact,j)=>{
      const line=node("div");
      for(const key of ["name","extension","icon"])line.append(field(key,contact[key],value=>
        this.commit({...cfg,contacts:replace(contacts,j,{...contact,[key]:value})}),key==="extension"?{pattern:"[0-9]{1,15}"}:{}));
      line.append(button("Remove",()=>this.commit({...cfg,contacts:contacts.filter((_,i)=>i!==j)})));
      optional.append(line);
    });
    optional.append(button("Add contact",()=>this.commit({...cfg,contacts:[...contacts,{name:"",extension:""}]})));
    optional.open=!!this.directory;
    optional.ontoggle=()=>{if(optional.isConnected)this.directory=optional.open};
    root.append(optional);
  }
}

for(const [tag,editor] of [["jelly-layout-editor",LayoutEditor],["jelly-pages-editor",PagesEditor]])
  if(!customElements.get(tag))customElements.define(tag,editor);
