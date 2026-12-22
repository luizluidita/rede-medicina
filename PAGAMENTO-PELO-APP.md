# Ligar o pagamento pelo app (Pagopar)

> **Parado por enquanto.** A loja está em reais e o Pagopar cobra em guaranis. O banco não deixa ligar o pagamento pelo app até a função `pagamento` converter o valor (ou até trocar o Pagopar por um serviço que cobre em reais). Quando isso estiver pronto, grave `pay_currency_ready` = `on` na tabela `settings`.

Como funciona:
1. **O aluno paga ao app** pelo Pagopar (cartão, transferência, Tigo Money e outras opções). O dinheiro cai na sua conta Pagopar.
2. **O app separa a comissão** (20% por padrão) e coloca o resto como **saldo do vendedor**. Cada venda fica 7 dias "a liberar", para cobrir estornos.
3. **O vendedor pede o saque** (mínimo R$ 40,00) por Pix, conta bancária ou carteira. Você vê o pedido em **Painel > Pagamentos**, transfere e toca em **Já transferi**.

Comissão, dias e saque mínimo mudam no próprio painel. Enquanto o botão **Pagamento pelo app** estiver desligado, tudo continua como hoje (combinado pelo chat).

## Passo a passo (uma vez só)

### 1. Banco
Rode o `supabase/schema.sql` novo no **SQL Editor** do Supabase (pode rodar por cima, não apaga nada).

### 2. Conta no Pagopar
Crie a conta de comércio em https://www.pagopar.com. Depois, no painel dele, abra **Integrar con mi sitio web** e:
- copie a **chave pública** e a **chave privada**;
- em **URL de respuesta**, cole: `https://awsvceqysbztbtpkulce.supabase.co/functions/v1/pagamento`
- em **URL de redireccionamiento**, cole: `https://luizluidita.github.io/rede-medicina/?pagopar=($hash)`

### 3. Função "pagamento" no Supabase
1. No Supabase, abra **Edge Functions > Deploy a new function > Via Editor**.
2. Nome: `pagamento`. Apague o exemplo, cole **todo** o arquivo `supabase/functions/pagamento/index.ts` e clique em **Deploy**.
3. Nos detalhes da função, **desligue** a opção **Verify JWT** (o aviso do Pagopar chega sem login; a função confere tudo sozinha).
4. Em **Edge Functions > Secrets**, crie:
   - `PAGOPAR_PUBLIC_KEY` = chave pública do Pagopar
   - `PAGOPAR_PRIVATE_KEY` = chave privada do Pagopar

### 4. Ligar
No app, entre com a sua conta de administrador: **Ajustes > Painel de moderação > Pagamentos**, ligue **Pagamento pelo app** e toque em **Salvar**.

Faça uma compra de teste com uma segunda conta, num anúncio seu de valor baixo. Se o Pagopar pedir uma compra de teste antes de liberar a produção, use essa.

## Segurança
- O app nunca confirma pagamento sozinho: a função confere o código do aviso com a sua chave privada **e** consulta o Pagopar antes de liberar o acesso.
- As chaves do Pagopar ficam só nos Secrets do Supabase, nunca no site.
- Os dados de Pix/conta dos vendedores ficam criptografados no banco.
- Se alguém pagar duas vezes o mesmo material, aparece um aviso no painel para você devolver pelo Pagopar.

## O que fica com você
- Transferir os saques (Pix, banco ou carteira) e tocar em **Já transferi**.
- A taxa do Pagopar sai da sua comissão.
- Para receber pelo Pagopar com nota fiscal, você precisa de RUC no Paraguai; confirme com um contador o imposto (IVA) sobre a comissão.
