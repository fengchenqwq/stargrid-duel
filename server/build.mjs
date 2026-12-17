import { readFileSync, writeFileSync } from 'node:fs';
const file = name => new URL(name, import.meta.url);
const html = readFileSync(file('../GitHub-Pages/index.html'), 'utf8');
function section(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a + 1);
  if (a < 0 || b < 0 || html.lastIndexOf(start) !== a) throw Error(`规则边界变化，请检查 ${start}`);
  return html.slice(a, b);
}
// 在构建时复用正式网页中的战斗引擎。每次请求各有自己的 G，房间之间不共享变量。
const rules = [section('const creatures=[','const entryTip='),
  section('const cells=Array.from','function loadDecks('),
  section('function makeDeck(', 'let G;'), section('function note(t)', 'function botSetup('),
  section('function draw(p)', 'function decide(')].join('\n');
const template = readFileSync(file('room.mjs'), 'utf8');
writeFileSync(file('worker.mjs'), '// 由 node server/build.mjs 生成，请修改源文件。\n' + template.replace('/* RULES */', () => rules));
