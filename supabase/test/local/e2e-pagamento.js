'use strict';
// Pagamento pelo app no navegador: comprar pelo Mercado Pago (simulado no server.js),
// voltar ao app, saldo do vendedor, pedido de saque e transferência pela administração.
// Antes: banco com stubs.sql + schema.sql + demo.sql, e o servidor local no ar.
// Uso: TEST_DB=... node supabase/test/local/e2e-pagamento.js [pasta-para-prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const { Client } = require('pg');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-pag';
const errors = []; let step = '';
const S = n => { step = n; console.log('· ' + n); };
async function open(browser, email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(`[${email}] ${step}: ${e.message}`));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(`[${email}] ${step}: ${m.text()}`); });
  await pg.goto(URL); await pg.waitForSelector('#s-inicio:not([hidden])');
  await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
  await pg.waitForSelector('#feedL .post:not(.sk)');
  return pg;
}
const shot = async (pg, n) => { await pg.waitForTimeout(450); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' }); await db.connect();
  await db.query("update profiles set role = 'admin' where email = 'camila@exemplo.com'");
  const browser = await chromium.launch();
  const adm = await open(browser, 'camila@exemplo.com'), buyer = await open(browser, 'matias@exemplo.com'), seller = await open(browser, 'lucas@exemplo.com');

  S('admin liga o pagamento pelo app');
  await adm.evaluate(() => { location.hash = 'admin'; }); await adm.waitForSelector('#atB [data-k="pag"]');
  await adm.click('#atB [data-k="pag"]'); await adm.waitForSelector('#apOn');
  await adm.check('#apOn'); await adm.click('[data-a="apSave"]'); await adm.waitForSelector('#apOn:checked');
  await shot(adm, '1-admin-pagamentos');

  S('comprador abre o material e paga');
  await buyer.evaluate(() => { location.hash = 'material/2'; }); await buyer.waitForSelector('#mtB [data-a="buy"]');
  assert.ok(/Pagamento seguro pelo app/.test(await buyer.textContent('#mtC')));
  await buyer.click('#mtB [data-a="buy"]'); await buyer.waitForSelector('[data-a="payGo"]');
  await shot(buyer, '2-comprar-pelo-app');
  await buyer.click('[data-a="payGo"]'); await buyer.waitForSelector('#ppPay');
  await shot(buyer, '3-mercado-pago-simulado');
  await buyer.click('#ppPay');
  await buyer.waitForSelector('#s-pagamento:not([hidden]) .okc', { timeout: 15000 });
  await shot(buyer, '4-pagamento-confirmado');
  await buyer.click('#pyC a.btn'); await buyer.waitForSelector('#mtC .accw');
  await shot(buyer, '5-acesso-liberado');

  S('voltar sem pagar e pagar depois');
  await buyer.evaluate(() => { location.hash = 'material/4'; }); await buyer.waitForSelector('#mtB [data-a="buy"]');
  await buyer.click('#mtB [data-a="buy"]'); await buyer.waitForSelector('[data-a="payGo"]');
  await buyer.click('[data-a="payGo"]'); await buyer.waitForSelector('#ppBack'); await buyer.click('#ppBack');
  await buyer.waitForSelector('#pyC [data-a="payChk"]', { timeout: 40000 }); assert.ok(/Pagamento não concluído/.test(await buyer.textContent('#pyC')));
  await shot(buyer, '6-aguardando-confirmacao');
  await buyer.evaluate(() => { location.hash = 'material/4'; }); await buyer.waitForSelector('#mtB [data-a="payCancel"]');
  S('cartão recusado');
  await buyer.click('#mtB [data-a="buy"]'); await buyer.click('[data-a="payGo"]'); await buyer.waitForSelector('#ppNo'); await buyer.click('#ppNo');
  await buyer.waitForFunction(() => /Pagamento não aprovado/.test((document.querySelector('#pyC') || {}).textContent), null, { timeout: 30000 });
  await shot(buyer, '6b-recusado');
  await buyer.evaluate(() => { location.hash = 'material/4'; }); await buyer.waitForSelector('#mtB [data-a="payCancel"]');
  await shot(buyer, '7-pagamento-pendente');

  S('anunciar mostra a comissão');
  await seller.evaluate(() => { location.hash = 'anunciar'; }); await seller.waitForSelector('#anPr');
  await seller.fill('#anPr', '40'); await seller.dispatchEvent('#anPr', 'input');
  await seller.waitForFunction(() => /Você recebe 80% \(R\$\s32,00\)/.test(document.querySelector('#anFee').textContent));
  await shot(seller, '7b-anunciar-comissao');
  await seller.evaluate(() => { location.hash = 'feed'; }); await seller.waitForSelector('#s-feed:not([hidden])');
  S('vendedor vê saldo a liberar');
  await seller.evaluate(() => { location.hash = 'loja/vendas'; }); await seller.waitForSelector('#shL .wlr');
  assert.ok(/R\$\s18,40 a liberar/.test(await seller.textContent('#shL .wlr')), 'venda de R$ 23,00 com 20% de comissão');
  assert.ok(/você recebe R\$\s18,40/.test(await seller.textContent('#shL')));
  await shot(seller, '8-vendas-saldo');
  await db.query("update wallet_entries set available_at = available_at - 30 * 86400000::bigint");
  S('vendedor pede saque');
  await seller.click('#shL .wlr'); await seller.waitForSelector('#wlC .wlb');
  await db.query("update settings set value = '1000' where key = 'shop_min_payout'");
  await seller.evaluate(() => { location.hash = 'loja'; }); await seller.waitForSelector('#s-loja:not([hidden])');
  await seller.evaluate(() => { location.hash = 'carteira'; }); await seller.waitForSelector('#wlC [data-a="wlOut"]:not([disabled])');
  await shot(seller, '9-saldo');
  await seller.click('[data-a="wlOut"]'); await seller.waitForSelector('#wl_key');
  await seller.fill('#wl_holder', 'Lucas Ferreira'); await seller.fill('#wl_key', 'lucas@pix.com');
  await shot(seller, '10-pedir-saque');
  await seller.click('[data-a="wlGo"]'); await seller.waitForSelector('#wlC [data-a="wlCancel"]');
  await shot(seller, '11-saque-em-andamento');

  S('admin transfere e marca como pago');
  await adm.click('#atB [data-k="pag"]'); await adm.waitForSelector('#admC [data-a="apProc"]');
  assert.ok(!/lucas@pix\.com/.test(await adm.textContent('#admC')), 'dados só aparecem ao começar a transferência');
  await adm.click('#admC [data-a="apProc"]'); await adm.waitForSelector('#admC [data-a="apPaid"]');
  assert.ok(/lucas@pix\.com/.test(await adm.textContent('#admC')));
  await seller.evaluate(() => { location.hash = 'loja'; }); await seller.waitForSelector('#s-loja:not([hidden])');
  await seller.evaluate(() => { location.hash = 'carteira'; });
  await seller.waitForFunction(() => /sendo transferido/.test(document.querySelector('#wlC').textContent)); // espera a tela atualizar (antes mostra o que já tinha)
  assert.strictEqual(await seller.locator('#wlC [data-a="wlCancel"]').count(), 0, 'vendedor não cancela durante a transferência');
  await shot(adm, '12-admin-saque');
  await adm.click('#admC [data-a="apPaid"]'); await adm.fill('#apN', 'Pix enviado'); await adm.click('[data-a="apSet"]');
  await adm.waitForSelector('#admC .wle .os.ok');
  S('vendedor recebe aviso');
  await seller.evaluate(() => { location.hash = 'loja/vendas'; }); await seller.waitForSelector('#shL .wlr');
  await seller.waitForFunction(() => !document.querySelector('#bdLoja').hidden || document.querySelector('#shT .un'), null, { timeout: 30000 }).catch(() => {});
  await seller.evaluate(() => { location.hash = 'carteira'; }); await seller.waitForSelector('#wlC .os.ok');
  assert.ok(/Transferido/.test(await seller.textContent('#wlC')));
  await shot(seller, '13-saque-transferido');

  await browser.close(); await db.end();
  if (errors.length) { console.error('ERROS NO NAVEGADOR:\n' + errors.join('\n')); process.exit(1); }
  console.log('ok: pagamento pelo app funcionando de ponta a ponta');
})().catch(e => { console.error('FALHOU em', step, e); process.exit(1); });
