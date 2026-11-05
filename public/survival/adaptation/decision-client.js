const REACTIONS=['assist','exchange','obstruct'];

/** One stateless optional request. No Key or error body enters game state. */
export async function requestReaction({key='',requestId,payload,localReaction,signal,isCurrent=()=>true,fetchImpl=globalThis.fetch,timeoutMs=7500}){
 const cancelled=()=>({cancelled:true});
 if(signal?.aborted||!isCurrent())return cancelled();
 if(!key)return{reaction:localReaction,source:'local'};
 const controller=new AbortController();let timer,abort;
 const stop=new Promise(resolve=>{
  timer=setTimeout(()=>{controller.abort();resolve({reaction:localReaction,source:'fallback'});},Math.max(1,timeoutMs));
  abort=()=>{controller.abort();resolve(cancelled());};signal?.addEventListener('abort',abort,{once:true});
 });
 const request=(async()=>{
  try{
   const response=await fetchImpl('/api/decision',{method:'POST',headers:{'Content-Type':'application/json','X-Smartbrain-Key':key},body:JSON.stringify(payload),signal:controller.signal});
   if(!response.ok)throw Error('unavailable');const answer=await response.json();
   if(answer?.requestId!==requestId||!REACTIONS.includes(answer.reaction))throw Error('invalid response');
   return{reaction:answer.reaction,source:'jev'};
  }catch{return signal?.aborted?cancelled():{reaction:localReaction,source:'fallback'};}
 })();
 try{const result=await Promise.race([request,stop]);return signal?.aborted||!isCurrent()?cancelled():result;}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
