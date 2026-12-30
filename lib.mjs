// 冰箱管家共享逻辑：词表、保质期、模型输出解析、识别
import { loadModel, completion, VERBOSITY } from "@qvac/sdk";
import { resolve } from "node:path";
export const SHELF_DAYS={鸡蛋:21,牛奶:7,酸奶:10,奶油:14,果酱:90,西红柿:5,番茄:5,青菜:3,菠菜:3,生菜:5,鸡胸肉:2,鸡肉:2,猪肉:2,牛肉:3,肉:2,鱼:1,虾:1,豆腐:3,苹果:14,香蕉:5,橙子:14,米饭:2,面包:5,胡萝卜:14,土豆:30,洋葱:30,黄瓜:5,辣椒:7,茄子:5,西兰花:5,蘑菇:4,奶酪:30,黄油:60};
const EN_TO_CN={egg:"鸡蛋",eggs:"鸡蛋",milk:"牛奶",yogurt:"酸奶",yoghurt:"酸奶",cheese:"奶酪",butter:"黄油",cream:"奶油",jam:"果酱",jams:"果酱",tomato:"西红柿",tomatoes:"西红柿",lettuce:"生菜",spinach:"菠菜",greens:"青菜","leafy greens":"青菜",vegetables:"蔬菜",chicken:"鸡肉","chicken breast":"鸡胸肉",pork:"猪肉",beef:"牛肉",meat:"肉",fish:"鱼",shrimp:"虾",tofu:"豆腐",apple:"苹果",apples:"苹果",banana:"香蕉",orange:"橙子",rice:"米饭",bread:"面包",carrot:"胡萝卜",carrots:"胡萝卜",potato:"土豆",potatoes:"土豆",onion:"洋葱",cucumber:"黄瓜",pepper:"辣椒",peppers:"辣椒",eggplant:"茄子",broccoli:"西兰花",mushroom:"蘑菇",mushrooms:"蘑菇"};
// 注意：不要在提示词里给具体食材示例，小模型会把示例词当模板键输出（键值错位，见 RESULTS.md）
const PROMPT="This is a photo of a fridge or food. List every food ingredient you can identify. Output ONLY a JSON array of ingredient names in English. Do NOT output an object or dictionary. If there is no food, output []. No other text.";
// 在任意短语里扫词表（长词优先，避免 chicken breast 只命中 chicken）；返回英文词表词
const VOCAB=Object.keys(EN_TO_CN).sort((a,b)=>b.length-a.length);
function vocabHits(phrase){
  if(typeof phrase!=="string")return[];
  const s=phrase.toLowerCase().trim();
  if(EN_TO_CN[s])return[s];
  if(SHELF_DAYS[phrase.trim()])return[phrase.trim()];
  const hits=[];
  for(const w of VOCAB){
    if(new RegExp(`\\b${w.replace(/ /g,"\\s+")}\\b`).test(s))hits.push(w);
  }
  // 去掉已被长词覆盖的短词（如 chicken breast 命中后不再加 chicken）
  return hits.filter(w=>!hits.some(o=>o!==w&&o.includes(w)));
}
function collectStrings(v,out=[]){
  if(typeof v==="string")out.push(v);
  else if(Array.isArray(v))v.forEach(x=>collectStrings(x,out));
  else if(v&&typeof v==="object")Object.values(v).forEach(x=>collectStrings(x,out));
  return out;
}
export function parseIngredients(text){
  // 数组可能被截断未闭合（如 {"ingredients":["Milk",..."} 缺 ]），提取 [ 之后全部引号字符串扫词表
  const a=text.match(/\[([\s\S]*)/);
  if(a){
    const items=[...a[1].matchAll(/"([^"]+)"/g)].map(m=>m[1]);
    if(items.length)return[...new Set(items.flatMap(x=>vocabHits(x)))];
    if(a[1].includes("]"))return[];
  }
  const o=text.match(/\{[\s\S]*\}/);
  if(o){
    // 用正则提取全部键值对，不用 JSON.parse：模型常输出重复键，parse 会把先出现的吞掉
    const pairs=[...o[0].matchAll(/"([^"]+)"\s*:\s*"([^"]*)"/g)];
    if(pairs.length){
      // 键和值都扫词表：正常时键是食材、值是描述（值命中 ⊆ 键命中）；
      // 键值错位时键是模板类别词、值才是真实食材（值命中多且与键不重合），此时以值为准，丢弃键的误报
      const keyHits=[...new Set(pairs.flatMap(p=>vocabHits(p[1])))];
      const valHits=[...new Set(pairs.flatMap(p=>vocabHits(p[2])))];
      const valOnly=valHits.filter(w=>!keyHits.includes(w));
      if(valHits.length&&(!keyHits.length||(valOnly.length>=2&&valHits.length>keyHits.length)))
        return valHits;
      return[...new Set([...keyHits,...valHits])];
    }
    try{const obj=JSON.parse(o[0]);
      if(obj&&typeof obj==="object")
        return[...new Set(collectStrings(obj).flatMap(v=>vocabHits(v)))];
    }catch{return null;}
  }
  return null;
}
export async function loadVisionModel(){
  return loadModel({modelSrc:resolve("./models/model.gguf"),modelType:"llamacpp-completion",
    modelConfig:{projectionModelSrc:resolve("./models/mmproj.gguf"),device:"cpu",ctx_size:4096,
    "image-min-tokens":64,"image-max-tokens":16384,"image-max-megapixels":1000,
    image_tile_mode:"disabled",verbosity:VERBOSITY.ERROR}});
}
export async function recognizeImage(modelId,imagePath){
  const t=Date.now();
  const run=completion({modelId,history:[{role:"user",content:[{type:"media",path:resolve(imagePath)},{type:"text",text:PROMPT}]}],
    stream:true,generationParams:{temp:0,repeat_penalty:1,predict:512,reasoning_budget:0}});
  let text=""; for await(const e of run.events) if(e.type==="contentDelta") text+=e.text;
  const names=parseIngredients(text);
  let cn=[...new Set((names??[]).map(n=>EN_TO_CN[n.toLowerCase()]??(SHELF_DAYS[n]?n:null)).filter(Boolean))];
  if(cn.includes("鸡胸肉"))cn=cn.filter(n=>n!=="鸡肉");
  const ingredients=cn.map(name=>({name,shelfDays:SHELF_DAYS[name]??5,pendingConfirm:true}))
    .sort((a,b)=>a.shelfDays-b.shelfDays).map((it,i)=>({...it,eatOrder:i+1}));
  return {ingredients,rawOutput:text.trim(),inferSeconds:+((Date.now()-t)/1000).toFixed(1),
    note:"本地推理，照片未上传；识别结果待人工确认，保质期为估算"};
}
