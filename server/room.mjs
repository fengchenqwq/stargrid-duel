const expiry = 24 * 60 * 60 * 1000;
const seats = [0, 1];
const observer = 'watch';
const send = (ws, data) => { try { ws.send(JSON.stringify(data)) } catch {} };
const reject = (ws, error) => { send(ws, {error, fatal:true}); ws.close(4003, error) };

function engine(room) {
  let G = room.game, decks = room.decks;
  /* RULES */
  // 存储可能按值还原对象。君主在棋盘和玩家信息中必须是同一个对象。
  if (G) for (const s of seats) {
    const i = leaderAt(G.grid, s);
    if (i >= 0) G.players[s].leader = G.grid[i];
  }
  function act(s, msg) {
    const {type, lord, deck, serial, match} = msg;
    if (!seats.includes(s) || match !== room.match) return false;
    if (!G && !decks[s] && type === 'ready' && validDeck(deck) && lordIds.includes(lord)) {
      decks[s] = deck;
      room.lords[s] = lord;
      if (decks.every(Boolean)) {
        room.game = G = fresh('online', undefined, room.first);
        for (const i of seats) {
          const p = G.players[i];
          // 联机双方独立洗牌，不复用本地预演的同一随机种子。
          p.state = crypto.getRandomValues(new Uint32Array(1))[0];
          p.deck = makeDeck(i); shuffle(p); p.hand = p.deck.splice(0,5);
          p.leader = {...creatures[room.lords[i]], side:i, uid:200+i, moved:false, used:false};
        }
      }
      return {};
    }
    if (!G || serial !== G.serial) return false;
    if (G.phase === 'over') {
      if (type !== 'again' || room.again[s]) return false;
      room.again[s] = true;
      if (room.again.every(Boolean)) Object.assign(room, {first:1-G.first, match:match+1,
        game:null, decks:[null,null], lords:[null,null], again:[false,false]});
      return {};
    }
    if (type === 'resign') {
      G.log.unshift([s,sideName(s)+'认输']); G.serial++; conclude(1-s);
      return {};
    }
    if (s !== G.side) return false;
    if (type === 'setup' && setup(s, msg.swaps, msg.pos)) return {};
    if (type !== 'act' || G.phase !== 'battle') return false;
    const {kind, from, to} = msg;
    const reveal = kind === 'attack' && G.grid[to]?.hidden ? {...G.grid[to]} : null;
    if (!resolve({kind, from, to, s, serial})) return false;
    // 手中实例号能推导暗牌种类。只发送公开的动画信息，法术只需种类。
    const move = {kind, from:from >= 0 ? from : -1, to};
    if (kind === 'cast') move.from = -1 - ((-1-from) % pool.length);
    if (reveal) move.reveal = reveal;
    G.history.length = 0;
    return {move};
  }
  function view(s) {
    if (!G) return null;
    const {mode, first, side, round, phase, winner, serial, last, log} = G;
    const players = G.players.map((p,i) => ({mana:p.mana, max:p.max, pos:p.pos, paidDrawUsed:!!p.paidDrawUsed,
      leader:phase==='setup' && i!==s && p.pos===null ? {hp:20} : p.leader,
      hand:i===s ? p.hand : Array(p.hand.length).fill(null), deck:{length:p.deck.length}}));
    return {mode, first, side, round, phase, winner, serial, last, log, players, grid:s===observer ? G.grid.map(u=>u?.hidden?{hidden:true,side:u.side}:u) : sight(s).grid};
  }
  return {act, view};
}

export default {
  fetch(req, env) {
    const url = new URL(req.url);
    const code = /^\/room\/([A-HJ-NP-Z2-9]{8})$/.exec(url.pathname)?.[1];
    if (!code || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('星契棋阵 · 联机服务', {status:404});
    if (![url.origin,'https://fengchenqwq.github.io'].includes(req.headers.get('Origin'))) return new Response('来源不匹配', {status:403});
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  }
};

export class DuelRoom {
  constructor(ctx) {
    this.ctx = ctx;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
  }
  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, {status:101, webSocket:client});
  }
  sockets() {
    return this.ctx.getWebSockets().filter(ws => ws.readyState===1 && ws.deserializeAttachment()!=null);
  }
  broadcast(room, extra={}) {
    const all = this.sockets(), online = seats.map(s => all.some(ws => ws.deserializeAttachment()===s));
    const {view} = engine(room);
    const watchers = all.filter(ws=>ws.deserializeAttachment()===observer).length;
    const publicGame = watchers ? view(observer) : null;
    for (const ws of all) {
      const s = ws.deserializeAttachment();
      send(ws, {s:s===observer?null:s, spectating:s===observer, watchers, online, ready:room.decks.map(Boolean), again:room.again, match:room.match,
        game:s===observer?publicGame:view(s), ...extra});
    }
  }
  async webSocketMessage(ws, data) {
    if (ws.readyState!==1) return;
    if (typeof data !== 'string' || data.length > 1024) return reject(ws, '消息格式不正确');
    let msg;
    try { msg = JSON.parse(data) } catch { return reject(ws,'消息格式不正确') }
    if (!msg || typeof msg !== 'object') return reject(ws,'消息格式不正确');
    const store = this.ctx.storage;
    let room = await store.get('room');
    let s = ws.deserializeAttachment(), event = {};
    if (s == null) {
      if (msg.type !== 'hello' || typeof msg.key!=='string' || !/^[0-9a-f]{32}$/.test(msg.key)) return reject(ws,'身份无效');
      if (!room) {
        if (!msg.create) return reject(ws,'房间不存在或已过期');
        room = {keys:[msg.key,null], match:1, game:null, decks:[null,null], lords:[null,null], again:[false,false]};
      }
      s = room.keys.indexOf(msg.key);
      if (s < 0) {
        if (msg.create) return reject(ws,'房号冲突，请重新创建');
        if (room.keys[1]) {
          ws.serializeAttachment(observer);
          return this.broadcast(room);
        }
        room.keys[1] = msg.key; s = 1;
      }
      for (const old of this.sockets()) if (old.deserializeAttachment()===s) reject(old,'已在其他页面恢复本局');
      ws.serializeAttachment(s);
    } else {
      if (!room) return reject(ws,'房间已过期');
      if (s===observer) return send(ws,{error:'观战席只能观看对局。'});
      event = engine(room).act(s,msg);
      if (!event) return send(ws, {error:'操作无效或已过期，请重新选择。'});
    }
    await Promise.all([store.put('room',room), store.setAlarm(Date.now()+expiry)]);
    this.broadcast(room, event);
  }
  async webSocketClose(ws, code, reason) {
    ws.close(code===1000 ? 1000 : 4000, '离开房间');
    if (ws.deserializeAttachment()==null) return;
    const room = await this.ctx.storage.get('room');
    if (room) this.broadcast(room);
  }
  webSocketError(ws) { return this.webSocketClose(ws, 4000) }
  async alarm() {
    for (const ws of this.ctx.getWebSockets()) reject(ws,'房间已过期');
    await this.ctx.storage.deleteAll();
  }
}
