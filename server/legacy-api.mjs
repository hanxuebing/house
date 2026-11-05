import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'public');
const ACTIONS=['assist','exchange','obstruct'];
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const clamp=v=>Math.max(0,Math.min(1,Number(v)||0));
export function createServer({fetchImpl=globalThis.fetch,timeoutMs=6000,maxInFlight=32,rateLimit=30}={}){
  let active=0;const buckets=new Map();
  const json=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
  return http.createServer(async(req,res)=>{
    let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}catch{return json(res,400,{error:'地址格式不正确。'});}
    if(pathname==='/api/health')return json(res,200,{ok:true,model:'typesafe/jev-latest',keyStorage:'none'});
    if(pathname==='/api/decision'){
      if(req.method!=='POST')return json(res,405,{error:'请使用POST。'});
      if(req.headers.origin){try{if(new URL(req.headers.origin).host!==req.headers.host)return json(res,403,{error:'请求来源不匹配。'});}catch{return json(res,403,{error:'请求来源不匹配。'});}}
      let key=String(req.headers['x-smartbrain-key']||'').trim();
      if(key.length<8||key.length>2048||/[\r\n]/.test(key))return json(res,401,{error:'请填写有效的智脑Key。'});
      let size=0,body;const chunks=[];
      try{for await(const part of req){size+=part.length;if(size>32768)return json(res,413,{error:'本次场景信息过长。'});chunks.push(part);}body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return json(res,400,{error:'请求数据不完整。'});}
      if(!body||typeof body!=='object'||Array.isArray(body))return json(res,400,{error:'本次行动格式不正确。'});
      const question=body.questions?.reaction;
      const ids=Object.keys(question?.criteria||{});
      if(typeof body.requestId!=='string'||body.requestId.length>100||!body.state||typeof body.state!=='object'||Array.isArray(body.state)||question?.type!=='choice'||typeof question.instructions!=='string'||question.instructions.length>1600||ids.length!==3||!ACTIONS.every(k=>ids.includes(k))||!Object.values(question.criteria).every(s=>typeof s==='string'&&s.length<900))return json(res,400,{error:'本次行动格式不正确。'});
      const now=Date.now(),digest=createHash('sha256').update(key).digest('hex');
      for(const[k,b]of buckets)if(now-b.start>60000)buckets.delete(k);
      if(buckets.size>10000)return json(res,503,{error:'服务繁忙，先使用演示回应。'});
      const bucket=buckets.get(digest)||{start:now,count:0};
      if(bucket.count>=rateLimit){res.setHeader('Retry-After','10');return json(res,429,{error:'本次会话调用较频繁，请稍后再试。'});}
      if(active>=maxInFlight)return json(res,503,{error:'服务繁忙，先使用演示回应。'});
      bucket.count++;buckets.set(digest,bucket);active++;
      const started=performance.now();
      try{
        const upstream=await fetchImpl('https://api.360.cn/v1/systemone',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:'typesafe/jev-latest',state:body.state,questions:{reaction:question}}),signal:AbortSignal.timeout(timeoutMs)});
        if(!upstream.ok){const status=[401,403,429].includes(upstream.status)?upstream.status:502;return json(res,status,{error:status===401||status===403?'Key无效、余额不足或没有此模型权限。':status===429?'智脑暂时限流，已保留当前进度。':'智脑服务暂时不可用，先使用演示回应。'});}
        const data=await upstream.json(),answer=data.answers?.reaction;
        if(answer?.type!=='choice'||!ACTIONS.includes(answer.choice))return json(res,502,{error:'模型没有返回可执行的行动，已保留当前进度。'});
        return json(res,200,{requestId:body.requestId,reaction:answer.choice,confidence:clamp(answer.confidence),probabilities:Object.fromEntries(ACTIONS.map(a=>[a,clamp(answer.probabilities?.[a])])),model:/^jev-[\w.-]+$/.test(data.model||'')?data.model:'jev',usage:{input_tokens:Math.max(0,Number(data.usage?.input_tokens)||0),output_tokens:Math.max(0,Number(data.usage?.output_tokens)||0)},elapsedMs:Math.round(performance.now()-started)});
      }catch(error){return json(res,error.name==='TimeoutError'||error.name==='AbortError'?504:502,{error:'本次连接未完成，先使用演示回应。'});}
      finally{active--;key='';}
    }
    if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'不支持的请求方式。'});
    const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(root+path.sep))return json(res,403,{error:'不能访问该文件。'});
    fs.stat(file,(error,stat)=>{if(error||!stat.isFile()){res.writeHead(404).end('Not found');return;}res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});if(req.method==='HEAD')res.end();else fs.createReadStream(file).pipe(res);});
  });
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const server=createServer(),port=Number(process.env.PORT||4176);
  server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'端口已被使用，请用PORT指定其他端口。':'本地服务未能启动。');process.exitCode=1;});
  server.listen(port,'127.0.0.1',()=>console.log('第17街区：http://127.0.0.1:'+port));
  process.on('SIGINT',()=>server.close(()=>process.exit(0)));
}
