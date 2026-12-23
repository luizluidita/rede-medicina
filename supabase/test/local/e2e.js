'use strict';
// Teste ponta a ponta no navegador (Playwright) contra o servidor local (server.js).
// Antes: banco de teste com stubs.sql + schema.sql + demo.sql e o servidor no ar.
// Uso: node supabase/test/local/e2e.js [pasta-para-prints]
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const URL = process.env.APP_URL || 'http://localhost:8787/';
const OUT = process.argv[2] || '';
const FONTS = process.env.FONTS_DIR || '';
const errors = [];
let step = '';

async function open(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: OUT ? 2 : 1, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  // Fontes do Google servidas de uma pasta local (o ambiente de teste não tem acesso a elas).
  await ctx.route(/fonts\.googleapis\.com/, r => (FONTS && fs.existsSync(path.join(FONTS, 'fonts.css')) ? r.fulfill({ contentType: 'text/css', body: fs.readFileSync(path.join(FONTS, 'fonts.css'), 'utf8') }) : r.abort()));
  await ctx.route(/fonts\.gstatic\.com\/local\//, r => r.fulfill({ contentType: 'font/woff2', body: fs.readFileSync(path.join(FONTS, r.request().url().split('/local/')[1])) }));
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(`[${email}] ${step}: ${e.message}`));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(`[${email}] ${step}: ${m.text()}`); });
  await pg.goto(URL);
  await pg.waitForSelector('#s-inicio:not([hidden])');
  if (email) {
    await pg.click('a.btn.gh[href="#entrar"]');
    await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
    await pg.waitForSelector('#feedL .post:not(.sk)');
  }
  return pg;
}
const shot = async (pg, name) => { if (OUT) { await pg.waitForTimeout(450); await pg.screenshot({ path: path.join(OUT, name + '.png') }); } };
const tap = (pg, sel) => pg.click(sel);
const vis = (pg, sel) => pg.waitForSelector(sel, { state: 'visible' });
const refreshNews = pg => pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const S = name => { step = name; console.log('· ' + name); };

