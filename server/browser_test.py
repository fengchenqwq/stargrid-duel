from playwright.sync_api import sync_playwright
import os
from pathlib import Path
url=os.environ.get('STARGRID_URL','http://127.0.0.1:8787/').rstrip('/')+'/'
errors=[]
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True,args=['--no-proxy-server'])
    def page(width=1280,height=800):
        tab=browser.new_page(viewport={'width':width,'height':height},reduced_motion='reduce')
        tab.set_default_timeout(20000 if url.startswith('https:') else 5000)
        tab.on('pageerror',lambda e: (print('JS',e),errors.append(str(e))))
        tab.on('console',lambda e: print(e.text) if e.type=='error' else None)
        return tab
    a,b=page(),page(390,844)
    a.goto(url);a.click('#friends');a.click('#createRoom')
    invite=a.input_value('#share');assert invite.startswith(url+'#room=') and len(invite)==len(url)+14
    b.goto(invite);b.click('#joinRoom');b.click('[data-lord="1"]');b.select_option('#roomDeck','快攻')
    z=page(390,844);z.goto(invite);z.click('#joinRoom');z.wait_for_function('net?.spectating && net.watchers===1');assert not z.locator('#readyRoom').count()
    if os.getenv('PREVIEW'):
        b.screenshot(path=str(Path(os.getenv('TEMP'))/'stargrid-small.png'))
    a.click('[data-lord="0"]');a.select_option('#roomDeck','坚守');a.click('#readyRoom');b.click('#readyRoom')
    for t in (a,b,z):t.wait_for_function('G?.phase==="setup"')
    first=a.evaluate('G.first');x,y=[a,b][first],[b,a][first];assert y.is_disabled('#end')
    print('双方已通过邀请链接加入',url, a.evaluate('roomHost'))
    assert a.evaluate('G.players[0].leader.id')==0 and b.evaluate('G.players[1].leader.id')==1
    assert x.evaluate('G.players[1-viewer()].leader.id===undefined && G.players[1-viewer()].hand.every(c=>c===null)')
    def place(t,i):
        t.click('#tray .opening');t.click(f'#board [data-pos="{i}"]');t.click('#end')
    place(x,5);y.wait_for_function('G.grid[5]?.id<2');place(y,10)
    for t in (a,b,z):t.wait_for_function('G.phase==="battle"')
    assert z.evaluate('G.players.every(p=>p.hand.every(c=>c===null)&&p.mana===1)') and z.is_disabled('#end')
    x.click('#board [data-pos="5"]')
    w=page();w.goto(invite);w.click('#joinRoom');x.wait_for_function('net.watchers===2');assert x.evaluate('selected===5');w.close();z.wait_for_function('net.watchers===1')
    x.click('#board [data-pos="4"]')
    for t in (a,b,z):t.wait_for_function('G.grid[4]?.moved && !playing')
    assert y.evaluate('selected===null') and x.evaluate('selected===4')
    before=x.evaluate('JSON.stringify(G.players[viewer()].hand)');x.reload();x.wait_for_function('G?.grid[4]?.moved');assert x.evaluate('JSON.stringify(G.players[viewer()].hand)')==before
    x.evaluate('net.ws.close()');x.wait_for_function('!net.connected');x.wait_for_function('net.connected && G.grid[4]?.moved')
    z.reload();z.wait_for_function('net?.spectating&&G?.grid[4]?.moved')
    x.click('#end');y.wait_for_function('!waiting()&&!playing');y.click('#tray [data-pos="-181"]');y.click('[data-cmd="boost"]');z.wait_for_function('G.players[G.side].mana===2&&!playing');y.click('#end');x.wait_for_function('G.round===2&&!playing')
    for n in range(3,6):
        x.click('#end');y.wait_for_function('!waiting()&&!playing');y.click('#end');x.wait_for_function(f'G.round==={n}&&!playing')
    move=x.evaluate('actions(sight(viewer())).find(m=>m.kind==="cover"&&m.to===5)')
    assert move
    if move:
        x.click(f'#tray [data-pos="{move["from"]}"]');x.click('[data-cmd="cover"]');x.click(f'#board [data-pos="{move["to"]}"]')
        y.wait_for_function(f'G.grid[{move["to"]}]?.hidden && !playing');assert y.evaluate(f'G.grid[{move["to"]}]')==dict(hidden=True,side=first)
        pos=move['to'];z.wait_for_function(f'G.grid[{pos}]?.hidden&&!playing');assert z.evaluate(f'G.grid[{pos}]')==dict(hidden=True,side=first)
        x.click('#end');y.wait_for_function('!waiting()&&!playing');y.click('#end');x.wait_for_function('!waiting()&&!playing')
        x.click(f'#board [data-pos="{pos}"]');step=x.evaluate('actions(sight(viewer())).find(m=>m.from===selected&&m.kind==="move")');dest=step['to'];x.click(f'#board [data-pos="{dest}"]');z.wait_for_function(f'G.grid[{dest}]?.hidden&&!playing');x.click('[data-cmd="flip"]');z.wait_for_function(f'G.grid[{dest}]?.name&&!playing');assert x.evaluate(f'G.grid[{dest}].moved&&!G.grid[{dest}].used&&G.players[G.side].mana===5')
    y.click('#restart');y.get_by_text('认输',exact=True).click();y.get_by_text('确认认输',exact=True).click()
    for t in (x,y,z):t.wait_for_function('G.phase==="over" && document.querySelector("#modal[open]")')
    assert x.inner_text('#modal h2')=='胜利';assert y.inner_text('#modal h2')=='惜败'
    x.locator('#modal button').first.click();y.get_by_text('接受再战',exact=True).click()
    for t in (a,b):t.click('#readyRoom')
    x.wait_for_function('G?.phase==="setup"');assert x.evaluate('G.first')!=first
    z.wait_for_function('net.spectating && G?.phase==="setup"');z.close()
    print('四端通过：邀请、选择、布阵、移动、重载、换手、盖牌',bool(move),'、认输、交换先手')
    z=page();z.goto(url);z.click('#solo');z.wait_for_function('G.mode==="ai"');z.reload();z.click('#duo');place(z,5);z.get_by_text('准备好了').click();place(z,10);z.get_by_text('准备好了').click();assert z.evaluate('G.phase')=='battle'
    z.reload();z.click('#demo');z.wait_for_selector('#modal[open]');assert '预演结束' in z.inner_text('#modal')
    print('通过：人机入口、同屏布阵、战斗预演');assert not errors,errors
    browser.close()
