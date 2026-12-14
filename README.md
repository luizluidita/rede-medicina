# M · Rede social para estudantes de medicina (v0.2)

Site estático (GitHub Pages) + Supabase (banco Postgres, login, arquivos). Tudo no plano grátis.
Nome e logo "M" são provisórios. **Para colocar no ar, siga o [COMO-PUBLICAR.md](COMO-PUBLICAR.md).**

## O que já funciona
- Conta: cadastro com e-mail e senha (18+ e aceite dos Termos), login, sair, **esqueci minha senha**, trocar senha, login com Google (opcional).
- Feed único: texto, foto, arquivo (PDF, Word, PowerPoint, Excel) e enquete; publicar anônimo (escolhendo mostrar ou não a faculdade); Gostei / Não gostei; Fofoca; comentários abertos ou travados (anônimo começa travado; o autor anônimo comenta como "Autor (anônimo)"); salvar; copiar link; apagar; denunciar.
- Comunidade: online agora, vistos recentemente, top da semana, busca. Quem esconde o status não vê o dos outros.
- Ranking dos posts mais úteis (semana, mês, sempre).
- Chat 1 a 1 com texto, fotos e arquivos; mensagens temporárias (1 h, 24 h, 7 dias, depois de vistas); apagar mensagem.
- Perfil estilo Instagram, editar perfil, foto de perfil, abas Salvos e Minhas anônimas.
- Selo de verificado (pedido no app, documentos por e-mail, liberação no painel).
- Painel de moderação: denúncias, ocultar/manter/remover, limite de ocultação automática, ver autor real de anônimo (só admin, registrado), selos, moderadores, suspender contas.
- Termos de uso e Política de privacidade (rascunho) em `termos.html`.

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
- `supabase/schema.sql`: banco completo (rodar no SQL Editor). `supabase/test/`: testes das regras do banco.
- `manifest.webmanifest`, `sw.js`, ícones: app instalável no celular.

## Testes (para desenvolvedores)
Precisa de um PostgreSQL local: `npm install` e depois `TEST_DB=postgres://usuario:senha@localhost/banco npm test`. O teste usa `supabase/test/stubs.sql`, que simula o mínimo do Supabase.

## Ainda falta
- Nome, logo e domínio definitivos.
- App nas lojas (empacotar com Capacitor), com login Apple, notificações push e aviso de print.
- Revisão jurídica dos Termos, excluir conta pelo app, rotina de backup.
- Backlog: filtro por faculdade e por matéria/semestre, comunidades/grupos, chat em grupo.
