-- =====================================================================
--  MAIS 20 ALUNOS DE TESTE (inventados), conversando com os 20 primeiros.
--  Rode depois do demo-alunos.sql e do demo-agentes.sql.
--  Mesma senha (demo1234) e mesma marca: o demo-remover.sql apaga todos.
--  Fotos: node supabase/demo-alunos-fotos.js
-- =====================================================================
select demo.carregar($j${
"alunos":[
["sabrina","Sabrina Duarte","UNINORTE","2º semestre","Anatomia de dia, série de médico à noite.",0],
["taina","Tainá Ribeiro","UPE","3º semestre","Maranhense em Ciudad del Este. Fisio é meu xodó.",0],
["jessica","Jéssica Monteiro","UCP","6º semestre","Saúde da família e muito café.",1],
["marina","Marina Coutinho","UPAP","5º semestre","Sempre com um livro aberto. Imuno me desafia.",0],
["daniela","Daniela Arruda","UNA","9º semestre","Dermato no futuro, protetor solar no presente.",1],
["raquel","Raquel Simões","UNIDA","10º semestre","Internato. Clínica médica e gargalhada alta.",1],
["bianca","Bianca Teles","U. Sudamericana","4º semestre","Danço e decoro fármacos no mesmo ritmo.",0],
["lorena","Lorena Fontes","UMAX","1º semestre","Caloura de Santa Catarina. Tudo é novidade!",0],
["amanda","Amanda Viana","U. del Pacífico","7º semestre","Psiquiatria e poesia.",0],
["elisa","Elisa Brandt","UNINORTE","8º semestre","Segunda graduação, primeira paixão: pediatria.",0],
["andre","André Lacerda","UPE","7º semestre","Trilha no fim de semana, Gastro na semana.",0],
["igor","Igor Nascimento","UCP","3º semestre","Monitor de ninguém, aluno de todos.",0],
["samuel","Samuel Pacheco","UNA","8º semestre","Neuro, xadrez e silêncio na biblioteca.",1],
["renan","Renan Vasques","UMAX","6º semestre","Pai do Theo e estudante nas horas que sobram.",0],
["fabio","Fábio Guerra","UPAP","9º semestre","Ortopedia. Já engessei meu irmão para treinar.",0],
["mateus","Mateus Leal","U. Sudamericana","2º semestre","Bioquímica com pagode de fundo.",0],
["danilo","Danilo Freitas","UNIDA","5º semestre","Organizado até demais. Planilha para tudo.",0],
["hugo","Hugo Sarmento","UPE","11º semestre","Internato na emergência. Pergunte sem medo.",1],
["joao","João Vitor Amaral","UNINORTE","1º semestre","Primeiro da família na Medicina.",0],
["arthur","Arthur Peixoto","U. del Pacífico","4º semestre","Guitarra, Patologia e pouca luz.",0]],
"posts":[
{"u":"taina","min":172,"t":"Oi, gente! Cheguei agora por aqui 👋 Sou do 3º semestre em Ciudad del Este. Quem mais é do 3º? Bora trocar resumo e sofrimento!","l":17,"c":[["leandro",6,"3º aqui também! Bem-vinda. O sofrimento está garantido"],["beatriz",11,"Eu! Estamos montando um grupo de ácido-base na terça, quer entrar?"],["taina",15,"Quero muito! Ácido-base ainda parece outro idioma para mim"],["beatriz",19,"Então vem. O Leandro explica errado e eu corrijo 😂"],["leandro",22,"Eu li isso, Beatriz"],["igor",48,"Também sou do 3º! Cabe mais um?"],["beatriz",55,"Cabe! A Yasmin vai precisar de um apito maior"]]},
{"u":"hugo","min":146,"t":"🎓 Pergunte a um veterano · emergência\n\nEstou no 11º, rodando na urgência. Podem perguntar o que quiserem: rotina, medo, o que estudar antes.","l":21,"c":[["joao",8,"Você já congelou na frente de um paciente?"],["hugo",14,"Já, no primeiro dia. Respirei, falei em voz alta o que estava vendo e chamei o residente. Pedir ajuda é parte do atendimento."],["joao",18,"Isso me deixou mais tranquilo do que você imagina"],["andre",35,"O que revisar antes de começar?"],["hugo",41,"ABCDE do trauma, ECG básico e dor torácica. Com isso você já entende metade da conversa da equipe."],["eduardo",60,"Acrescento sutura. E tênis confortável!"],["hugo",66,"O tênis é mais importante do que a sutura, Eduardo"]]},
{"u":"marina","min":121,"t":"Procuro dupla de estudo 📚\nMatéria: Imunologia\nQuando: quarta e sexta, 19h, online\nSou do 5º semestre. Citocinas estão ganhando de mim por goleada.","l":13,"c":[["patricia",9,"Imuno é a minha praia! Quarta eu posso"],["marina",13,"Sério? Você salvou meu semestre"],["patricia",17,"Calma, primeiro a gente enfrenta as interleucinas"],["danilo",40,"Fiz uma planilha com todas: quem produz e o que faz. Posso mandar"],["marina",44,"Danilo, uma planilha de citocinas é a coisa mais bonita que já li aqui"]]},
{"u":"igor","min":98,"t":"💬 Conversa da semana · 3º semestre\n\nQual foi o assunto que finalmente fez sentido para vocês? O meu foi potencial de ação, depois de desenhar o gráfico umas dez vezes.","l":15,"c":[["taina",10,"Curva de dissociação da hemoglobina! Entendi pensando em entrega: o tecido que trabalha mais recebe mais oxigênio"],["igor",16,"Nossa, vou roubar essa explicação"],["leandro",28,"Contracorrente no rim. Demorou três vídeos e uma pizza"],["taina",33,"A pizza foi essencial para o raciocínio?"],["leandro",36,"Foi o fator limitante"]]},
{"u":"raquel","min":74,"t":"Curiosidade: qual área vocês pensam em seguir hoje?","o":["Clínica médica","Cirurgia","Pediatria","Ginecologia e obstetrícia","Outra área","Ainda não faço ideia"],"v":[5,6,4,3,4,6],"l":12,"c":[["fabio",5,"Ortopedia entra em Cirurgia ou em Outra?"],["raquel",8,"Ortopedia entra em marcenaria, Fábio"],["fabio",11,"Eu devia me ofender, mas ri"],["elisa",30,"Pediatria desde sempre!"],["isabela",37,"Elisa, finalmente alguém do meu time"],["lorena",52,"Entrei querendo uma e já mudei três vezes"]]},
{"u":"andre","min":52,"t":"Estão dizendo que a cantina vai ter suco de maracujá na semana de provas para acalmar o pessoal. Quem espalhou isso merece um prêmio.","l":16,"f":11,"c":[["mateus",7,"Se vier em balde eu apoio"],["amanda",15,"Como futura psiquiatra, aprovo a iniciativa e peço dois"],["murilo",24,"Primeiro a chipa, agora o maracujá. Essa cantina tem planos"]]},
{"u":"bianca","min":31,"t":"Coloquei os anti-hipertensivos em ritmo de forró e nunca mais esqueci um. Tirei a maior nota da turma na provinha de hoje! 🎶","l":19,"c":[["gabriel",4,"Precisamos desse áudio com urgência"],["bianca",8,"Só se você cantar o refrão dos betabloqueadores"],["gabriel",11,"Negócio fechado. Terminou em olol, eu canto"],["arthur",19,"Faço a guitarra. Nasce uma banda"]]},
{"u":"joao","min":14,"t":"Dúvida de calouro: quem faz a mielina é sempre a célula de Schwann? Vi outro nome no livro e me confundi todo.","l":9,"c":[["samuel",3,"Depende do lugar. No sistema nervoso periférico é a célula de Schwann. No central é o oligodendrócito."],["joao",5,"Aaah, por isso os dois nomes! E tem diferença entre eles?"],["samuel",8,"Tem. A de Schwann cuida de um pedaço de um axônio só. Um oligodendrócito atende vários ao mesmo tempo."],["lorena",10,"Eu tinha a mesma dúvida e estava com vergonha de perguntar. Obrigada, João!"],["joao",12,"Vergonha a gente divide, Lorena 😂"]]}],
"com":[
["Fui à biblioteca para estudar Patologia","arthur",110,"Uma página bem lida vale mais do que dez sublinhadas. Também tô em Patologia, posso entrar nesse capítulo de inflamação?"],
["Fui à biblioteca para estudar Patologia","yasmin",104,"Pode! Mas o celular também vai para a minha bolsa"],
["Fui à biblioteca para estudar Patologia","arthur",101,"Justo. Levo as canetas do Caio de volta, desorganizadas"],
["Como vocês estudavam nas férias","elisa",92,"Eu via uma aula curta de manhã e pronto, o resto do dia era meu. Sem culpa mesmo!"],
["Como vocês estudavam nas férias","leticia",88,"Elisa, o sem culpa é a parte que preciso treinar"],
["uso pesado de álcool","lorena",77,"Votei no chute consciente. Ansiosa pela explicação amanhã!"],
["uso pesado de álcool","rafael",71,"Chute consciente é quase raciocínio clínico, Lorena"],
["Procuro mais uma pessoa para o grupo de Fisio","taina",140,"A Beatriz me chamou no outro post, tô dentro!"],
["Procuro mais uma pessoa para o grupo de Fisio","leandro",136,"Boa! Já temos gente para um debate oficial"],
["esqueço tudo de Anatomia em três dias","lorena",66,"Vinícius, também sou do 1º. Podemos fazer chamada oral um para o outro?"],
["esqueço tudo de Anatomia em três dias","vinicius",61,"Bora! Amanhã, plexo braquial. A Carolina é a juíza"],
["esqueço tudo de Anatomia em três dias","fabio",45,"Dica de quem quer Ortopedia: aprende osso primeiro. O resto se prende nele, literalmente."],
["Hipertrofia é o aumento do número","mateus",58,"Errei bonito essa. Achei que era tudo a mesma coisa"],
["Hipertrofia é o aumento do número","leandro",54,"Bem-vindo ao clube, Mateus. Eu errava toda vez"],
["corrida leve no domingo","andre",40,"Se virar trilha eu organizo! Se for no asfalto, eu só torço"],
["corrida leve no domingo","otavio",36,"André, começa torcendo e no mês que vem corre com a gente"]],
"chat":[
["taina","beatriz",[["beatriz",130,"Oi, Tainá! O grupo é terça, 20h, por vídeo"],["taina",126,"Perfeito! Preciso ler algo antes?"],["beatriz",124,"Só a parte de pH e bicarbonato. O resto a gente constrói junto"],["taina",30,"Li! E entendi uns 60%. Isso é bom?"]]],
["marina","patricia",[["patricia",100,"Quarta 19h então? Começamos por IL-1, IL-6 e TNF"],["marina",97,"As três da febre, né?"],["patricia",95,"Isso! Viu? Você já sabe mais do que acha"],["marina",22,"Já imprimi a planilha do Danilo, tá linda"]]],
["joao","hugo",[["joao",115,"Hugo, obrigado pela resposta no post. Sou o primeiro da família na Medicina e às vezes parece que não vou dar conta"],["hugo",108,"João, quase todo mundo sente isso, inclusive eu no 11º. Você não precisa dar conta de tudo hoje, só da aula de amanhã"],["joao",105,"Vou anotar isso no caderno"],["hugo",17,"E quando travar em alguma matéria, me chama"]]],
["bianca","arthur",[["arthur",12,"Sério sobre a banda. Que tom é o forró dos anti-hipertensivos?"],["bianca",9,"Ré maior, porque é o único que eu consigo cantar 😂"],["arthur",6,"Mando a base hoje à noite"]]],
["lorena","carolina",[["lorena",60,"Oi, Carolina! O Vinícius disse que você é a juíza da chamada oral"],["carolina",57,"Descobri agora esse cargo! Aceito. Amanhã depois da aula?"],["lorena",55,"Combinado. Pega leve no plexo braquial, por favor"]]],
["danilo","renan",[["renan",90,"Danilo, como você organiza a semana? Com o bebê em casa eu só tenho 1 hora à noite"],["danilo",84,"Então a hora precisa ser só de questões. Teoria vai em áudio, no caminho da faculdade"],["renan",80,"Genial. O Theo dorme ouvindo Farmacologia"],["danilo",33,"Futuro residente. Te mando meu modelo de planilha"]]]],
"loja":[
{"u":"danilo","min":4300,"cat":"outro","title":"Planilha de estudos para o semestre","d":"Planilha que eu uso toda semana: divide as matérias, marca revisões em 1, 7 e 30 dias e mostra o que está atrasado.","s":"Organização","sem":5,"p":15000,"pv":"Vem com um exemplo preenchido e um vídeo curto explicando.","r":[["renan",5,"Mudou minha rotina com um bebê em casa."],["marina",5,"Finalmente sei o que revisar."]]},
{"u":"samuel","min":2800,"cat":"resumo","title":"Pares cranianos em 12 páginas","d":"Resumo meu com função, trajeto e teste no exame físico de cada par craniano, com um esquema por página.","s":"Neuroanatomia","sem":3,"p":22000,"pv":"Exemplo: como testar o acessório? Elevar os ombros e girar a cabeça contra resistência.","r":[["taina",5,"Claro e direto ao ponto."],["amanda",4,"Muito bom, queria mais casos."]]},
{"u":"hugo","min":1500,"cat":"monitoria","title":"Monitoria: primeiros dias na emergência","d":"Uma hora de conversa por vídeo para quem vai começar o internato: ABCDE, dor torácica e como apresentar um caso.","s":"Urgência","sem":10,"p":90000,"r":[["raquel",5,"Queria ter feito antes de começar."]]}]
}$j$::jsonb);
select demo.quiz(3);
update public.profiles set last_seen = public._now() - floor(5 + random() * 900)::bigint * 60000 where id in (select id from demo.alunos);
update public.profiles set last_seen = public._now() + 1300 * 60000 where id in (select id from demo.alunos order by random() limit 12);
