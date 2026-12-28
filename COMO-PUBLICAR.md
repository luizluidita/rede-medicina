# Como colocar o app no ar (grátis): Supabase + GitHub Pages

Leva uns 15 minutos. Você só copia e cola. Nada aqui custa dinheiro.

## Parte 1: Supabase (banco, login e arquivos)

1. Entre em https://supabase.com/dashboard.
   O plano grátis aceita **2 projetos ativos**. Se já tiver 2, apague ou pause um antes (no projeto: **Project Settings > General > Pause project** ou **Delete project**).
2. Clique em **New project**.
   - Name: `rede-medicina` (ou o nome que quiser)
   - Database password: clique em **Generate a password** e guarde num lugar seguro
   - Region: **South America (São Paulo)**, que fica mais perto do Paraguai
3. Espere o projeto ficar pronto (1 a 2 minutos).
4. No menu da esquerda, abra **SQL Editor > New query**. Abra o arquivo `supabase/schema.sql`, copie **tudo**, cole e clique em **Run**. Deve aparecer "Success".
   **Estudantes de exemplo (opcional):** abra outra **New query**, cole o arquivo `supabase/demo.sql` e clique em **Run**. Isso cria 12 estudantes fictícios (e-mails `@exemplo.com`, senha `demo1234`) com publicações, enquete, comentários, uma conversa e denúncias para testar o painel. Eles não viram administradores. Para apagar tudo depois, rode `supabase/demo-remover.sql`.
   Para ver o app com mais movimento, rode também `supabase/demo-alunos.sql` (20 alunos de teste, mesma senha) e, no computador, `node supabase/demo-alunos-fotos.js` para colocar as fotos. O mesmo `demo-remover.sql` apaga tudo. Apague antes de divulgar o app: a senha dessas contas é pública.
5. Abra **Authentication > URL Configuration**:
   - **Site URL**: o endereço do site (você terá na Parte 2), por exemplo `https://SEU-USUARIO.github.io/rede-medicina/`
   - Em **Redirect URLs**, adicione o mesmo endereço.
6. Abra **Project Settings > API Keys** (ou o botão **Connect**) e copie:
   - o **Project URL** (algo como `https://abcd1234.supabase.co`)
   - a chave **publishable** (ou **anon public**)
   **Não** use a chave "secret" nem a "service_role".
7. Abra o arquivo `config.js` e troque os dois `COLE_AQUI` por esses valores.

### Cadastro por e-mail
Por padrão, o Supabase manda um e-mail de confirmação para quem cria conta. O envio grátis tem limite baixo (poucos e-mails por hora).
Para testar à vontade, desligue em **Authentication > Sign In / Providers > Email > Confirm email**. Antes de abrir para a turma, ligue de novo ou configure um serviço de e-mail próprio (SMTP).

## Parte 2: GitHub Pages (o site)

1. No GitHub, crie um repositório novo (**New repository**), por exemplo `rede-medicina`. No plano grátis, o GitHub Pages só funciona com repositório **público**. O código não tem nenhuma senha: a chave do `config.js` é pública por natureza e a proteção fica no banco.
2. Clique em **uploading an existing file** e arraste **todos os arquivos e pastas** deste projeto (menos `node_modules`, se existir). Clique em **Commit changes**.
3. Vá em **Settings > Pages**. Em **Source**, escolha **Deploy from a branch**, depois a branch **main** e a pasta **/ (root)**, e clique em **Save**.
4. Em 1 ou 2 minutos aparece o link: `https://SEU-USUARIO.github.io/rede-medicina/`. Volte ao passo 5 da Parte 1 se ainda não tiver colocado esse endereço lá.

## Parte 3: primeiro acesso

- **A primeira conta criada vira administradora.** Então crie a sua conta antes de passar o link para alguém.
- No celular, abra o link e use **Adicionar à tela inicial**. O app ganha ícone e abre em tela cheia.

## Opcional: login com Google
1. Em https://console.cloud.google.com, crie um projeto. Depois vá em **APIs e serviços > Tela de consentimento OAuth** e preencha o básico.
2. Em **Credenciais > Criar credenciais > ID do cliente OAuth**, escolha o tipo **Aplicativo da Web**. Em **URIs de redirecionamento autorizados**, coloque `https://SEU-PROJETO.supabase.co/auth/v1/callback`.
3. Copie o **ID do cliente** e a **Chave secreta** para o Supabase em **Authentication > Sign In / Providers > Google** e ative.
4. No `config.js`, troque `googleLogin: false` por `googleLogin: true`.

## Opcional: domínio próprio
Quando tiver o nome do app e comprar o domínio, configure em **Settings > Pages > Custom domain** no GitHub. Depois atualize a **Site URL** e as **Redirect URLs** no Supabase. Troque também o endereço em `related_applications`, no arquivo `manifest.webmanifest` (é o que evita mostrar o aviso de instalar para quem já instalou).

## Limites do plano grátis
- O Supabase **pausa o projeto depois de 7 dias sem nenhum acesso**. Para reativar, basta clicar em **Restore** no painel. Com a turma usando, isso não acontece.
- 500 MB de banco de dados (muitos milhares de posts e mensagens) e 1 GB de arquivos (fotos e PDFs). Arquivos têm limite de 20 MB cada.
- O plano grátis **não tem backup automático** para você baixar. Antes de abrir para muita gente, vale montar uma cópia de segurança periódica (posso fazer isso numa próxima etapa).
