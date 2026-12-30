# M · Rede social para estudantes de medicina (v0.4)

Site estático (GitHub Pages) + Supabase (banco Postgres, login, arquivos). Tudo no plano grátis.
Nome e logo "M" são provisórios. **Para colocar no ar, siga o [COMO-PUBLICAR.md](COMO-PUBLICAR.md).**

## O que já funciona
- Conta: cadastro com e-mail e senha (18+ e aceite dos Termos), login, sair, **esqueci minha senha**, trocar senha, login com Google (opcional).
- Feed único: texto, foto, arquivo (PDF, Word, PowerPoint, Excel), enquete e quiz; publicar anônimo (escolhendo mostrar ou não a faculdade); Gostei / Não gostei; comentários abertos ou travados (anônimo começa travado; o autor anônimo comenta como "Autor (anônimo)"); salvar; copiar link; apagar; denunciar.
- Marcar pessoas: ao digitar @ num comentário aparece a lista de alunos; o @ vira link para o perfil e a pessoa recebe aviso no sino e no celular (até 10 por comentário). O autor de um post anônimo marca como "Autor (anônimo)".
- Acompanhar publicação: nos três pontinhos de uma publicação de outra pessoa. O sino (e o celular) avisa quando alguém comentar, até a pessoa tocar em "Deixar de acompanhar". Teste: `e2e-acompanhar.js`.
- Comunidade > Estudantes: online agora, vistos recentemente, busca. Quem esconde o status não vê o dos outros.
- Comunidade > Destaques: publicações mais úteis (semana, mês, sempre) e estudantes com mais Gostei na semana.
- Estudar: Praticar (jogos e provas), Materiais, Compras e Vendas. Praticar é o que se responde no app; Materiais é o que os alunos vendem.
- Perguntas entre alunos são publicações comuns do Início. A aba Veteranos (perguntas só para quem já passou por isso) saiu em 23/12/2026; no banco continuam `posts.ask` e `ask_list`, sem uso, para uma possível volta só com alunos verificados.
- Chat 1 a 1 com texto, fotos e arquivos; mensagens temporárias (1 h, 24 h, 7 dias, depois de vistas); apagar mensagem.
- Perfil estilo Instagram, editar perfil, foto de perfil (escolher, tirar, recortar, girar, espelhar ou remover; teste: `e2e-foto-perfil.js`), abas Salvos e Minhas anônimas.
- Selo de verificado (pedido no app, documentos por e-mail, liberação no painel).
- Painel de moderação: denúncias, ocultar/manter/remover, limite de ocultação automática, ver autor real de anônimo (só admin, registrado), selos, moderadores, suspender contas.
- Termos de uso e Política de privacidade (rascunho) em `termos.html`.

## Quiz
- Publicar > **Quiz**: a pessoa escreve a própria pergunta. As perguntas do sistema só existem no jogo: o servidor recusa o código delas e também a cópia do texto (`_quiz_same`).
- Quatro modelos em branco: alternativas, verdadeiro ou falso, foto ("que estrutura é essa?") e o jogo "Quem sou eu?" (pistas abertas uma a uma).
- O autor escolhe o tempo para responder: 1, 6 ou 24 horas (padrão). Cada pessoa tem uma tentativa. Quando o tempo acaba, todos veem a resposta certa, a explicação e as porcentagens, e os comentários abrem sozinhos (antes ficam fechados, contra spoiler). O banco não envia a resposta certa antes disso.
- **As perguntas e respostas ficam só no banco** (tabela `game_questions`), nunca neste repositório, que é público. As imagens e os créditos estão em `quiz/`.
- O quiz é uma publicação comum. No Início aparece resumido (pergunta e botão Responder) enquanto o tempo corre, e sai quando encerra; as alternativas ficam na publicação, e o histórico em Perfil > Meus quizzes.
- Teste no navegador: `node supabase/test/local/e2e-quiz.js`, com o servidor local no ar.

