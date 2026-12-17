'use strict';
// 仅允许受信任的服务端接收玩家身份，不从邀请链接读取服务器地址。
const publicServer = location.hostname==='stargrid-duel-rooms.pages.dev' ? 'wss://'+location.host :
  location.hostname.endsWith('.workers.dev') ? 'wss://'+location.host :
  location.origin==='https://fengchenqwq.github.io' ? 'wss://stargrid-duel.stargrid-duel.workers.dev' : '';
const roomHost = ['localhost','127.0.0.1'].includes(location.hostname) ? 'ws://'+location.host : publicServer;
// 只有正式站使用受信任的备用入口。邀请链接和本地存储都不能指定服务器地址。
const relayHost = 'wss://stargrid-duel-rooms.pages.dev';
const roomRoutes = [roomHost];
if (relayHost && location.origin==='https://fengchenqwq.github.io') roomRoutes.unshift(relayHost);
const routeKey = 'stargrid.preferredRoute';
const roomBox = $('room');
const codePattern = /^[A-HJ-NP-Z2-9]{8}$/;
const randomText = (size, alphabet) => Array.from(crypto.getRandomValues(new Uint8Array(size)), n=>alphabet[n%alphabet.length]).join('');
const sessionKey = code => 'stargrid.room.'+code;
function saved(key) { try { return localStorage.getItem(key) } catch { return null } }
function roomPanel(content) {
  roomBox.innerHTML = '<div class="eyebrow">✦　星 契 棋 阵　✦</div>'+content+'<button class="back" id="leaveRoom">返回主菜单</button>';
  $('leaveRoom').onclick = ()=>{if(!net)leaveRoom();home()};
  if (!roomBox.open) roomBox.showModal();
}
roomBox.oncancel = e => {e.preventDefault(); $('leaveRoom').click()};

