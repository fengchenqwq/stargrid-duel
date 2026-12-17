"""本机联调入口，不向局域网或公网开放。"""
import asyncio, itertools, json, subprocess
from pathlib import Path
from aiohttp import web, WSMsgType

here = Path(__file__).resolve().parent
pages = here.parent / 'GitHub-Pages'
clients = {}
ids = itertools.count()

async def bridge(app):
    subprocess.run(['node', 'build.mjs'], cwd=here, check=True)
    proc = await asyncio.create_subprocess_exec('node', 'local.mjs', '--stdio', cwd=here,
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE)
    app['stdin'] = proc.stdin
    async def forward():
        while line := await proc.stdout.readline():
            data = json.loads(line)
            client = clients.get(data['id'])
            if client is None or client.closed:
                continue
            try:
                if data.get('close'):
                    await client.close()
                else:
                    await client.send_str(data['data'])
            except ConnectionError:
                pass
    task = asyncio.create_task(forward())
    yield
    proc.stdin.close()
    await proc.wait()
    await task

async def connect(request):
    if request.headers.get('Origin') not in ('http://127.0.0.1:8787','http://localhost:8787'):
        raise web.HTTPForbidden()
    ws = web.WebSocketResponse(max_msg_size=4096)
    await ws.prepare(request)
    key = next(ids)
    clients[key] = ws
    def send(text):
        request.app['stdin'].write((json.dumps(dict(code=request.match_info['code'],id=key,text=text))+'\n').encode())
    try:
        async for msg in ws:
            if msg.type == WSMsgType.TEXT:
                if msg.data == 'ping':
                    await ws.send_str('pong')
                else:
                    send(msg.data)
    finally:
        clients.pop(key,None)
        send(None)
    return ws

async def page(request):
    return web.FileResponse(pages / 'index.html')

if __name__=='__main__':
    app = web.Application()
    app.cleanup_ctx.append(bridge)
    app.router.add_get('/room/{code:[A-HJ-NP-Z2-9]{8}}',connect)
    app.router.add_get('/',page)
    app.router.add_static('/',pages)
    web.run_app(app,host='127.0.0.1',port=8787)