## Jogo de quiz (rodada sozinho e duelo)
- Estudar > Praticar > cartão **Jogo de quiz**. O aluno joga sozinho ou desafia um colega: se os dois estão na tela, começam juntos e cada um vê o progresso e os pontos do outro; se não, o outro joga em até 48 h e o aviso chega no sino.
- Níveis: em Tudo misturado, Variadas ou uma fase do curso (Início do curso, 1º ao 5º semestre, ou Clínico, 6º em diante, como no Caso da Semana), Todos e Fácil têm 10 perguntas, Médio 15 e Difícil 20; uma matéria só, até 10. Difícil só traz difíceis (médias completam se houver menos de 5); Fácil e Médio se completam, sem difíceis; Todos tem no máximo 3 difíceis.
- O relógio é de cada pergunta: leitura (180 palavras por minuto) mais 15 s (fácil), 12 s (médio) ou 10 s (difícil) para pensar, entre 12 e 45 s; foto e pistas, 20 s ou mais. Médio vale x1,5 e difícil x2.
- **Todos os números ajustáveis** (tempos, tamanhos, descanso, trocas, limites) ficam na função `_game_cfg`, no `schema.sql`.
- Cada conta vê no máximo 100 perguntas diferentes por dia (jogo, sorteio e quizzes respondidos). O limite só barra partida nova, nunca corta uma começada; um duelo recebido espera até o dia seguinte.
- A certa e a explicação aparecem só logo depois de responder; não há gabarito no fim da rodada.
- `game_qstats` guarda o acerto da primeira vez de cada aluno (sem contas de teste). No SQL do Supabase, `select * from game_level_check` lista as perguntas cujo acerto real não combina com o nível, a partir de 30 respostas.
- Descanso: a pergunta que a pessoa viu (no jogo, no sorteio para publicar ou num quiz da Comunidade) só volta depois de 30 dias (`game_seen`). Com poucas descansadas a rodada fica mais curta; com menos de 5, repete as mais antigas e avisa. Sair no meio gasta só as que apareceram.
- **Desafio Mestre:** abre no nível 4, sem perguntas fáceis, até 30 perguntas (5 médias e depois só difíceis), cada acerto seguido aumenta o multiplicador (x1, x1,5, x2, x2,5, x3), vale até 500 XP, 15 acertos dão a coroa ao lado do nome no ranking até o fim da semana (rodada comprada não vale), acaba no terceiro erro (quarto, com vida extra), sair ou perder o foco por 2 segundos com a pergunta na tela custa a pergunta e uma vida já na primeira vez, 3 tentativas por dia.
- Pontos: 1000 a 500 pela rapidez, mais 100 por acerto seguido (até 500), vezes o nível da pergunta. Pontos viram XP, níveis, medalhas, dias seguidos, ranking da semana (10 primeiras rodadas de cada dia) e ligas, que viram na segunda-feira.
- **Rodadas por dia:** 3 grátis até o nível 3, 2 no nível 4 e 1 do 5 em diante (nível do começo do dia); o Desafio Mestre também gasta uma. Extras (`bonus`, ganhas; `bought`, compradas) ficam guardadas em `game_wallets`. A comprada dá XP, mas não conta no ranking. Cada rodada dá no máximo 150 XP (500 no Desafio Mestre).
- **Fichas de desafio:** desafiar gasta 1 (guarda até 5); terminar uma rodada dá 1 e vencer um duelo dá mais 1. Desafio que não começa devolve a ficha. No máximo 3 duelos abertos por pessoa.
- **Baú da sorte:** sorteado na 1ª rodada grátis do dia de quem aparece no ranking (35%, 70% no pódio, metade para quem já tem muito), até 3 por semana. O banco decide o prêmio e a roleta só mostra. Numa rodada extra, 80% de acertos dão um baú de prêmio conhecido, um por dia. Baú nunca é vendido, e rodada comprada nunca entra em sorteio.
- **Sair do ranking:** quem sai (`game_stats.hidden`) não aparece em lista nenhuma e não muda de liga; a pontuação da semana continua guardada.
- As regras ficam no banco (seção "Jogo de quiz" do `schema.sql`): ele entrega uma pergunta por vez, conta o tempo e só mostra a certa depois da resposta. Telas: `jogo.js` e `jogo.css`.
- **Para atualizar um banco que já existe:** rode `supabase/jogo.sql` (tudo o que o jogo e o quiz mudam, sem mexer nas perguntas) **antes** de publicar os arquivos do site. Num banco novo: `schema.sql` e depois as perguntas. Quem mexe no jogo dentro do `schema.sql` roda `node supabase/gera-jogo.js` para refazer o `jogo.sql`.
- **Mais perguntas:** num arquivo JSON fora do repositório (campos `id`, `kind`, `level`, `subject`, `topic`, `sem`, `q`, `options`, `answer`, `explain`, `img`), rode `node supabase/gera-jogo.js perguntas /caminho/perguntas.json > /tmp/perguntas.sql` e execute o SQL no Supabase. Só acrescenta ou corrige; para tirar uma, `active = false`. Um tema aparece com 5 perguntas ou mais.
- Testes: `npm test` e, com o servidor local no ar, `e2e-jogo.js`, `e2e-jogo-falhas.js`, `e2e-jogo-niveis.js` e `e2e-jogo-premios.js` em `supabase/test/local/` (podem rodar juntos, cada um com seu banco e porta). Usam perguntas inventadas: `node supabase/test/banco.js | psql ...` carrega no banco local. Com `BANCO=/caminho/perguntas.json` usam as verdadeiras, e `npm test` confere que nenhuma aparece nos arquivos do repositório.

