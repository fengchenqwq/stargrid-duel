from playwright.sync_api import sync_playwright
import os
from pathlib import Path
url=os.environ.get('STARGRID_URL','http://127.0.0.1:8787/').rstrip('/')+'/'
errors=[]
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True)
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
    if os.getenv('PREVIEW'):
        b.screenshot(path=str(Path(os.getenv('TEMP'))/'stargrid-small.png'))
    a.click('[data-lord="0"]');a.select_option('#roomDeck','坚守');a.click('#readyRoom');b.click('#readyRoom')
    for t in (a,b):t.wait_for_function('G?.phase==="setup"')
    first=a.evaluate('G.first');x,y=[a,b][first],[b,a][first];assert y.is_disabled('#end')
    print('双方已通过邀请链接加入',url, a.evaluate('roomHost'))
    assert a.evaluate('G.players[0].leader.id')==0 and b.evaluate('G.players[1].leader.id')==1
    assert x.evaluate('G.players[1-viewer()].leader.id===undefined && G.players[1-viewer()].hand.every(c=>c===null)')
    def place(t,i):
        t.click('#tray .opening');t.click(f'#board [data-pos="{i}"]');t.click('#end')
    place(x,5);y.wait_for_function('G.grid[5]?.id<2');place(y,10)
    for t in (a,b):t.wait_for_function('G.phase==="battle"')
    x.click('#board [data-pos="5"]');x.click('#board [data-pos="4"]')
    for t in (a,b):t.wait_for_function('G.grid[4]?.moved && !playing')
    assert y.evaluate('selected===null') and x.evaluate('selected===4')
    before=x.evaluate('JSON.stringify(G.players[viewer()].hand)');x.reload();x.wait_for_function('G?.grid[4]?.moved');assert x.evaluate('JSON.stringify(G.players[viewer()].hand)')==before
    x.evaluate('net.ws.close()');x.wait_for_function('!net.connected');x.wait_for_function('net.connected && G.grid[4]?.moved')
    x.click('#end');y.wait_for_function('!waiting()&&!playing');y.click('#end');x.wait_for_function('G.round===2&&!playing')
    move=x.evaluate('actions(sight(viewer())).find(m=>m.kind==="cover")')
    if move:
        x.click(f'#tray [data-pos="{move["from"]}"]');x.click('[data-cmd="cover"]');x.click(f'#board [data-pos="{move["to"]}"]')
        y.wait_for_function(f'G.grid[{move["to"]}]?.hidden && !playing');assert y.evaluate(f'G.grid[{move["to"]}]')==dict(hidden=True,side=first)
    y.click('#restart');y.get_by_text('认输',exact=True).click();y.get_by_text('确认认输',exact=True).click()
    for t in (x,y):t.wait_for_function('G.phase==="over" && document.querySelector("#modal[open]")')
    assert x.inner_text('#modal h2')=='胜利';assert y.inner_text('#modal h2')=='惜败'
    x.locator('#modal button').first.click();y.get_by_text('接受再战',exact=True).click()
    for t in (a,b):t.click('#readyRoom')
    x.wait_for_function('G?.phase==="setup"');assert x.evaluate('G.first')!=first
    z=page();z.goto(url);z.click('#friends');z.fill('#roomInput',invite[-8:]);z.click('#joinRoom');z.wait_for_function('document.querySelector("#roomStatus")?.textContent.includes("两位玩家")');z.close()
    print('双端通过：邀请、选择、布阵、移动、重载、换手、盖牌',bool(move),'、认输、交换先手')
    z=page();z.goto(url);z.click('#solo');z.wait_for_function('G.mode==="ai"');z.reload();z.click('#duo');place(z,5);z.get_by_text('准备好了').click();place(z,10);z.get_by_text('准备好了').click();assert z.evaluate('G.phase')=='battle'
    z.reload();z.click('#demo');z.wait_for_selector('#modal[open]');assert '预演结束' in z.inner_text('#modal')
    print('通过：人机入口、同屏布阵、战斗预演');assert not errors,errors
    browser.close()
