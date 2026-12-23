# M · Rede social para estudantes de medicina (v0.4)

Site estático (GitHub Pages) + Supabase (banco Postgres, login, arquivos). Tudo no plano grátis.
Nome e logo "M" são provisórios. **Para colocar no ar, siga o [COMO-PUBLICAR.md](COMO-PUBLICAR.md).**

## O que já funciona
- Conta: cadastro com e-mail e senha (18+ e aceite dos Termos), login, sair, **esqueci minha senha**, trocar senha, login com Google (opcional).
- Feed único: texto, foto, arquivo (PDF, Word, PowerPoint, Excel), enquete e quiz; publicar anônimo (escolhendo mostrar ou não a faculdade); Gostei / Não gostei; Fofoca; comentários abertos ou travados (anônimo começa travado; o autor anônimo comenta como "Autor (anônimo)"); salvar; copiar link; apagar; denunciar.
- Comunidade: online agora, vistos recentemente, top da semana, busca. Quem esconde o status não vê o dos outros.
- Pergunte a um veterano (Comunidade > Veteranos): pergunta com nome ou anônima, sempre aberta a respostas; busca nas perguntas e respostas; o semestre de quem responde aparece; um número na aba avisa quem perguntou. Fica fora do Início.
- Ranking dos posts mais úteis (semana, mês, sempre).
- Chat 1 a 1 com texto, fotos e arquivos; mensagens temporárias (1 h, 24 h, 7 dias, depois de vistas); apagar mensagem.
- Perfil estilo Instagram, editar perfil, foto de perfil, abas Salvos e Minhas anônimas.
- Selo de verificado (pedido no app, documentos por e-mail, liberação no painel).
- Painel de moderação: denúncias, ocultar/manter/remover, limite de ocultação automática, ver autor real de anônimo (só admin, registrado), selos, moderadores, suspender contas.
- Termos de uso e Política de privacidade (rascunho) em `termos.html`.

## Quiz
- Publicar > **Quiz** já abre com uma pergunta do banco: é só tocar em "Publicar este quiz". A pessoa pode filtrar por matéria, semestre inteiro e nível, tocar em "Sortear outra" ou em "Escolher da lista"; "Escrever a minha", no topo, abre o mesmo modelo em branco.
- Quatro modelos: alternativas, verdadeiro ou falso, foto ("que estrutura é essa?") e o jogo "Quem sou eu?" (pistas abertas uma a uma).
- O autor escolhe o tempo para responder: 1, 6 ou 24 horas (padrão). Cada pessoa tem uma tentativa. Quando o tempo acaba, todos veem a resposta certa, a explicação e as porcentagens, e os comentários abrem sozinhos (antes ficam fechados, contra spoiler). O banco não envia a resposta certa antes disso (as das perguntas prontas estão em `quiz/prontos.json`, que é público).
- Banco de perguntas: `quiz/prontos.json` (imagens e créditos na mesma pasta). Para acrescentar, siga o mesmo formato: `topic` é o tema (sem ele, fica em "Variadas"; um tema novo aparece sozinho na tela), `level` é `facil`, `media` ou `dificil`, o código tem no máximo 4 números e `sem`, o semestre (o mesmo para todo o tema); `npm test` confere todas. As publicadas nos últimos 30 dias não são sugeridas de novo enquanto houver outras.
- Teste no navegador: `node supabase/test/local/e2e-quiz.js`, com o servidor local no ar.