## Plantão de Três
- Estudar > Praticar > cartão **Plantão de Três**. Juntar 3 peças do corpo humano, livre: toda peça conta, e cada fase é uma parte do corpo no mapa, seis por tema (Corpo, Digestório, Esqueleto, Sangue). Os objetivos se revezam (`MODES`): juntar peças, atender um pedido, limpar obstáculos e levar pacientes até a saída.
- Fase vencida: a Boneca (`boneca.js`, a mesma do Giro Vital) comemora e conta a curiosidade da peça mais juntada, com a boca seguindo as letras do texto (`speech` no trinca.js). Tocar no balão mostra tudo de uma vez. Acabaram as jogadas: uma pergunta do banco do quiz. Acertou, volta com mais 6 jogadas; errou, é game over. Sem internet ou no máximo de perguntas do dia, a pergunta sai das curiosidades do próprio jogo.
- Peças especiais trocadas entre si dão uma explosão maior. Jogadas que sobram viram choques no fim da fase, e fases vencidas em seguida sem pergunta fazem a próxima começar com peças de choque.
- 10 medalhas (bronze, prata e ouro) e 3 missões por dia, iguais para todos; cada missão dá uma peça de choque. Ficam no aparelho, como o recorde.
- A partida fica guardada no aparelho a cada jogada (`game`, em `keep` e `resume` no trinca.js): se o celular fechar o app, o mapa oferece "Continuar".
- Mapa (`trinca-mapa.js`): a Boneca caminha de fase em fase, de costas quando avança e de frente quando volta. O chão é uma imagem por tema (`trinca-chao*.webp`) vista em perspectiva por WebGL, com saída em canvas comum quando o aparelho não tem; os órgãos estão em `trinca-marcos*.webp`. De perto, o mesmo mapa é o fundo da partida, parado. Feitos em `arte/plantao/chao.py` e `marcos.py`.
- Cada fase dá de 1 a 3 estrelas (`starsOf`). Quem perde tenta a mesma fase de novo.
- Vibração (Android; site não vibra no iPhone): um ritmo por peça em `BUZ` no trinca.js; liga e desliga no menu do troféu (`m_vib` = 0, vale para todos os jogos).
- Voltas pares do mapa: uma doença por lugar (`ILLS` no trinca-dados.js), com os causadores em `trinca-germes.webp` (`arte/plantao/germes.py`).
- Som: o botão passa por música e sons, só sons (`m_mus` = 0) e nada (`m_som` = 0). A música de cada tema (`trinca-som*.mp3`) sai de `arte/plantao/musica.py`; fontes e licenças em `arte/plantao/FONTES-SONS.md`.
- Sem ranking: ranking é só do jogo de quiz.
- Visual em 3D fingido: peças já vêm prontas em imagem (`trinca-pecas.webp`), feitos em `arte/plantao` (`celulas.py` e `orgaos.py`: tecidos e ossos realistas, sem rostinho; `render.py --antigo` refaz o desenho brilhante de antes). Nos ossos, a forma é a real e a cor muda de peça para peça, para dar para jogar. O palco (queda, raios, explosões) é um canvas só, que para de desenhar com o tabuleiro parado e baixa a nitidez em celular lento.
- Cada tema tem dois formatos de tabuleiro (`MAPS`). Placas de gordura aparecem no Corpo e no Sangue da fase 3 em diante e quebram com explosão ao lado.
- Peças especiais: 4 em linha dá choque (linha ou coluna, no sentido da troca), L ou T dá cápsula (5 x 5 em volta), quadrado de 4 dá ambulância (vai até um obstáculo) e 5 em linha dá coringa (todas as iguais).
- Caixa surpresa: há sempre uma no tabuleiro e cada vez sai um efeito diferente (`BOXES`), como o glóbulo que corre atrás das peças iguais. Célula-tronco: muda de peça a cada jogada, nas fases de pedido.
- Peças presas (muco no Digestório, gesso no Esqueleto) aparecem da fase 3 em diante: não se arrastam e soltam ao combinar ou com explosão.
- Regras e telas em `trinca.js` e `trinca.css`; temas, textos e desenhos em `trinca-dados.js`; a pergunta em `supabase/trinca.sql` (rode depois do `schema.sql`), que só mostra a certa depois da resposta. Não vale para a liga do quiz nem para prêmio.
- Testes: `node --test supabase/test/trinca.test.js` e, com `trinca.sql` e `test/banco.js` no banco local e o servidor no ar, `node supabase/test/local/e2e-trinca.js`.