(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();

  S('abertura');
  const land = await open(browser, '');
  await shot(land, '01-abertura');
  await land.context().close();

  const ana = await open(browser, 'ana@exemplo.com');      // vendedora (tem anúncio)
  const bruno = await open(browser, 'bruno@exemplo.com');  // comprador

  S('feed: gostei responde na hora e confirma com o servidor');
  const pid = await ana.locator('#feedL .post:has([data-a="up"][aria-pressed="false"])').first().getAttribute('id');
  const up = () => ana.locator(`#${pid} [data-a="up"]`);
  const before = parseInt(await up().innerText(), 10) || 0;
  await up().click();
  assert.strictEqual(parseInt(await up().innerText(), 10), before + 1);
  await ana.waitForTimeout(400);
  assert.strictEqual(await up().getAttribute('aria-pressed'), 'true');
  assert.strictEqual(parseInt(await up().innerText(), 10), before + 1);
  await shot(ana, '02-feed');

  S('feed: voltar de uma publicação mantém a posição da rolagem');
  await ana.evaluate(() => scrollTo(0, 700));
  await ana.locator('#feedL .post .ps a').nth(3).click();
  await vis(ana, '#s-post:not([hidden]) .post');
  await tap(ana, '#s-post [data-a="back"]');
  await vis(ana, '#s-feed:not([hidden])');
  await ana.waitForTimeout(100);
  assert.ok(Math.abs(await ana.evaluate(() => scrollY) - 700) < 5, 'rolagem restaurada');
  await ana.evaluate(() => scrollTo(0, 0));

  S('comentários');
  await ana.locator('#feedL .post [data-a="cmt"]:not(.off)').first().click();
  await vis(ana, '#cmF');
  await ana.fill('#cmI', 'Comentário de teste'); await ana.press('#cmI', 'Enter');
  await ana.waitForSelector('#sheet .cm:has-text("Comentário de teste")');
  await ana.keyboard.press('Escape');
  await ana.waitForSelector('#shw', { state: 'hidden' });

  S('loja: catálogo, filtro e busca');
  await tap(bruno, '#nav a[data-n="estudar"]'); await bruno.click('#s-quizzes [data-est] [data-k="x"]');
  await vis(bruno, '#shG .lc');
  assert.strictEqual(await bruno.locator('#shG .lc').count(), 6);
  await shot(bruno, '03-loja');
  await bruno.click('#shC [data-k="mapa"]');
  await bruno.waitForFunction(() => document.querySelectorAll('#shG .lc').length === 1);
  await bruno.click('#shC [data-k=""]');
  await bruno.fill('#shq', 'farmaco');
  await bruno.waitForFunction(() => document.querySelectorAll('#shG .lc').length === 1 && /Farmacologia/.test(document.querySelector('#shG').textContent));

  S('loja: página do material sem acesso antes de comprar');
  await bruno.click('#shG .lc');
  await vis(bruno, '#mtB [data-a="buy"]');
  assert.strictEqual(await bruno.locator('#mtC .accw').count(), 0);
  assert.ok(!(await bruno.content()).includes('material-de-exemplo'), 'link do material não vaza');
  await shot(bruno, '04-material');

  S('loja: pedido abre a conversa com o vendedor');
  await tap(bruno, '#mtB [data-a="buy"]');
  await vis(bruno, '#sheet [data-a="buyOk"]');
  await shot(bruno, '05-comprar');
  await tap(bruno, '#sheet [data-a="buyOk"]');
  await vis(bruno, '#s-conversa:not([hidden]) #cvO .ob');
  await bruno.waitForSelector('#msgs .sys:has-text("Pedido de compra")');
  await bruno.fill('#cin', 'Oi! Posso pagar por transferência?'); await bruno.press('#cin', 'Enter');
  await bruno.waitForSelector('#msgs .msg.me:not(.pend):has-text("transferência")');
  await shot(bruno, '06-conversa-pedido');

  S('novidades: vendedora vê número em Estudar e número em Mensagens');
  await refreshNews(ana);
  await ana.waitForSelector('#bdEst:not([hidden])');
  await ana.waitForSelector('#navBd:not([hidden])');
  assert.strictEqual(await ana.innerText('#navBd'), '1');
  await shot(ana, '07-novidades');

  S('loja: vendedora libera o acesso em Vendas');
  await tap(ana, '#nav a[data-n="estudar"]'); await ana.click('#s-quizzes [data-est] [data-k="x"]');
  await ana.click('#shT [data-k="v"]');
  await vis(ana, '#shL .ob [data-a="oRel"]');
  await shot(ana, '08-vendas');
  await tap(ana, '#shL .ob [data-a="oRel"]');
  await tap(ana, '#sheet [data-a="oAct"]');
  await ana.waitForFunction(() => !document.querySelector('#shL .ob [data-a="oRel"]') && /Vendas concluídas/.test(document.querySelector('#shL').textContent));

  S('loja: comprador recebe o aviso, abre o material e avalia');
  await bruno.waitForSelector('#msgs .sys:has-text("Acesso liberado")', { timeout: 8000 });
  await bruno.waitForFunction(() => !document.querySelector('#cvO .ob'));
  await tap(bruno, '#s-conversa [data-a="back"]');
  await vis(bruno, '#s-material:not([hidden]) #mtC .accw');
  assert.ok((await bruno.innerHTML('#mtC .accw')).includes('material-de-exemplo'));
  await tap(bruno, '#mtB [data-a="rev"]');
  await tap(bruno, '#rvS [data-v="5"]');
  await bruno.fill('#rvT', 'Material excelente, recomendo.');
  await shot(bruno, '09-avaliar');
  await tap(bruno, '#sheet [data-a="rvOk"]');
  await bruno.waitForSelector('#mtC .rvw:has-text("recomendo")');
  await shot(bruno, '10-material-liberado');
  await tap(bruno, '#s-material [data-a="back"]');
  await vis(bruno, '#s-loja:not([hidden])');
  await bruno.click('#shT [data-k="c"]');
  await bruno.waitForSelector('#shL .orw:has-text("Acesso liberado")');
  await shot(bruno, '11-compras');

  S('loja: anunciar como anônimo com arquivo e capa');
  await bruno.click('#shT [data-k="x"]');
  await tap(bruno, '#fab');
  await vis(bruno, '#anF #anTi');
  await bruno.click('#anF [data-k="questoes"]');
  await bruno.fill('#anTi', 'Questões de Histologia comentadas');
  await bruno.fill('#anSu', 'Histologia');
  await bruno.selectOption('#anSe', '3');
  await bruno.fill('#anDe', '80 questões que eu escrevi para revisar tecido epitelial e conjuntivo.');
  await bruno.fill('#anPr', '28,5');
  await bruno.locator('#anPr').blur(); assert.strictEqual(await bruno.inputValue('#anPr'), '28,50');
  await bruno.setInputFiles('#anFi', { name: 'questoes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 teste') });
  await bruno.waitForSelector('#anF .file:has-text("questoes.pdf")');
  assert.strictEqual(await bruno.inputValue('#anTi'), 'Questões de Histologia comentadas', 'o que foi digitado continua no formulário');
  await bruno.click('#anF .sw:has(#anAn)');
  await bruno.click('#anB');
  await bruno.waitForSelector('#anErr:has-text("declaração")');
  await bruno.check('#anOk');
  await shot(bruno, '12-anunciar');
  await bruno.click('#anB2');
  await vis(bruno, '#s-material:not([hidden]) #mtB [data-a="lPause"]');
  await bruno.waitForSelector('#mtC:has-text("Vendedor anônimo")');
  const anonUrl = bruno.url();

  S('novidades: anúncio novo aparece com selo "Novo" para os outros');
  await ana.click('#shT [data-k="x"]');
  await ana.waitForSelector('#shG .lc:has-text("Histologia") .nwt');
  await shot(ana, '13-loja-novo');

  S('loja: filtros por semestre, faculdade e matéria');
  const nCards = (pg, n) => pg.waitForFunction(k => document.querySelectorAll('#shG .lc').length === k, n);
  const all = await ana.locator('#shG .lc').count();
  await ana.selectOption('#shSem', '3'); await nCards(ana, 1);
  assert.ok((await ana.innerText('#shG .lc')).includes('3º semestre'));
  await shot(ana, '13b-loja-filtro');
  await ana.selectOption('#shSub', 'Fisiologia'); await ana.waitForSelector('#shL:has-text("Nada encontrado")');
  await tap(ana, '#shL [data-a="shClr"]'); await nCards(ana, all);
  await ana.selectOption('#shSub', 'Fisiologia'); await nCards(ana, 2);
  await ana.selectOption('#shSub', ''); await nCards(ana, all);

  S('loja: filtros com internet lenta');
  // A resposta da lista chega com o aluno já no seletor seguinte: ele não pode ser recriado.
  const slow = async r => { await new Promise(k => setTimeout(k, 700)); await r.continue(); };
  await ana.route('**/__rpc/shop_list', slow);
  await ana.evaluate(() => { window.fac0 = document.querySelector('#shFac'); });
  let resp = ana.waitForResponse('**/__rpc/shop_list');
  await ana.selectOption('#shSem', '3'); await ana.focus('#shFac'); await resp; await nCards(ana, 1);
  assert.ok(await ana.evaluate(() => window.fac0.isConnected && document.activeElement === window.fac0), 'o seletor em uso continua na tela');
  await ana.unroute('**/__rpc/shop_list', slow);
  await ana.selectOption('#shSem', ''); await nCards(ana, all);
  // "Carregar mais" pedido antes de mudar o filtro chega depois: a resposta antiga é descartada.
  await ana.route('**/__rpc/shop_list', async r => {
    const p = r.request().postDataJSON().p, res = await r.fetch(), j = await res.json();
    if (p.before) await new Promise(k => setTimeout(k, 1200)); else if (!p.semester) j.data.more = true;
    if (p.before) j.data.items = [{ id: 999999, title: 'Resposta antiga', category: 'resumo', price: 1000, created_at: 1, subject: '', status: 'active', anon: true }];
    await r.fulfill({ response: res, json: j });
  });
  resp = ana.waitForResponse(r => r.url().includes('/__rpc/shop_list') && !!r.request().postDataJSON().p.before);
  await tap(ana, '#shC [data-a="shSort"]'); await ana.waitForSelector('#shL .more');
  await ana.evaluate(() => document.querySelector('#shL .more').click());
  await ana.selectOption('#shSem', '3'); await nCards(ana, 1);
  await resp; await ana.waitForTimeout(200);
  assert.strictEqual(await ana.locator('#shG .lc').count(), 1);
  assert.ok(!(await ana.innerText('#shL')).includes('Resposta antiga'), 'resposta antiga não entra na lista nova');
  await ana.unroute('**/__rpc/shop_list');
  await tap(ana, '#shC [data-a="shSort"]'); await ana.selectOption('#shSem', ''); await nCards(ana, all);
  // Uma busca antiga que falha depois não apaga a lista certa.
  await ana.route('**/__rpc/shop_list', async r => {
    if (r.request().postDataJSON().p.semester !== '5') return r.continue();
    await new Promise(k => setTimeout(k, 900)); await r.abort();
  });
  const fail5 = ana.waitForEvent('requestfailed');
  await ana.selectOption('#shSem', '5'); await ana.selectOption('#shSem', '3'); await nCards(ana, 1);
  await fail5; await ana.waitForTimeout(200);
  assert.strictEqual(await ana.locator('#shG .lc').count(), 1, 'falha antiga não apaga a lista');
  await ana.unroute('**/__rpc/shop_list');
  // Banco sem o schema.sql novo: avisa em vez de mostrar a lista sem filtrar.
  await ana.route('**/__rpc/shop_list', async r => { const res = await r.fetch(), j = await res.json(); delete j.data.subjects; await r.fulfill({ response: res, json: j }); });
  await ana.selectOption('#shSem', '4'); await ana.waitForSelector('#shL:has-text("Este filtro ainda não está ativo")');
  await shot(ana, '13c-filtro-inativo');
  await tap(ana, '#shL [data-a="shClr"]'); await nCards(ana, all);
  await ana.unroute('**/__rpc/shop_list');

  S('loja: anúncio anônimo esconde o vendedor também na conversa');
  await ana.click('#shG .lc:has-text("Histologia")');
  await vis(ana, '#mtB [data-a="buy"]');
  assert.ok(!(await ana.innerText('#mtC')).includes('Bruno'));
  await tap(ana, '#mtB [data-a="buy"]'); await tap(ana, '#sheet [data-a="buyOk"]');
  await vis(ana, '#s-conversa:not([hidden]) #cvO .ob');
  assert.ok((await ana.innerText('#cvH')).includes('Vendedor anônimo'));
  assert.ok(!(await ana.innerText('#s-conversa')).includes('Bruno'));
  await shot(ana, '14-conversa-anonima');
  await bruno.goto(anonUrl.replace(/#.*/, '#chat')); await bruno.waitForSelector('#chatL a');
  await bruno.locator('#chatL a:has-text("Você como anônimo")').click();
  await vis(bruno, '#cvO .obn');
  await tap(bruno, '#cvO [data-a="oRel"]'); await tap(bruno, '#sheet [data-a="oAct"]');
  await ana.waitForSelector('#msgs .sys:has-text("Acesso liberado")', { timeout: 8000 });
  await tap(ana, '#cvO ~ * , #s-conversa [data-a="back"]').catch(() => {});
  await ana.goto(anonUrl); await vis(ana, '#mtC .accw .file');
  const href = await ana.getAttribute('#mtC .accw .file a', 'href');
  const dl = await ana.evaluate(h => fetch(h).then(r => r.status), href);
  assert.strictEqual(dl, 200, 'quem comprou baixa o arquivo');
  const blocked = await ana.evaluate(h => fetch(h.replace(/u=[^&]*/, 'u=00000000-0000-0000-0000-000000000000')).then(r => r.status), href);
  assert.strictEqual(blocked, 403, 'quem não comprou não baixa');

  S('novidades: publicação nova mostra o aviso no feed');
  await ana.goto(URL + '#feed'); await ana.waitForSelector('#feedL .post:not(.sk)');
  await bruno.goto(URL + '#novo'); await vis(bruno, '#txt');
  await bruno.fill('#txt', 'Alguém tem dica para a prova de Histologia?'); await bruno.click('#pubB');
  await bruno.waitForSelector('#feedL .post:has-text("dica para a prova de Histologia")');
  await refreshNews(ana);
  await ana.waitForSelector('#newPill:not([hidden])');
  assert.ok((await ana.innerText('#newPill')).includes('1 publicação nova'));
  await shot(ana, '15-feed-novidade');
  await tap(ana, '#newPill');
  await ana.waitForSelector('#feedL .post:has-text("dica para a prova de Histologia")');
  await ana.waitForSelector('#newPill', { state: 'hidden' });

  S('chat: lista, perfil, comunidade e configurações');
  await tap(ana, '#nav a[data-n="chat"]'); await ana.waitForSelector('#chatL a'); await shot(ana, '16-mensagens');
  await tap(ana, '#nav a[data-n="turma"]'); await ana.waitForSelector('#tuL .st'); await shot(ana, '17-comunidade');
  await tap(ana, '#nav a[data-n="perfil"]'); await ana.waitForSelector('#pfC .tabs');
  await ana.click('#pfC .tabs [data-k="m"]'); await ana.waitForSelector('#pfC .lgrid .lc'); await shot(ana, '18-perfil-materiais');
  await ana.click('#pfTop a[href="#ajustes"]'); await ana.waitForSelector('#cfgL .lnk'); await shot(ana, '19-configuracoes');

  S('denunciar anúncio');
  await ana.goto(anonUrl); await vis(ana, '#mtC .mtx h3');
  await tap(ana, '#s-material [data-a="lMore"]'); await tap(ana, '#sheet [data-a="lRep"]'); await tap(ana, '#sheet [data-a="lRepOk"]');
  await ana.waitForSelector('#toast:has-text("Denúncia enviada")');

  await browser.close();
  if (errors.length) { console.error('Erros no console:\n' + errors.join('\n')); process.exit(1); }
  console.log('OK: fluxo completo sem erros no console.');
})().catch(e => { console.error('FALHOU em: ' + step + '\n' + (e.stack || e)); if (errors.length) console.error(errors.join('\n')); process.exit(1); });
