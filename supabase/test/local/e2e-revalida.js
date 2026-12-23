'use strict';
// Provas do Revalida no navegador: comprar, treinar, fazer a prova, entregar e rever. Questões inventadas.
// Antes: banco com stubs.sql + schema.sql + demo.sql + produtos.sql + revalida.sql, e o servidor local no ar.
// Uso: TEST_DB=... node supabase/test/local/e2e-revalida.js [pasta-para-prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'); const { Client } = require('pg'); const { sql } = require('../../gera-revalida.js');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-rev', SCALE = +process.env.SCALE || 1;
const errors = []; let step = ''; const S = n => { step = n; console.log('· ' + n); };
const IMG = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><rect width="600" height="200" fill="#fff"/><text x="30" y="100" font-size="32">Hemoglobina   9,1 g/dL</text></svg>').toString('base64');
const ex = (key, k) => ({ key, title: `Revalida ${key.replace('-', '/')}`, cut: 59, source: `Inep, Revalida ${key.replace('-', '/')}, caderno 1`, url: 'https://download.inep.gov.br/', questions: Array.from({ length: 10 }, (_, i) => ({ n: i + 1,
  body: [{ t: `Questão de teste ${i + 1}. Uma pessoa de 45 anos procura a unidade básica de saúde com queixa inventada há 3 dias, sem outros sintomas.` }, ...(i === 1 ? [{ img: IMG, alt: 'Tabela de exames' }] : []), { t: 'Qual é a conduta mais adequada neste caso de teste?' }],
  options: ['Primeira opção inventada, um pouco mais comprida para quebrar a linha na tela.', 'Segunda opção.', 'Terceira opção.', 'Quarta opção.'], answer: i === 9 ? null : (i + k) % 4 })) });
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' }); await db.connect();
  await db.query("delete from reval_runs; delete from app_sales; delete from reval_questions; delete from reval_exams; update app_products set active = true where key = 'revalida'; insert into settings(key, value) values ('app_sales', 'off') on conflict (key) do update set value = excluded.value"); await db.query(sql([ex('2099-1', 0), ex('2099-2', 1)]));
  const browser = await chromium.launch();
  const open = async (email, o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SCALE, serviceWorkers: 'block', hasTouch: true, isMobile: true, ...o }); await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(`${step}: ${e.message}`)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|ERR_INTERNET/.test(m.text())) errors.push(`${step}: ${m.text()}`); });
    await pg.goto(URL); await pg.waitForSelector('#s-inicio:not([hidden])'); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)'); return pg;
  };
  const shot = async (pg, n) => { await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(OUT, n + '.png') }); assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'tela mais larga que o aparelho: ' + n); };
  const hash = (pg, h) => pg.evaluate(x => { location.hash = x; }, h);
  const p = await open('matias@exemplo.com');
  S('venda desligada: nada em Praticar'); await hash(p, 'quizzes'); await p.waitForSelector('#jgE .jg-e'); await p.waitForTimeout(400); assert.strictEqual(await p.locator('#rvE .mq').count(), 0);
  await hash(p, 'revalida'); await p.waitForSelector('text=A venda abre em breve');
  S('ligada: cartão, oferta e compra'); await db.query("insert into settings(key, value) values ('app_sales', 'on') on conflict (key) do update set value = excluded.value"); await hash(p, 'quizzes'); await p.waitForSelector('#rvE .mq'); await shot(p, '1-quizzes');
  await p.click('#rvE .mq'); await p.waitForSelector('[data-rv=buy]'); assert.strictEqual(await p.locator('[data-rv=start]').count(), 0); await shot(p, '2-oferta');
  await p.click('[data-rv=buy]'); await p.click('#ppBack'); await p.waitForSelector('text=Pagamento não concluído', { timeout: 20000 }); await p.click('#pyC a.btn'); await p.waitForSelector('[data-rv=buy]');
  await p.click('[data-rv=buy]'); await p.click('#ppPay'); await p.waitForSelector('text=Pagamento confirmado'); await shot(p, '3-pago'); await p.click('#pyC a.btn'); await p.waitForSelector('[data-rv=start]'); assert.strictEqual(await p.locator('[data-rv=buy]').count(), 0); await shot(p, '4-aberto');
  S('treino: resposta na hora, continua de onde parou');
  await p.click('.rv-c:has-text("2099/1") [data-m=treino]'); await p.waitForSelector('.rv-o'); await p.click('.rv-o >> nth=2'); await p.waitForSelector('.rv-o.ok'); assert.strictEqual(await p.locator('.rv-o.no').count(), 1); await shot(p, '5-treino');
  await p.click('text=Próxima'); await p.waitForSelector('.rv-im img'); await p.click('.rv-o >> nth=1'); await p.waitForSelector('text=Você acertou.'); await shot(p, '6-figura');
  await p.click('.rv-im'); assert.ok(await p.locator('.rv-im.big').count()); await p.reload(); await p.waitForSelector('text=Questão 3 de 10');
  S('sem internet: a resposta volta atrás e avisa'); await p.context().setOffline(true); await p.click('.rv-o >> nth=0'); await p.waitForSelector('#toast:not([hidden])'); await p.waitForFunction(() => !document.querySelector('.rv-o.on')); await p.context().setOffline(false);
  S('prova: sem mostrar a certa, troca, entrega e revê'); await hash(p, 'revalida'); await p.waitForSelector('text=Treino 2/10'); await p.click('.rv-c:has-text("2099/2") [data-m=prova]'); await p.click('.sheet [data-rv=go]'); await p.waitForSelector('#rvTm'); assert.match(await p.textContent('#rvTm'), /^0[45]:/);
  await p.click('.rv-o >> nth=0'); await p.click('.rv-o >> nth=1'); await p.waitForTimeout(400); assert.strictEqual(await p.locator('.rv-o.ok, .rv-o.no').count(), 0); await shot(p, '7-prova');
  await p.click('text=Próxima'); await p.click('.rv-o >> nth=0'); await p.waitForTimeout(300); await p.click('[data-rv=map]'); await p.waitForSelector('.sheet .rv-m'); await shot(p, '8-mapa'); await p.click('.sheet [data-rv=end]'); await p.waitForSelector('text=Você deixou 8 questões em branco'); await p.click('[data-rv=fin]');
  await p.waitForSelector('text=1 de 9'); await shot(p, '9-resultado'); await p.click('.rv-m button >> nth=1'); await p.waitForSelector('text=Sua resposta'); await shot(p, '10-correcao'); await p.click('.rv-b [data-rv=map]'); await p.click('.sheet .rv-m button >> nth=9'); await p.waitForSelector('text=anulada pelo Inep');
  await p.click('#rvTop [data-rv=back]'); await p.waitForSelector('text=Toque numa questão'); await p.click('[data-rv=home]'); await p.waitForSelector('text=última prova: 1 de 9');
  S('o tempo acaba com a prova aberta'); await p.click('.rv-c:has-text("2099/1") [data-m=prova]'); await p.click('.sheet [data-rv=go]'); await p.waitForSelector('.rv-o'); await db.query('update reval_runs set ends_at = _now() + 1500 where done_at is null and ends_at is not null'); await p.reload(); await p.waitForSelector('text=0 de 9', { timeout: 9000 });
  S('Estudar: o pacote comprado está em Compras, e quem procura questões em Materiais acha o atalho');
  await hash(p, 'loja/compras'); await p.waitForSelector('#shL a[href="#revalida"]:has-text("Acesso liberado")'); await shot(p, 'e1-compras'); await p.click('#shL a[href="#revalida"]'); await p.waitForSelector('[data-rv=start]');
  await hash(p, 'loja'); await p.waitForSelector('#shG .lc'); assert.strictEqual(await p.locator('#shL a[href="#revalida"]').count(), 0); await p.click('#shC [data-k="questoes"]'); await p.waitForSelector('#shL a[href="#revalida"]'); await shot(p, 'e2-questoes');
  await p.click('#shC [data-k=""]'); await p.fill('#shq', 'revalida'); await p.waitForSelector('#shL a[href="#revalida"]'); assert.strictEqual(await p.locator('#shL .empty').count(), 0); await p.fill('#shq', ''); await p.waitForSelector('#shG .lc');
  { const o = await open('bruno@exemplo.com'); await hash(o, 'loja/compras'); await o.waitForSelector('#shL .ol, #shL .empty'); assert.strictEqual(await o.locator('#shL a[href="#revalida"]').count(), 0, 'quem não comprou não vê em Compras'); await o.context().close(); }
  S('escuro, computador e painel da administração'); await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await hash(p, 'revalida'); await p.waitForSelector('[data-rv=start]'); await p.click('.rv-c:has-text("2099/1") [data-m=treino]'); await p.waitForSelector('.rv-o'); await p.click('.rv-o >> nth=0'); await p.waitForSelector('.rv-o.ok'); await shot(p, '11-escuro');
  await db.query("update profiles set role = 'admin' where email = 'camila@exemplo.com'"); const a = await open('camila@exemplo.com', { viewport: { width: 1280, height: 800 }, isMobile: false }); await hash(a, 'revalida'); await a.waitForSelector('[data-rv=start]'); await shot(a, '12-computador');
  await hash(a, 'admin'); await a.click('#atB >> text=Pagamentos'); await a.waitForSelector('text=Vendas do app'); assert.match(await a.textContent('#admC'), /Provas do Revalida.*R\$\s19,90.*1 venda/s);
  assert.deepStrictEqual(errors, []); await db.query("insert into settings(key, value) values ('app_sales', 'off') on conflict (key) do update set value = excluded.value"); await browser.close(); await db.end(); console.log('ok');
})().catch(e => { console.error(step, e); process.exit(1); });
