// 冰箱管家共享逻辑：词表、保质期、模型输出解析、识别
import { loadModel, completion, VERBOSITY } from "@qvac/sdk";
import { resolve } from "node:path";
export const SHELF_DAYS={鸡蛋:21,牛奶:7,酸奶:10,西红柿:5,番茄:5,青菜:3,菠菜:3,生菜:5,鸡胸肉:2,鸡肉:2,猪肉:2,牛肉:3,鱼:1,虾:1,豆腐:3,苹果:14,香蕉:5,橙子:14,米饭:2,面包:5,胡萝卜:14,土豆:30,洋葱:30,黄瓜:5,辣椒:7,茄子:5,西兰花:5,蘑菇:4,奶酪:30,黄油:60};
const EN_TO_CN={egg:"鸡蛋",eggs:"鸡蛋",milk:"牛奶",yogurt:"酸奶",cheese:"奶酪",butter:"黄油",tomato:"西红柿",tomatoes:"西红柿",lettuce:"生菜",spinach:"菠菜",greens:"青菜","leafy greens":"青菜",vegetables:"蔬菜",chicken:"鸡肉","chicken breast":"鸡胸肉",pork:"猪肉",beef:"牛肉",fish:"鱼",shrimp:"虾",tofu:"豆腐",apple:"苹果",apples:"苹果",banana:"香蕉",orange:"橙子",rice:"米饭",bread:"面包",carrot:"胡萝卜",carrots:"胡萝卜",potato:"土豆",potatoes:"土豆",onion:"洋葱",cucumber:"黄瓜",pepper:"辣椒",peppers:"辣椒",eggplant:"茄子",broccoli:"西兰花",mushroom:"蘑菇",mushrooms:"蘑菇"};
const PROMPT="This is a photo of a fridge or food. List every food ingredient you can identify. Output ONLY a JSON array of ingredient names in English, for example [\"eggs\",\"milk\",\"tomatoes\"]. If there is no food, output []. No other text.";
export function parseIngredients(text){
  const a=text.match(/\[[\s\S]*?\]/);
  if(a){try{const arr=JSON.parse(a[0]);if(Array.isArray(arr))return[...new Set(arr.filter(x=>typeof x==="string"&&x.trim()).map(x=>x.trim()))];}catch{}}
  const o=text.match(/\{[\s\S]*\}/);
  if(o){try{const obj=JSON.parse(o[0]);if(obj&&typeof obj==="object")return[...new Set(Object.keys(obj).map(k=>k.trim()))];}catch{return null;}}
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
  const cn=[...new Set((names??[]).map(n=>EN_TO_CN[n.toLowerCase()]??(SHELF_DAYS[n]?n:null)).filter(Boolean))];
  const ingredients=cn.map(name=>({name,shelfDays:SHELF_DAYS[name]??5,pendingConfirm:true}))
    .sort((a,b)=>a.shelfDays-b.shelfDays).map((it,i)=>({...it,eatOrder:i+1}));
  return {ingredients,rawOutput:text.trim(),inferSeconds:+((Date.now()-t)/1000).toFixed(1),
    note:"本地推理，照片未上传；识别结果待人工确认，保质期为估算"};
}