### Giro Vital (Estudar > Praticar) e figurinhas do chat

- Dica no fim de cada fase (`tip_next` e `tip_list`, no `schema.sql`): a resposta de uma pergunta do quiz ou uma frase própria sobre uma questão do Revalida (tabela `reval_hints`, conteúdo só no banco). No máximo 10 por dia; no quiz sozinho, até 2 perguntas por rodada vêm das dicas. Dica dos últimos 30 dias não cai no duelo nem no Desafio Mestre. Teste: `node supabase/test/local/e2e-giro-dicas.js`.
- Três tambores giram e 3 iguais em linha dão ponto. **Não juntou, perdeu o giro.** Em 1 de cada 10 giros sai o empurrão da sorte: a pessoa move uma coluna (seta ou dedo) para salvar. Não há aposta, moeda nem dinheiro. 4 temas de 5 fases; cada acerto conta uma curiosidade; 3 acertos seguidos abrem a Festa da Capi.
- **Pergunta que vale giro** (`QUEST` no giro-dados.js, 20 por tema): a cada 2 giros perdidos na fase. Certo devolve 1 giro; errado mostra a certa e o porquê. As já acertadas voltam menos. As metas subiram 3 pontos junto, para quem acerta 6 de cada 10 vencer tanto quanto antes.
- **Boneca gigante** (1 de cada 5 acertos): cresce e ocupa a coluna toda. **Cascata**: as peças que acertaram explodem e caem outras; novo acerto vale x2, depois x3. **Pergunta que dobra**: botão no cartão da curiosidade; certo dobra os pontos do giro, errado não tira nada. A meta das fases conta com isso: quem responde vence bem mais (`ASK` no giro-dados.js, na mesma ordem de `facts`).
- **Vibração** (`VIB` e `shake` no giro.js): cada momento da rodada tem o seu ritmo, junto com a animação. Botão no alto; a chave `m_vib` do aparelho vale também para o Plantão de Três. O Safari do iPhone não vibra, e lá o botão não aparece.
- **Palco giratório** (`stand`, `lay` e `level` no giro.js; cenas em `stage`, giro-dados.js): os 4 níveis em roda, com as 5 fases do nível da frente embaixo. **Rodada**: o cartão da curiosidade passa por cima da máquina só com os tambores parados; `near` liga o suspense do 3º tambor quando os dois primeiros já mostram um par (não muda o sorteio, só a demora). O efeito 3D é desenho em 2D, porque a perspectiva do navegador embaça.
- **Paciente**: um por fase (`PATIENTS`, pessoas inventadas); o rosto e o monitor melhoram com os pontos e a fase vencida é a alta. Só desenho, não muda a regra. **Hospital**: 12 partes (`HOSP`), cada uma pede um total de estrelas e só dá para erguer uma por dia; pronto, dá a figurinha "Meu hospital". Fica no aparelho (`hn`, `hd`).
- A Boneca (chihuahua médica) é um desenho só, `boneca` no giro-dados.js: parada nas figurinhas, em movimento no jogo (`ACT` e `doll` no boneca.js). Figurinha que muda de nome entra em `WAS`, para as mensagens antigas continuarem aparecendo. A conta do dono do app recebe todos os prêmios: o código só guarda um resumo numérico do id (`owner`, no giro-dados.js). No Plantão de Três ela tem todas as roupas e todas as fases abertas, sem contar como vencidas.
- Endereços: `#giro` (tela inicial), `#giro/fase` (jogando) e `#giro/figs` (coleção). Tocar numa figurinha ganha abre grande, com salvar (PNG 512 x 512 transparente), mandar para outro app (imagem com fundo branco), publicar e enviar no chat.
- Na publicação, a figurinha é a última linha do texto (`Figurinha: <nome>`), como no chat: não muda o banco. O servidor não confere se a pessoa ganhou a figurinha.
- Dificuldade (simulada em `giro.test.js`): cerca de 65% de chance de vencer a 1ª fase de primeira e 10% a última. Quem perde tenta de novo com até 2 giros a mais.
- A primeira fase vencida **do dia** dá uma volta na roleta. As 8 fatias têm a mesma chance (2 figurinhas, 1 foto, 3 ajudas, 2 sem nada) e **só dão prêmio de brincadeira**. Desconto nunca sai da roleta.
- O prêmio da roleta é sorteado no começo do giro e fica guardado (`due`) até aparecer: quem sai no meio recebe ao voltar. Quem vence e volta sem girar encontra a roleta na tela inicial do jogo.
- Falhas já corrigidas do Giro e do Plantão (celular deitado, partida e prêmio perdidos): `node supabase/test/local/e2e-jogos-bugs.js`, com `trinca.sql` no banco e o servidor no ar.
- Regras e telas em `giro.js` e `giro.css`; textos e desenhos em `giro-dados.js`; fotos de domínio público (Wikimedia Commons) em `giro/`. Tudo fica guardado no aparelho (`m_giro_<id>`), sem banco de dados: se um dia valer desconto, o servidor precisa conferir.
- A figurinha vai no chat como texto (`Figurinha: Oi!`), que o app troca pelo desenho. Por isso o nome de uma figurinha publicada não pode mudar.
- Testes: `node --test supabase/test/giro.test.js` e, com `schema.sql` e `demo.sql` no banco local e o servidor no ar, `node supabase/test/local/e2e-giro.js` e `e2e-figurinhas.js`.

