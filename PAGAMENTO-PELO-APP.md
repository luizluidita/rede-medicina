# Ligar o pagamento pelo app (Mercado Pago)

Como funciona:
1. **O aluno paga no Mercado Pago**, com Pix ou cartão, em reais. O dinheiro cai na sua conta Mercado Pago.
2. **O app separa a comissão** (20% por padrão) e coloca o resto como **saldo do vendedor**. Cada venda fica 7 dias "a liberar", para cobrir estornos.
3. **O vendedor pede o saque** (mínimo R$ 40,00) por Pix, conta bancária ou carteira. Você vê o pedido em **Painel > Pagamentos**, transfere e toca em **Já transferi**.

Comissão, dias e saque mínimo mudam no próprio painel. Enquanto o botão **Pagamento pelo app** estiver desligado, tudo continua combinado pelo chat.

## O que você faz (uma vez só)

### 1. Pegar a chave no Mercado Pago
Por enquanto, este app usa a **mesma aplicação do app de vendas** (a "0800"):
1. Entre em https://www.mercadopago.com.br/developers com a sua conta e abra **Suas integrações > 0800**.
2. Abra **Credenciais > Produção** e copie o **Access Token** (começa com `APP_USR-`). Não mude mais nada: o webhook dela é do app de vendas.

Quando este app for 100% para produção, crie uma aplicação só para ele, com **Checkout Pro**, e troque o `MP_ACCESS_TOKEN`. Se renovar a chave da 0800, atualize nos dois apps.

### 2. Colar a chave no Supabase
No projeto deste app, abra **Edge Functions > Secrets** e crie `MP_ACCESS_TOKEN` com o Access Token. Nunca mande essa chave em conversa: quem tem a chave mexe no seu dinheiro.

### 3. Ligar
No app, com a sua conta de administrador: **Ajustes > Painel de moderação > Pagamentos**, ligue **Pagamento pelo app** e toque em **Salvar**. Se a chave estiver errada ou faltando, o app avisa e não liga.

### 4. Testar com dinheiro de verdade
Anuncie algo de R$ 1,00 com uma conta e compre com outra, pagando com um Mercado Pago (ou Pix) que **não** seja o seu, porque o Mercado Pago não deixa pagar para si mesmo. Depois devolva o valor pelo painel do Mercado Pago e confira se o acesso saiu.

## Parte técnica
- Antes de ligar: `supabase/schema.sql` aplicado e a função `supabase/functions/pagamento` instalada com **Verify JWT desligado** (o aviso do Mercado Pago chega sem login; a função confere tudo sozinha).
- Não precisa configurar Webhook no painel: o endereço do aviso vai junto com cada pagamento. O webhook de outros apps da mesma conta não muda.
- `MP_WEBHOOK_SECRET` é opcional. A documentação não garante que o aviso enviado ao endereço de cada pagamento venha assinado; só configure se os avisos de teste chegarem com `x-signature`, porque com ele a função recusa aviso sem assinatura.
- Antes de cada saque, o app confere de novo no Mercado Pago as vendas dos últimos 180 dias daquele vendedor. Assim, um estorno ou contestação cujo aviso não chegou é percebido antes de você transferir.
- Pagamento feito com chave de teste não libera nada (só com `MP_ALLOW_TEST` = `1`, que não se usa em produção).
- `SITE_URL` é opcional: use quando o app mudar de domínio.

## Segurança
- O app nunca confirma pagamento sozinho: a função sempre consulta o Mercado Pago com a chave secreta antes de liberar ou estornar.
- A chave fica só nos Secrets do Supabase, nunca no site.
- Os dados de Pix/conta dos vendedores ficam criptografados no banco.
- Pagamento repetido, com valor menor ou devolvido em parte aparece no painel para você conferir.
- Se o comprador contestar a compra, o valor do vendedor fica segurado até o Mercado Pago decidir.

## O que fica com você
- Transferir os saques e tocar em **Já transferi**.
- A taxa do Mercado Pago sai da sua comissão (em 22/12/2026: Pix 0,99% e cartão 4,98% com o dinheiro na hora; a da sua conta aparece em **Seu negócio > Custos**).
- Confirmar com um contador o imposto sobre a comissão.
