// 冰箱管家本地服务：页面 + 本地识别接口。照片只在本机处理，不上传任何服务器。
// 用法: node server.mjs  然后打开 http://127.0.0.1:8787
import { createServer } from "node:http";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadVisionModel, recognizeImage } from "./lib.mjs";
const PORT=8787;
console.log("加载 VisionPsy2 本地模型…");
const t0=Date.now(); const modelId=await loadVisionModel();
console.log(`模型就绪（${((Date.now()-t0)/1000).toFixed(1)}s），打开 http://127.0.0.1:${PORT}`);
let busy=false;
createServer(async(req,res)=>{
  const send=(code,type,body)=>{res.writeHead(code,{"Content-Type":type});res.end(body);};
  try{
    if(req.method==="GET"&&(req.url==="/"||req.url==="/index.html"))
      return send(200,"text/html; charset=utf-8",await readFile("index.html"));
    if(req.method==="GET"&&req.url==="/fridge-test.jpg")
      return send(200,"image/jpeg",await readFile("fridge-test.jpg"));
    if(req.method==="GET"&&req.url==="/api/health")
      return send(200,"application/json",JSON.stringify({ok:true,busy}));
    if(req.method==="POST"&&req.url==="/api/recognize"){
      if(busy) return send(429,"application/json",JSON.stringify({error:"正在识别上一张，稍等"}));
      let body=""; for await(const c of req){body+=c; if(body.length>20e6) throw new Error("图片太大");}
      const {imageBase64}=JSON.parse(body);
      if(!imageBase64) return send(400,"application/json",JSON.stringify({error:"缺少 imageBase64"}));
      const tmp=join(tmpdir(),`fridge-${Date.now()}.jpg`);
      await writeFile(tmp,Buffer.from(imageBase64,"base64"));
      busy=true;
      try{ const r=await recognizeImage(modelId,tmp);
        return send(200,"application/json",JSON.stringify(r));
      } finally { busy=false; await unlink(tmp).catch(()=>{}); }
    }
    send(404,"text/plain","not found");
  }catch(e){ send(500,"application/json",JSON.stringify({error:String(e.message||e)})); }
}).listen(PORT,"127.0.0.1");
