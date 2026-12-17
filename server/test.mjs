import assert from 'node:assert/strict';
import {localRoom} from './local.mjs';
const keys=['a','b','c','d'].map(x=>x.repeat(32));
function harness(){
  const states=[], reports=[];
  const receive=localRoom(({id,data})=>{
    if(!data)return;
    const packet=JSON.parse(data);
    reports[id]=packet;
    if(!packet.error)states[id]=packet;
  });
  async function send(s,msg,invalid=false){
    const data={match:states[s]?.match,serial:states[s]?.game?.serial,...msg};
    reports[s]=null;
    await receive(s,JSON.stringify(data));
    assert.equal(!!reports[s]?.error,invalid,JSON.stringify(data)+' '+reports[s]?.error);
    return reports[s];
  }
  const login=(s,create=false,invalid=false)=>send(s,{type:'hello',key:keys[s],create},invalid);
  return {send,login,states};
}
const deck=Array.from({length:18},(_,i)=>[0,2,4,6,7,8,9,12].includes(i)?3:0);
const a=harness(),b=harness();
await a.login(0,true);await a.login(1);await a.login(2);await a.login(3);
assert.equal(a.states[0].watchers,2);assert.equal(a.states[2].spectating,true);
await a.send(2,{type:'ready',lord:1,deck},true);
await b.login(1,false,true);await b.login(0,true);assert.deepEqual(b.states[0].online,[true,false]);
await a.send(0,{type:'ready',lord:0,deck:[1]},true);
await a.send(0,{type:'ready',lord:0,deck});await a.send(1,{type:'ready',lord:1,deck});
const first=a.states[0].game.first;
assert(a.states[2].game.players.every(p=>!p.leader.name&&p.hand.every(x=>x===null)));
await a.send(2,{type:'setup',swaps:[],pos:5},true);
for(const s of [first,1-first]){
  const g=a.states[s].game;
  assert(!g.seed&&!g.history&&!g.players[s].state&&(!!g.players[1-s].leader.name===(s!==first)));
  assert.deepEqual(g.players[1-s].hand,[null,null,null,null,null]);
  assert.deepEqual(g.players[s].deck,{length:19});
  await a.send(1-s,{type:'setup',swaps:[],pos:5},true);
  await a.send(s,{type:'setup',swaps:[999],pos:5},true);
  if(s!==first)await a.send(s,{type:'setup',swaps:[],pos:5},true);
  await a.send(s,{type:'setup',swaps:[],pos:s===first?5:10});
}
const act=(s,kind,from,to,invalid=false)=>a.send(s,{type:'act',kind,from,to},invalid);
const end=s=>act(s,'end',-200,-200);
await act(1-first,'move',10,11,true);
await act(first,'move',5,15,true);
const hand=s=>a.states[s].game.players[s].hand;
const affordable=s=>hand(s).find(x=>[0,2,4,6,7].includes(x%18));
const unit=s=>affordable(s)??hand(s)[0];
const player=s=>a.states[s].game.players[s];
assert.equal(hand(first).length,5);assert.equal(hand(1-first).length,6);
assert.equal(player(first).mana,1);assert.equal(player(1-first).mana,1);
await act(2,'move',5,4,true);await a.send(2,{type:'resign'},true);
await end(first);await act(1-first,'boost',-181,10);
assert.equal(player(1-first).mana,2);await act(1-first,'boost',-181,10,true);
await end(1-first);
while(a.states[0].game.round<5){const n=a.states[0].game.round;assert.equal(player(first).mana,n);await end(first);assert.equal(player(1-first).mana,n);await end(1-first)}
await act(first,'cover',-1-unit(first),6);
const hidden=a.states[1-first];
assert.deepEqual(a.states[2].game.grid[6],{hidden:true,side:first});
assert(a.states[2].game.players.every(p=>p.hand.every(x=>x===null)));
await act(first,'swap',5,6,true);await act(first,'move',6,7,true);await act(first,'flip',6,6,true);
assert.deepEqual(hidden.move,{kind:'cover',from:-1,to:6});
assert.deepEqual(hidden.game.grid[6],{hidden:true,side:first});
await end(first);
await act(1-first,'play',-1-unit(1-first),11);
await end(1-first);
await act(first,'swap',5,6);assert.equal(player(first).pos,6);
await act(first,'move',5,4,true);await act(first,'move',6,7,true);
await end(first);await end(1-first);
await act(first,'swap',5,6);await end(first);
const serial=a.states[first].game.serial;
await act(1-first,'move',11,10,true);
await act(1-first,'move',11,7);
await a.send(1-first,{type:'act',kind:'end',from:-200,to:-200,serial},true);
await act(1-first,'attack',7,6);
assert(a.states[first].move.reveal.name);
for(let i=0;i<40 && a.states[0].game.phase==='battle';i++){
  const {side,round}=a.states[0].game;
  if(round>=10)assert.equal(player(side).mana,10);
  await end(side);
}
assert.equal(a.states[0].game.phase,'over');assert.equal(a.states[0].game.winner,a.states[1].game.winner);
assert.equal(b.states[0].game,null);
await a.send(2,{type:'again'},true);await a.send(0,{type:'again'});await a.send(1,{type:'again'});
await a.send(0,{type:'ready',lord:0,deck,match:1},true);
console.log('通过：房间隔离、观战只读与保密、能量及双向换位、组牌与换牌校验、越权与重复操作、盖牌保密、移后攻击、揭牌、星蚀结算、旧局消息拦截');

// 跨全盘技能、状态结算及观战同步。牌组与线上正式校验相同。
const lost=harness();await lost.login(0,true);await lost.login(1);await lost.login(2);
for(const who of [0,1])await lost.send(who,{type:'ready',lord:-1,deck});
const opener=lost.states[0].game.first;
for(const who of [opener,1-opener])await lost.send(who,{type:'setup',swaps:[],pos:who?15:0});
const next=async()=>lost.send(lost.states[0].game.side,{type:'act',kind:'end',from:-200,to:-200});
const castCurse=(who,to,bad=false)=>lost.send(who,{type:'act',kind:'curse',from:who?15:0,to},bad);
const target=opener?0:15;
await castCurse(opener,target,true);await next();await next();await castCurse(opener,target);
const firstLayer=lost.states[0].game.grid[target].conditions[0];assert.equal(firstLayer.left,2);assert(['麻痹','睡眠','禁足','致盲'].includes(firstLayer.name));
assert.deepEqual(lost.states[2].game.grid[target].conditions,[firstLayer]);assert.equal(lost.states[0].game.players[opener].mana,0);
await castCurse(opener,target,true);await next();await castCurse(1-opener,target);assert.deepEqual(lost.states[1].game.grid[target].conditions.map(x=>x.left),[1,2]);
await next();assert.deepEqual(lost.states[1].game.grid[target].conditions.map(x=>x.left),[1]);await next();assert.equal(lost.states[1].game.grid[target].conditions.length,0);
console.log('通过：派翠西亚跨全场、自选君主、叠加、到期及观战一致');