function openRooms(code='', message='') {
  if (!roomHost) {
    roomPanel('<h2>好友对战</h2><p>当前页面还没有连接联机服务。请从已部署的网站或本地测试服务进入。</p>');return;
  }
  const recent = saved('stargrid.lastRoom');
  const resume = !code && codePattern.test(recent) && saved(sessionKey(recent));
  roomPanel(`<h2>${code?'收到对战邀请':'好友对战'}</h2>
    <p>${code?'前两位玩家对战，满员后自动进入观战席。':'创建房间，将同一链接发给好友，满员后可观战。'}</p>
    ${!code?'<button class="primary" id="createRoom">创建房间</button><div class="line"></div>':''}
    <form class="row" id="joinForm"><input id="roomInput" aria-label="房间号" autocomplete="off" maxlength="8" placeholder="输入 8 位房间号" value="${code}"><button id="joinRoom" class="primary">加入</button></form>
    ${resume?`<button id="resumeRoom">回到房间 ${recent}</button>`:''}<p role="status" id="roomStatus"></p>`);
  $('roomStatus').textContent=message;
  if (!code) $('createRoom').onclick=()=>enterRoom(randomText(8,'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'),true);
  if (resume) $('resumeRoom').onclick=()=>enterRoom(recent);
  $('joinForm').onsubmit=e=>{
    e.preventDefault();const id=$('roomInput').value.trim().toUpperCase();
    if (!codePattern.test(id)) {$('roomStatus').textContent='请核对房间号，不含数字 0、1 和字母 I、O。';return}
    enterRoom(id);
  };
}
function enterRoom(code, create=false) {
  const key=saved(sessionKey(code))||randomText(32,'0123456789abcdef');
  const route=roomRoutes.length===2 && saved(routeKey)==='1'?1:0;
  net={code,key,create,route,connected:false,pending:false,attempt:0,queue:Promise.resolve(),deck:'连携',lord:0,online:[],again:[]};
  try {localStorage.setItem(sessionKey(code),key)} catch {}
  history.replaceState(null,'','#room='+code);
  roomPanel('<h2>正在进入房间</h2><p id="roomStatus">连接中…</p>');
  connectRoom(net);
}
function leaveRoom() {
  const n=net;net=null;
  if (n) {
    clearTimeout(n.retry);clearInterval(n.heartbeat);clearTimeout(n.timeout);n.ws?.close();
    if (G?.mode==='online') G=undefined;
  }
  roomBox.close();roomBox.replaceChildren();
  if (location.hash.startsWith('#room=')) history.replaceState(null,'',location.pathname+location.search);
  $('restart').innerHTML=icon('reset')+'新对局';$('restart').setAttribute('aria-label','新对局');
}
function connectRoom(n) {
  if (net!==n) return;
  let ws, received=false;
  // 一次只向一个入口发送座位凭据，避免两个连接相互替换。
  const retry=()=>{
    if(net!==n)return;
    clearInterval(n.heartbeat);clearTimeout(n.timeout);
    n.connected=false;n.pending=false;
    if(n.inGame&&!playing) render();
    const switching=!received&&roomRoutes.length>1;
    if(switching)n.route=(n.route+1)%roomRoutes.length;
    if(++n.attempt>(n.inGame?6:4)){
      const creating=n.create,code=n.code;
      home();
      openRooms(creating?'':code,'游戏网页已打开，但房间服务连接失败。请切换 Wi-Fi 或移动网络，再用浏览器重试。');
      if(creating){$('createRoom').textContent='重试创建房间';$('createRoom').onclick=()=>enterRoom(code,true)}
      return;
    }
    if($('roomStatus'))$('roomStatus').textContent=switching?'正在切换房间线路…':'连接中断，正在重连…';
    n.retry=setTimeout(()=>connectRoom(n),switching&&n.attempt===1?50:Math.min(4000,500*2**n.attempt));
  };
  try {ws=n.ws=new WebSocket(roomRoutes[n.route]+'/room/'+n.code)} catch {retry();return}
  const current=()=>net===n&&n.ws===ws;
  const expire=(delay=12000)=>{
    clearTimeout(n.timeout);
    n.timeout=setTimeout(()=>{
      if(!current())return;
      n.ws=null; ws.close(); retry();
    },delay);
  };
  expire(roomRoutes.length>1&&n.attempt<2?4500:10000);
  ws.onopen=()=>{
    if (!current()) return ws.close();
    expire(10000);
    ws.send(JSON.stringify({type:'hello',key:n.key,create:n.create}));
    n.heartbeat=setInterval(()=>{if (ws.readyState===1){ws.send('ping');expire()}},20000);
  };
  ws.onmessage=e=>{
    if(!current())return;
    clearTimeout(n.timeout);
    if(e.data==='pong')return;
    const data=JSON.parse(e.data);
    received=true;
    n.queue=n.queue.then(async()=>{
      if(!current()||(!data.fatal&&ws.readyState!==1))return;
      if(data.fatal){home();openRooms('',data.error);return}
      n.connected=true;n.attempt=0;n.create=false;n.pending=false;
      if(data.error){if(n.inGame){clearPick();render();$('hint').textContent=data.error}else $('roomStatus').textContent=data.error;return}
      try{localStorage.setItem('stargrid.lastRoom',n.code);localStorage.setItem(routeKey,String(n.route))}catch{}
      await applyRoom(data);
    }).catch(err=>{console.error(err);if(current())ws.close()});
  };
  ws.onclose=()=>{if(current())retry()};
}
function sendRoom(msg) {
  if (!net?.connected||net.spectating||net.pending||net.ws.readyState!==1)return;
  net.pending=true;
  net.ws.send(JSON.stringify({...msg, match:net.match, serial:net.inGame?G.serial:undefined}));
}
function chooseDeck() {
  const n=net;
  if(n.spectating){
    roomPanel(`<h2>观战席 · ${n.code}</h2><p id="roomStatus" role="status">${n.ready.filter(Boolean).length} / 2 已准备　·　${n.watchers} 人观战</p><p>双方确认出战后自动进入棋盘。手牌和未揭开的盖牌仅本人可见。</p>`);
    return;
  }
  const s=n.s,locked=n.ready[s],friend=n.online[1-s];
  const status=!friend?'等待好友进入房间':n.ready[1-s]?'好友已准备':'好友正在选择君主与牌组';
  roomPanel(`<h2>房间 <span id="roomCode">${n.code}</span></h2>
    <div class="row"><input id="share" aria-label="邀请链接" readonly><button id="copyRoom">复制邀请</button></div>
    <p id="roomStatus" role="status">你是${sideName(s)}　·　${status}　·　${n.watchers} 人观战</p>
    ${locked?'<div class="line"></div><p>你已准备好，双方准备后自动开始。</p>':`
    <div class="row lords">${lordIds.map(i=>`<button data-lord="${i}" aria-pressed="${i===n.lord}">${lord(i,'room'+i)}${creatures[i].name}<small>${creatures[i].skill} · ${RULE.lordCost} 星能</small></button>`).join('')}</div>
    <label class="row decks">出战牌组<select id="roomDeck">${[...Object.keys(recipes),'我的蓝方牌组','我的赤方牌组'].map(name=>`<option ${name===n.deck?'selected':''}>${name}</option>`).join('')}</select>24 张</label>
    <button class="primary" id="readyRoom">确认出战</button>`}
    <small>请用同一浏览器重连，房间闲置 24 小时后关闭。</small>`);
  $('share').value=location.href;
  $('copyRoom').onclick=async()=>{
    try {await navigator.clipboard.writeText(location.href);if($('copyRoom'))$('copyRoom').textContent='已复制'}
    catch {$('share')?.select();if($('roomStatus'))$('roomStatus').textContent='请手动复制上方邀请链接。'}
  };
  if(locked)return;
  roomBox.querySelectorAll('[data-lord]').forEach(b=>b.onclick=()=>{n.lord=+b.dataset.lord;chooseDeck()});
  $('roomDeck').onchange=e=>n.deck=e.target.value;
  $('readyRoom').onclick=()=>sendRoom({type:'ready',lord:n.lord,deck:recipes[n.deck]||decks[n.deck==='我的蓝方牌组'?0:1]});
}
function turnLabel(){
  if(!net.connected)return '正在重连';
  if(net.pending)return '同步中';
  if(net.spectating)return sideName(G.side)+(net.online[G.side]?(G.phase==='setup'?'布阵':'行动'):'离线');
  if(!net.online[1-net.s])return '好友离线';
  return G.side===net.s?(G.phase==='setup'?'选择起点':'你的行动'):(G.phase==='setup'?'对手布阵':'对手行动');
}
async function applyRoom(data){
  const n=net, {s,online,match,again,ready,game,move}=data;
  const votesChanged=n.again.some((v,i)=>v!==again[i]);
  Object.assign(n,{s,online,match,again,ready,spectating:!!data.spectating,watchers:data.watchers??0});
  if(!game){
    if(n.inGame){$('modal').close();document.body.classList.add('home');$('lobby').hidden=false;G=undefined}
    n.inGame=false;chooseDeck();return;
  }
  const initial=!n.inGame;
  if(initial){
    n.inGame=true;roomBox.close();roomBox.replaceChildren();$('modal').close();clearTimeout(timer);quiet=false;preview=false;epoch++;lockFx(false);
    document.body.classList.remove('home');$('lobby').hidden=true;window.scrollTo(0,0);
    $('restart').innerHTML=icon('reset')+'房间';$('restart').setAttribute('aria-label','房间菜单');
  }
  if(!initial&&move&&game.serial===G.serial+1)return perform(move,game);
  const changed=initial||game.serial!==G.serial;
  G=game;
  if(changed)clearPick();
  render();
  if(G.phase==='over'&&(changed||votesChanged))onlineResult();
}
function roomMenu(){
  const items=[['返回棋盘']];
  if(net.spectating)return popup('观战 · '+net.code,`<p>${net.watchers} 人观战。双方再战时将自动继续观看。</p>`,[...items,['退出观战',home]]);
  if(G.phase!=='over')items.push(['认输',()=>popup('确认认输？','<p>本局将直接结束。</p>',[['取消'],['确认认输',()=>sendRoom({type:'resign'})]])]);
  items.push(['暂离并返回主菜单',home]);
  popup('房间 '+net.code,'<p>你是'+sideName(net.s)+'，好友'+(net.online[1-net.s]?'在线':'离线')+'。暂离后，可在同一浏览器通过原链接重连。</p>',items);
}
function rematch(){if(!net.spectating&&!net.again[net.s])sendRoom({type:'again'})}
function onlineResult(){
  if(net.spectating){
    $('modal').close();
    return popup(resultName(),`<p>第 ${G.round} 轮 · ${G.log[0][1]}</p><p>双方再战后自动继续观战。</p>`,[['查看战场'],['退出观战',home]]);
  }
  const mine=net.again[net.s],other=net.again[1-net.s];
  const items=mine?[]:[[other?'接受再战':'再来一局 · 交换先手',rematch]];
  items.push(['查看战场'],['返回主菜单',home]);
  $('modal').close();
  popup(resultName(),`<p>第 ${G.round} 轮 · 蓝方 ${G.players[0].leader.hp} / 赤方 ${G.players[1].leader.hp}</p><p>${G.log[0][1]}</p><p>${mine?'等待好友同意再战。':other?'好友邀请你再战一局。':''}</p>`,items);
}
$('friends').onclick=()=>openRooms();
const invitation=location.hash.match(/^#room=([A-HJ-NP-Z2-9]{8})$/)?.[1];
if(invitation){if(roomHost&&saved(sessionKey(invitation)))enterRoom(invitation);else openRooms(invitation)}
