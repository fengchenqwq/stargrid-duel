// 仅为正式游戏转发房间连接。两个入口共享原 Worker 的同一个房间和座位。
const gameOrigin = 'https://fengchenqwq.github.io';
const roomOrigin = 'https://stargrid-duel.stargrid-duel.workers.dev';
export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url);
    if (pathname === '/') return new Response('星契棋阵 · 好友对战连接服务', {
      headers: {'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}
    });
    if (request.method !== 'GET' || !/^\/room\/[A-HJ-NP-Z2-9]{8}$/.test(pathname)) {
      return new Response('Not found', {status:404});
    }
    if (request.headers.get('Origin') !== gameOrigin) return new Response('Forbidden', {status:403});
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
