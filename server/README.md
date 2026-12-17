# 星契棋阵 · 好友对战

本分支的游戏入口为 `GitHub-Pages/index.html`，联机服务在 `server/`。仓库根目录的旧版网页仅用于保留原站。直接双击页面可以玩本地模式，联网需要房间服务。

## 公网入口与验证

2026-12-18 已发布至 [GitHub Pages](https://fengchenqwq.github.io/stargrid-duel/) 和 [Cloudflare Worker](https://stargrid-duel.stargrid-duel.workers.dev/)。两个入口都连接同一个房间服务。使用同一台电脑上的两个独立 Edge 浏览器环境，分别从两个入口完成了公网联机验证。尚未验证不同运营商的网络互通与长时间休眠恢复。

从仓库根目录运行 PowerShell 命令可以重新验证正式站。此操作会创建一个临时测试房间。

```powershell
$env:STARGRID_URL = 'https://fengchenqwq.github.io/stargrid-duel/'
python server/browser_test.py
$env:STARGRID_URL = $null
```

## 本机验证

从仓库根目录运行以下命令。联调服务使用 Python 的 aiohttp 和 Node.js，浏览器验证另需 Python Playwright 和 Edge。

```sh
node server/build.mjs
node server/test.mjs
python server/local.py
```

打开 `http://127.0.0.1:8787/`，在好友对战中创建房间。用另一种浏览器或独立隐私窗口打开邀请链接，点击加入。普通标签页共用本地身份，同一浏览器打开两次会恢复同一座位。可从第二个终端运行 `python server/browser_test.py` 验证双端流程。

本机程序仅监听回环地址，并用内存模拟房间存储。关闭服务会清空本机房间。测试使用与正式 Worker 相同的消息处理逻辑，不覆盖云端休眠、持久化、网络和配额。

## Cloudflare 部署

在获得账号所有者授权后，将 Worker 连接到本仓库的 `multiplayer` 分支。项目根目录选择 `server`，构建命令为 `node build.mjs`，部署命令为 `npx wrangler deploy`。在使用已授权且已安装 Wrangler 的环境中，也可以从 `server` 目录运行 `node build.mjs` 和 `wrangler deploy`。不要把令牌写入源文件或邀请链接。

`wrangler.toml` 配置静态目录 `../GitHub-Pages`、`ROOMS` 绑定和 `DuelRoom` 的 SQLite 迁移。Worker 仅接管 `/room/*`，网页在 workers.dev 域名下使用同源 WebSocket。构建脚本从正式网页提取规则，更新规则时需重新构建并部署。若账号已有同名 Worker，请先核对归属和用途。

部署后先从 Worker 网站验证联机。检查创建房间、复制邀请、手输房号、各自准备、刷新恢复、掉线提示、认输与再战。`GitHub-Pages/room.js` 中的 `publicServer` 已配置正式站的房间服务。若更换 Worker 域名，先更新对应地址并验证。发布时把 `GitHub-Pages/` 下的三个文件定向发布到 `main` 根目录。不要直接把整个联机分支合并到 Pages 根目录。GitHub Pages 与 Worker 网站的座位保存在各自域名下，重连请用原链接。

## 房间约定

- 房号为随机八位，首个使用邀请加入的玩家占据第二个座位。只将链接发给想邀请的人。已准备后锁定选择，双方均确认后开始布阵。再战要双方同意，交换先手并重新选择阵容。
- 两个座位使用各自浏览器生成的随机凭据，邀请链接只含房号。清除网站数据、切换设备或使用不同浏览器可能无法找回原座位。重连会替换旧连接。
- 服务端分别发送个人视角。未公开的君主、敌方手牌内容、牌库顺序、盖牌身份、随机状态及完整操作历史不会下发给对手。暗置费用和格子属于公开信息。服务器按当前座位、局号、操作序号和合法行动表结算。
- 房间在最后一次成功接入或操作约 24 小时后清理。服务端仅为好友试玩设计，上线前需确认云端配额及账号费用设置。暂未设置公开匹配、账号找回或掉线判负。

## V1.12 · 好友观战

推荐入口 https://stargrid-duel-rooms.pages.dev/ ，GitHub 入口自动切换房间线路。发布 Pages 时只复制 GitHub-Pages 的 index.html、room.js、room.css 和 server/pages/_worker.js 到独立目录根部。先部署 Worker，再发布两站。

第三位及以后打开同一邀请链接自动观战，原玩家断线保座。观战连接不能操作，也不为房间续期。服务端只发送双方手牌、牌库数量和公开战场。使用独立浏览器环境测试四端、观战重连和再战。