## Caso da Semana
- Estudar > Praticar > cartão **Caso da Semana**. Dois pacientes por semana, um em cada trilha (início do curso e clínico), iguais para todos, com até 5 pistas e 8 respostas para tocar. Abrem no domingo e ficam até sábado. Errar ou pedir outra pista gasta uma tentativa. O resultado vai para o WhatsApp sem entregar a resposta.
- Até 27/12/2026 o caso era diário, com um a mais aos domingos (trilha `sem`). Pontos e medalhas dessa época continuam valendo; as medalhas antigas só aparecem para quem ganhou. Os casos `sem` que sobraram saem na trilha clínica.
- Pontos: 500 na 1ª pista, 100 a menos a cada tentativa. As medalhas são calculadas das partidas guardadas (`_caso_medals`). Pontos e medalhas são só do Caso da Semana, fora da liga e dos prêmios.
- Quem abre `#caso` sem ter conta vê a primeira pista e volta para o caso depois de entrar.
- Regras no banco (`supabase/caso.sql`), telas em `caso.js` e `caso.css`. Não gasta rodada do jogo de quiz nem dá pontos na liga.
- **Para ligar:** rode `supabase/caso.sql` depois do `schema.sql` (e de novo sempre que rodar o `schema.sql`). Sem isso, ou sem caso ativo, o cartão não aparece.
- **Os casos não ficam neste repositório, que é público.** Entram na tabela `caso_bank` com `active = false`; ative cada um depois da revisão de um médico ou professor. Quando acabam os inéditos, volta o que saiu há mais tempo.
- Testes: `node --test supabase/test/caso.test.js` e, com `caso.sql` e `test/caso-exemplo.sql` no banco local e o servidor no ar, `node supabase/test/local/e2e-caso.js`.