## Jogo de quiz (rodada sozinho e duelo)
- Comunidade > Quizzes > cartão **Jogo de quiz**. O aluno joga 10 perguntas do banco (20 s cada) sozinho ou desafia um colega: se os dois estão na tela, começam juntos e cada um vê o progresso e os pontos do outro; se não, o outro joga em até 48 h e o aviso chega no sino.
- Pontos: 1000 a 500 pela rapidez, mais 100 por acerto seguido (até 500). Pontos viram XP, níveis, medalhas, dias seguidos, ranking da semana (10 primeiras rodadas de cada dia) e ligas, que viram na segunda-feira.
- As regras ficam no banco (seção "Jogo de quiz" do `schema.sql`): ele entrega uma pergunta por vez, conta o tempo e só mostra a certa depois da resposta. Telas: `jogo.js` e `jogo.css`.
- **Para ligar num banco que já existe:** rode `supabase/jogo.sql` (tudo o que o jogo muda) **antes** de publicar os arquivos do site. Num banco novo: `schema.sql` e depois `jogo-perguntas.sql`. Sem isso, o cartão não aparece.
- **Mais perguntas:** acrescente em `quiz/prontos.json`, rode `node supabase/gera-jogo.js` e depois só o `supabase/jogo-perguntas.sql` no Supabase. Um tema aparece com 5 perguntas ou mais.
- Como `quiz/prontos.json` é público (o site usa em Publicar > Quiz), quem abrir esse arquivo acha as respostas.
- Testes: `npm test` e `node supabase/test/local/e2e-jogo.js` e `node supabase/test/local/e2e-jogo-falhas.js` (podem rodar juntos, cada um com seu banco e porta), com o servidor local no ar (carregue também o `jogo-perguntas.sql` no banco local).

## Novo na v0.4: pagamento pelo app
- O aluno paga ao app pelo **Mercado Pago** (Pix ou cartão); o acesso é liberado assim que o pagamento é confirmado.
- O app fica com a **comissão** (20% por padrão) e o resto vira **saldo do vendedor**, "a liberar" por 7 dias (cobre estornos).
- Tela **Saldo e saques**: saldo, extrato e pedido de saque por Pix, conta bancária ou carteira digital (dados criptografados).
- **Painel > Pagamentos** (só admin): ligar/desligar, comissão, dias, saque mínimo, totais e saques para transferir.
- Função `supabase/functions/pagamento` (Edge Function): começa o pagamento, recebe o aviso do Mercado Pago e sempre consulta o Mercado Pago antes de liberar.
- Para ligar: **[PAGAMENTO-PELO-APP.md](PAGAMENTO-PELO-APP.md)**. Desligado, tudo funciona como na v0.3 (pagamento combinado pelo chat).
- Testes: `npm test` (27 testes do banco, incluindo a função de pagamento com Mercado Pago simulado) e `supabase/test/local/e2e-pagamento.js` (navegador).

## Novo na v0.3
- **Materiais de estudo (loja):** o aluno anuncia resumo, mapa mental, questões comentadas, flashcards, aula gravada ou monitoria, com preço em reais (guardado em centavos), prévia (capa e trecho) e o arquivo ou link. Pode anunciar com o nome ou anônimo. A compra abre uma conversa com o vendedor para combinar o pagamento; o vendedor libera o acesso; o comprador avalia (1 a 5 estrelas) e o vendedor ganha reputação. A compra só é vista pelo comprador e pelo vendedor. Denúncia, ocultação automática e moderação também na loja.
- **Ponto de novidades:** bolinha em Início (posts novos), em Materiais (anúncios novos, pedidos e acessos liberados) e número em Mensagens. No feed aparece o aviso "1 publicação nova".
- **Fluidez:** barra inferior com nomes, botão Publicar/Anunciar, transições entre telas, Gostei/Fofoca/enquete respondem na hora, mensagem aparece na hora ao enviar, carregamento em esqueleto, erro com "Tentar de novo", rolagem mantida ao voltar, foto ampliada, aviso sem internet, carregar mais automático.
- **Pagamento dentro do app (feito na v0.4):** a tabela `orders` já tem `payment_method`, `payment_ref`, `payment_status` e `fee_amount`; a função `_release_order` é a que o retorno do gateway (Mercado Pago) chama. A comissão fica em `settings.shop_fee_percent`.

