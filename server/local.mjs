// 只模拟存储和连接接口。消息处理、校验、视角过滤全部运行正式 Worker 代码。
import {createInterface} from 'node:readline';
import {DuelRoom} from './worker.mjs';
globalThis.WebSocketRequestResponsePair=class {};
const rooms=new Map();
export function localRoom(output){
  const sockets = new Map();let state;
  const ctx={
    setWebSocketAutoResponse(){},getWebSockets:()=>Array.from(sockets.values()),
    storage:{get:async()=>structuredClone(state),put:async(k,v)=>{state=structuredClone(v)},
      setAlarm:async()=>{},deleteAll:async()=>{state=undefined}}
  };
  const room=new DuelRoom(ctx);
  return async function receive(id,text){
    if(!sockets.has(id))sockets.set(id,{
      readyState:1,serializeAttachment(s){this.s=s},deserializeAttachment(){return this.s??null},
      send(data){output({id,data})},close(){if(this.readyState===1){this.readyState=3;output({id,close:true})}}
    });
    const ws=sockets.get(id);
    if(text==null){ws.readyState=3;sockets.delete(id);await room.webSocketClose(ws,1000)}
    else if(ws.readyState===1)await room.webSocketMessage(ws,text);
  };
}
if(process.argv.includes('--stdio')){
  const reply=msg=>console.log(JSON.stringify(msg));
  for await(const line of createInterface({input:process.stdin})){
    const {code,id,text}=JSON.parse(line);
    if(!rooms.has(code))rooms.set(code,localRoom(reply));
    await rooms.get(code)(id,text);
  }
}
