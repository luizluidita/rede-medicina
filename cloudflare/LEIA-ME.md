# Publicar na Cloudflare Pages

`node cloudflare/montar.js` cria a pasta `dist/` só com o que o navegador usa. Banco, testes, guias e desenhos originais ficam de fora, e a publicação para se o nome da conta do GitHub escapar em algum arquivo. O GitHub Pages continua funcionando igual enquanto estiver ligado.

## Ordem da mudança (cada passo que vai ao ar precisa do ok do Luiz)

1. Merge deste código na `main`.
2. Projeto de Pages criado pela API (`POST /accounts/{conta}/pages/projects`), não pelo botão "Criar aplicativo", que faz um Worker com parte do e-mail no endereço:
   - origem GitHub `luizluidita/rede-medicina`, `production_branch: main`, `preview_deployment_setting: none`, `pr_comments_enabled: false`
   - `build_command: node cloudflare/montar.js`, `destination_dir: dist`
   - variáveis de produção: `ENDERECO_APP=https://NOME.pages.dev/` e `SKIP_DEPENDENCY_INSTALL=1`
   - Se a Cloudflare não enxergar o repositório: https://github.com/apps/cloudflare-workers-and-pages/installations/select_target
3. Supabase > Authentication > URL Configuration: acrescentar `https://NOME.pages.dev/**` em Redirect URLs (sem tirar o antigo) e trocar a Site URL. O Google Cloud não muda: ele volta para o endereço do Supabase.
4. Conferir no endereço novo: entrar com e-mail e com Google, "esqueci a senha", ativar as notificações, instalar o app.
5. Volta do Mercado Pago: feita na função `pagamento` (constante `SITE`; quem paga pelo endereço antigo volta para ele). **Quando houver domínio próprio:** criar o segredo `SITE_URL=https://DOMINIO/` nas Edge Functions ou trocar a constante e publicar a função, repetir o passo 3 com o domínio e trocar `ENDERECO_APP` no projeto de Pages.
6. Link antigo: repositório público `luizluidita.github.io` com `rede-medicina/index.html` = `cloudflare/link-antigo/index.html`, trocando os dois `ENDERECO_NOVO` pelo endereço (com https e / no fim). Ligar o Pages nele.
7. Só então fechar o repositório `rede-medicina` (isso desliga o Pages dele) e conferir que o link antigo leva ao novo.

## O que muda para quem já usa
- Precisa entrar de novo, instalar de novo e ativar as notificações de novo: isso fica preso ao endereço.
- O progresso do Plantão de Três e do Giro Vital, o som e a aparência vão junto ao abrir o link antigo no mesmo aparelho (`chegada/`). Rascunho de publicação não vai.

Testes: `node --test supabase/test/publicar.test.js` e `node supabase/test/local/e2e-mudanca.js`.
