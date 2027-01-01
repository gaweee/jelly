import { build } from "esbuild";
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import * as assets from "../src/generated/inline-assets.js";
const tags = Object.keys(assets.JELLY_CARD_ASSETS);
const entry = await readFile("src/jelly.js","utf8");
const imports = Array.from(entry.matchAll(/import "\.\/cards\/(jelly-[\w-]+)\.js"/g),m=>m[1]).sort();
if (tags.length===0 || JSON.stringify(tags)!==JSON.stringify(imports)) throw Error("Card entry points and templates differ");
const notices = await readFile("THIRD-PARTY.md","utf8");
const options = { banner:{js:"/*!\n"+notices+"\n*/"}, bundle:true, minify:true, format:"esm", target:"es2020", legalComments:"inline" };
await mkdir("dist/cards",{recursive:true});
await build({...options, entryPoints:["src/jelly.js"], outfile:"dist/jelly.js"});
await copyFile("dist/jelly.js","jelly.js");
for(const tag of tags){
  // Inline only the selected template and style. Weather artwork belongs to Weather.
  const scoped={...assets,JELLY_CARD_ASSETS:{[tag]:assets.JELLY_CARD_ASSETS[tag]}};
  if(tag!=="jelly-weather-card") delete scoped.JELLY_WEATHER_ICONS;
  const contents=Object.entries(scoped).map(([key,value])=>"export const "+key+"="+JSON.stringify(value)+";").join("\n");
  await build({...options,entryPoints:["src/cards/"+tag+".js"],outfile:"dist/cards/"+tag+".js",
    plugins:[{name:"card-assets",setup(ctx){
      ctx.onLoad({filter:/inline-assets\.js$/},()=>({contents,loader:"js"}));
    }}]});
}
// Existing standalone resource URLs must still work without another install.
await copyFile("dist/cards/jelly-toggle-card.js","dist/cards/jelly-generic-card.js");
await build({...options,entryPoints:["src/legacy/hvac.js"],outfile:"dist/cards/jelly-hvac-card.js"});
await build({...options,entryPoints:["src/legacy/placeholder.js"],outfile:"dist/cards/jelly-placeholder-card.js"});
await writeFile("dist/cards/index.json",JSON.stringify(tags,null,2)+"\n");
console.log("Built Jelly and",tags.length,"standalone cards");