## Como atualizar um site que já está no ar
1. Supabase > SQL Editor: rode o `supabase/schema.sql` novo inteiro (não apaga dados).
2. Opcional: rode `supabase/demo.sql` de novo para criar os materiais de exemplo.
3. Suba os arquivos novos no GitHub (o GitHub Pages atualiza sozinho).

## Segurança
- Todas as tabelas com RLS ligado e sem acesso direto: o app só chama funções do banco (`supabase/schema.sql`), que conferem quem está logado.
- Post anônimo: o autor nunca sai do banco, exceto em `admin_reveal` (só admin, gravado em `audit_log`). Moderadores não veem.
- Mensagens: texto criptografado com chave no Vault do Supabase (pgcrypto), além da criptografia de disco do Supabase e HTTPS. Não é ponta a ponta, de propósito, para manter o backup de segurança.
- Temporárias e apagadas somem para os usuários e continuam guardadas no banco.
- Arquivos do chat: bucket privado, só as duas pessoas da conversa (links temporários). Arquivos do feed: bucket público por link, com nomes aleatórios.

## Estrutura
- `index.html`, `app.css`, `app.js`: telas (mesmo visual do protótipo).
- `backend.js`: liga as telas ao Supabase. `config.js`: endereço e chave pública do seu projeto.
- `vendor-supabase.js`: biblioteca oficial do Supabase (v2.120.0).
- `supabase/functions/avisos`: envia as notificações do celular (Web Push). Publicar com "Verify JWT" desligado; não precisa de segredos. O endereço dela fica em `settings.push_url` na primeira vez que alguém ativa. No banco, ver a seção "Notificações" do `schema.sql` (precisa da extensão pg_net).
- `supabase/schema.sql`: banco completo (rodar no SQL Editor). `supabase/test/`: testes das regras do banco.
- `manifest.webmanifest`, `sw.js`, ícones: app instalável no celular.
- `atualizar.js`: ao abrir ou voltar ao app, recarrega sozinho se houver versão nova publicada (espera se a pessoa estiver escrevendo). Não precisa mudar nenhum número de versão.

## Testes (para desenvolvedores)
Precisa de um PostgreSQL local e `npm install`.
- Banco: `TEST_DB=postgres://usuario:senha@localhost/banco npm test` (usa `supabase/test/stubs.sql`, que simula o mínimo do Supabase).
- Comunidade (filtros, busca, comentários e quizzes com internet lenta): `node supabase/test/local/e2e-comunidade.js`, com o servidor local no ar.
- Falhas já corrigidas que não podem voltar (chat, fotos, sessão, troca de conta): `TEST_DB=... node supabase/test/local/e2e-falhas.js`, com o servidor local no ar.
- Versão de computador (menu lateral, destaques, conversa ao lado da lista): `TEST_DB=... node supabase/test/local/e2e-computador.js`, com o servidor local no ar.
- Aba Veteranos: `node supabase/test/local/e2e-veteranos.js`, com o servidor local no ar.
- Notificações: `node supabase/test/local/e2e-notificacoes.js`, com o servidor local no ar com `SW=1`.
- Tela da publicação (comentários à vista e apagar com confirmação): `node supabase/test/local/e2e-publicacao.js`, com o servidor local no ar.
- App inteiro no navegador: num banco com `stubs.sql` + `schema.sql` + `demo.sql`, rode `TEST_DB=... npm run dev` (abre em http://localhost:8787 com as funções reais do banco) e depois `npm run e2e` e `node supabase/test/local/e2e-extra.js` (precisam do Playwright). Atualização automática: `node supabase/test/local/e2e-atualizar.js`, com o mesmo servidor no ar.

## Ainda falta
- Nome, logo e domínio definitivos.
- App nas lojas (empacotar com Capacitor), com login Apple, notificações push e aviso de print.
- Revisão jurídica dos Termos, excluir conta pelo app, rotina de backup.
- Backlog: filtro do feed por faculdade e por matéria/semestre (na loja já existe), comunidades/grupos, chat em grupo.