## Provas do Revalida (pacote pago)
- Estudar > Praticar > cartão **Provas do Revalida**. Quem compra (uma vez, por Pix ou cartão) abre as provas oficiais do Inep: **Fazer a prova** (5 horas, a certa só no fim) ou **Treinar** (a certa na hora, sem relógio). Questão anulada não conta.
- Compra: `supabase/produtos.sql` (o que o próprio app vende, sem comissão de vendedor). Provas: `supabase/revalida.sql`. Telas: `revalida.js` e `revalida.css`. Rode os dois SQL depois do `schema.sql`; se a função `pagamento` ainda for a antiga, publique a nova.
- **As questões e o gabarito não ficam neste repositório, que é público.** `node supabase/gera-revalida.js provas.json > /fora/daqui.sql` escreve o SQL que as carrega.
- O pacote entra fora de venda. Para vender: `update app_products set active = true where key = 'revalida'`, com a chave `app_sales` ligada (não depende do pagamento da loja).
- Fonte: Inep, licença CC BY-ND 3.0: texto igual ao do caderno, com a fonte em cada tela. Foto creditada a livro fica de fora.
- **Enare:** pacote separado e mais barato (produto `enare`, tela `#enare`), com as provas de acesso direto da Ebserh. Usa os mesmos arquivos; no JSON, cada prova leva `product: 'enare'`, `minutes: 240` e 5 alternativas. Comprar um pacote não abre o outro. O site do Enare tem a mesma licença (CC BY-ND 3.0). Só entram edições com gabarito definitivo publicado: 2020/2021 e 2021/2022.
- Testes: `node --test supabase/test/revalida.test.js` e, com o servidor local no ar, `node supabase/test/local/e2e-revalida.js`.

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
- **Ponto de novidades:** bolinha em Início (posts novos), em Estudar (anúncios novos), número em Estudar (duelos, pedidos, vendas e acessos liberados) e número em Mensagens. No feed aparece o aviso "1 publicação nova".
- **Fluidez:** barra inferior com nomes, botão Publicar/Anunciar, transições entre telas, Gostei/enquete respondem na hora, mensagem aparece na hora ao enviar, carregamento em esqueleto, erro com "Tentar de novo", rolagem mantida ao voltar, foto ampliada, aviso sem internet, carregar mais automático.
- **Pagamento dentro do app (feito na v0.4):** a tabela `orders` já tem `payment_method`, `payment_ref`, `payment_status` e `fee_amount`; a função `_release_order` é a que o retorno do gateway (Mercado Pago) chama. A comissão fica em `settings.shop_fee_percent`.

## Como atualizar um site que já está no ar
1. Supabase > SQL Editor: rode o `supabase/schema.sql` novo inteiro (não apaga dados).
2. Opcional: rode `supabase/demo.sql` de novo para criar os materiais de exemplo.
3. Suba os arquivos novos no GitHub (o GitHub Pages atualiza sozinho).

## Segurança
- Todas as tabelas com RLS ligado e sem acesso direto: o app só chama funções do banco (`supabase/schema.sql`), que conferem quem está logado.
- Post anônimo: o autor nunca sai do banco, exceto em `admin_reveal` (só admin, gravado em `audit_log`). Moderadores não veem.
- Envio sem repetição: publicação, comentário, mensagem e anúncio passam por `send_once`, com um código por tentativa (tabela `sent_keys`, apagada depois de 1 dia). Se a internet cair depois de salvar, tentar de novo não duplica.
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
- Notificações: `node supabase/test/local/e2e-notificacoes.js`, com o servidor local no ar com `SW=1`.
- Tela da publicação (comentários à vista e apagar com confirmação): `node supabase/test/local/e2e-publicacao.js`, com o servidor local no ar.
- App inteiro no navegador: num banco com `stubs.sql` + `schema.sql` + `demo.sql`, rode `TEST_DB=... npm run dev` (abre em http://localhost:8787 com as funções reais do banco) e depois `npm run e2e` e `node supabase/test/local/e2e-extra.js` (precisam do Playwright). Atualização automática: `node supabase/test/local/e2e-atualizar.js`, com o mesmo servidor no ar.

## Ainda falta
- Nome, logo e domínio definitivos.
- App nas lojas (empacotar com Capacitor), com login Apple, notificações push e aviso de print.
- Revisão jurídica dos Termos, excluir conta pelo app, rotina de backup.
- Backlog: filtro do feed por faculdade e por matéria/semestre (na loja já existe), comunidades/grupos, chat em grupo.
