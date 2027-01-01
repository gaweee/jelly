// Keep the dashboard self-contained. No upload service or credentials required.
export function imageEditor(editor) {
  const picker = document.createElement("div");
  picker.style.cssText="display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin:14px 0";
  picker.innerHTML=`<img hidden alt="Selected image" style="width:70px;height:70px;object-fit:contain">
    <input type="file" hidden accept="image/png,image/jpeg,image/webp">
    <button type="button">Choose image</button><button type="button">Remove image</button>
    <small role="status" style="flex-basis:100%"></small>`;
  const img=picker.querySelector("img"),file=picker.querySelector("input");
  const [choose,remove]=picker.querySelectorAll("button"),note=picker.querySelector("small");
  for (const button of [choose,remove]) button.style.cssText="border:1px solid var(--divider-color);border-radius:12px;padding:10px;background:var(--secondary-background-color);color:var(--primary-text-color);cursor:pointer";
  const set=editor.setConfig.bind(editor);
  let config={},generation=0;
  const sync=cfg=>{
    config={...cfg};
    const url=cfg.image || "";
    img.hidden=!url;
    img.onerror=()=>{img.hidden=true;note.textContent="Image unavailable. The card will use an icon.";};
    if (url && img.getAttribute("src")!==url) img.src=url;
    if (!url) img.removeAttribute("src");
    remove.hidden=!url;
    note.textContent="PNG, JPEG or WebP. A small copy is stored in the dashboard.";
  };
  editor.setConfig=cfg=>{set(cfg);sync(cfg);if (!picker.parentNode) editor.append(picker);};
  editor.addEventListener("config-changed",e=>sync(e.detail.config));
  const save=url=>{
    const next={...config};
    if (url) next.image=url;
    else delete next.image;
    editor.setConfig(next);
    editor.dispatchEvent(new CustomEvent("config-changed",{detail:{config:next},bubbles:true,composed:true}));
  };
  choose.onclick=()=>file.click();
  remove.onclick=()=>{generation++;save(null);};
  file.onchange=async()=>{
    const source=file.files[0],token=++generation;
    file.value="";
    if (!source) return;
    try {
      if (!["image/png","image/jpeg","image/webp"].includes(source.type) || source.size>10000000) throw Error();
      const bitmap=await createImageBitmap(source);
      const canvas=document.createElement("canvas");
      const scale=Math.min(1,480/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      const url=canvas.toDataURL("image/webp",0.84);
      if (url.length>180000) throw Error();
      if (token===generation && editor.isConnected) save(url);
    } catch { note.textContent="Choose a smaller PNG, JPEG or WebP image (up to 10 MB)."; }
  };
  return editor;
}

// Keep old image URLs editable without exposing an embedded file in the text field.
export function imageSchema(schema,labels) {
  return {schema:[...schema,{name:"image_path",selector:{text:{}}}],
    labels:{...labels,image_path:"Image URL or local path (optional)"},
    toForm(cfg) {
      const {image,...data}=cfg;
      if (image && !image.startsWith("data:")) data.image_path=image;
      return data;
    },
    fromForm(cfg,data) {
      const next={...cfg,...data};
      for (const {name} of schema) if (data[name]===undefined) delete next[name];
      if (data.image_path?.trim()) next.image=data.image_path.trim();
      else if (!cfg.image?.startsWith("data:")) delete next.image;
      delete next.image_path;
      return next;
    }};
}

export function showImage(img,url) {
  if ((img.getAttribute("src") || "")===url) return;
  img.hidden=true;
  img.onload=()=>{img.hidden=false;};
  img.onerror=()=>{img.hidden=true;};
  if (url) img.src=url;
  else img.removeAttribute("src");
}
