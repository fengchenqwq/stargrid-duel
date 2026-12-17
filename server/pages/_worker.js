// 仅为正式游戏转发房间连接。两个入口共享原 Worker 的同一个房间和座位。
const gameOrigin = 'https://fengchenqwq.github.io';
const roomOrigin = 'https://stargrid-duel.stargrid-duel.workers.dev';
export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url);
    if (['/', '/index.html', '/room.css', '/room.js'].includes(pathname)) return env.ASSETS.fetch(request);
    if (request.method !== 'GET' || !/^\/room\/[A-HJ-NP-Z2-9]{8}$/.test(pathname)) {
      return new Response('Not found', {status:404});
    }
    if (![gameOrigin,'https://stargrid-duel-rooms.pages.dev'].includes(request.headers.get('Origin'))) return new Response('Forbidden', {status:403});
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('WebSocket required', {status:426});
    }
    const upstream = new Request(roomOrigin + pathname, {
      headers: {Upgrade:'websocket',Origin:gameOrigin},redirect:'manual'
    });
    const response = await (env.DUEL ? env.DUEL.fetch(upstream) : fetch(upstream));
    if (response.status !== 101) return new Response('Room unavailable', {status:502});
    return response;
  }
};
