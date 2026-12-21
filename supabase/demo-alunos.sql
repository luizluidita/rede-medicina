-- =====================================================================
--  20 ALUNOS DE TESTE (inventados) para ver o app com movimento:
--  questão do dia, dupla de estudo, pergunte a um veterano, conversa da
--  semana, posts, reações, conversas no chat e materiais.
--  E-mails nome@exemplo.com, senha de todos: demo1234. Nenhum é moderador ou admin.
--  Fotos: rode depois supabase/demo-alunos-fotos.js.
--  Para apagar tudo: demo-remover.sql. Apague antes de divulgar o app.
-- =====================================================================
do $do$
declare
  t bigint := public._now(); m bigint := 60000;
  -- usuário, nome, faculdade, semestre, bio, minutos desde o último acesso (negativo = fica online por esse tempo), verificado
  people jsonb := $j$[
["rafael","Rafael Nogueira","UPAP","9º semestre","Quase no internato. Tiro dúvida de clínica e ECG.",-4320,1],
["beatriz","Beatriz Moura","UNINORTE","3º semestre","Fisio, café e marca-texto. De Cuiabá para Assunção.",-4320,0],
["gabriel","Gabriel Teixeira","UPE","5º semestre","Ciudad del Este. Farmaco no Anki todo dia.",25,0],
["larissa","Larissa Campos","UCP","2º semestre","Sobrevivendo à Anatomia em Pedro Juan.",-4320,0],
["felipe","Felipe Barros","UPE","7º semestre","Monitor de Semiologia. Quer ser intensivista.",-4320,1],
["isabela","Isabela Prado","UNA","10º semestre","Internato em Assunção. Pediatria no coração.",90,1],
["caio","Caio Menezes","UPAP","4º semestre","Futebol na terça, Patologia no resto da semana.",12,0],
["renata","Renata Queiroz","UCP","6º semestre","Faço mapas mentais de tudo.",-4320,1],
["vinicius","Vinícius Prates","U. Sudamericana","1º semestre","Calouro em Pedro Juan. Aceito dicas!",40,0],
["aline","Aline Figueiredo","UNINORTE","8º semestre","Gineco e obstetrícia. Plantonista de chimarrão.",300,0],
["eduardo","Eduardo Sampaio","UMAX","11º semestre","Internato na cirurgia. Durmo pouco, respondo tudo.",180,1],
["patricia","Patrícia Lacerda","U. Sudamericana","5º semestre","Micro e Imuno. Baiana na fronteira.",8,0],
["henrique","Henrique Bastos","UPE","2º semestre","Bioquímica ainda vai me vencer.",-4320,0],
["yasmin","Yasmin Tanaka","UNA","4º semestre","Resumos coloridos e letra bonita.",55,0],
["leandro","Leandro Pires","UCP","3º semestre","Ciudad del Este. Estudo melhor de madrugada.",600,0],
["carolina","Carolina Rezende","UPAP","1º semestre","Primeiro semestre e já perdida na Histologia.",15,0],
["murilo","Murilo Assunção","U. del Pacífico","6º semestre","Neuro é vida. Toco violão mal.",1500,0],
["natalia","Natália Borges","UNIDA","7º semestre","Iniciação científica em microbiologia.",120,0],
["otavio","Otávio Mendonça","UMAX","8º semestre","Cardio. Corro 5 km para esquecer a prova.",-4320,0],
["leticia","Letícia Furtado","UNIDA","2º semestre","Curitibana, atlética e grupo de estudo.",200,0]]$j$;
  -- u autor, h horas atrás, t texto, o opções, v votos por opção, l gostei, d não gostei, f fofoca, a anônimo (1), c comentários [quem, minutos depois, texto]
  posts jsonb := $j$[
{"u":"rafael","h":157,"t":"🩺 Questão do dia · FÁCIL (1º ao 3º semestre)\n\nHomem de 27 anos cai de moto e fratura o meio do úmero. Agora não consegue estender o punho nem os dedos (\"mão caída\"). Qual nervo foi lesado?\n\nVote antes de abrir os comentários!","o":["Mediano","Ulnar","Radial","Axilar"],"v":[2,1,12,2],"l":13,"c":[["larissa",40,"Essa caiu na minha prova de Anatomia!"],["vinicius",95,"Votei no axilar... errei né?"],["rafael",750,"GABARITO: Radial. Ele passa colado no úmero, no sulco do nervo radial, por isso sofre na fratura da diáfise. Como inerva os extensores do punho e dos dedos, a mão cai. O axilar sofre mais na fratura do colo cirúrgico."],["vinicius",770,"Agora não esqueço mais. Diáfise = radial, colo cirúrgico = axilar."]]},
{"u":"beatriz","h":152,"t":"Procuro dupla de estudo 📚\nMatéria: Fisiologia (cardio e renal)\nQuando: terça e quinta à noite, online\nEstou no 3º semestre da UNINORTE. Gosto de resolver questão e explicar em voz alta.","l":8,"c":[["leandro",35,"Tô no 3º também e renal tá me matando. Topo!"],["beatriz",50,"Fechado, te chamei no chat!"],["henrique",300,"Quando chegarem em ácido-base me avisem, quero assistir haha"]]},
{"u":"otavio","h":147,"t":"Lembrete de quem já reprovou por isso: dormir 6 horas antes da prova rende mais do que virar a noite relendo resumo.","l":16,"d":1,"c":[["caio",25,"Precisava ler isso ontem"],["isabela",130,"No internato você vai sentir saudade de dormir 6 horas"]]},
{"u":"felipe","h":133,"t":"🩺 Questão do dia · MÉDIA (4º ao 6º semestre)\n\nHomem de 58 anos, dor no peito em aperto há 40 minutos, suando frio. ECG com supra de ST em DII, DIII e aVF. Qual artéria é a mais provável?","o":["Descendente anterior","Coronária direita","Circunflexa","Tronco da coronária esquerda"],"v":[3,11,2,0],"l":14,"c":[["gabriel",60,"DII, DIII e aVF = parede inferior. Fui de coronária direita."],["caio",140,"Quando pode ser a circunflexa?"],["felipe",745,"GABARITO: Coronária direita, responsável por cerca de 80% dos infartos inferiores. A circunflexa responde por quase todo o resto. Dica de prova: supra maior em DIII do que em DII fala a favor da direita."],["otavio",765,"E sempre pedir V4R! Se tiver infarto de ventrículo direito, nitrato pode derrubar a pressão."],["caio",790,"Que aula, obrigado!"]]},
{"u":"larissa","h":129,"t":"Vocês decoram os ossos do carpo com qual frase? A minha eu esqueço na hora da prova 😅","l":9,"c":[["yasmin",15,"Desenha a mão umas 5 vezes, funciona melhor do que frase"],["eduardo",80,"Escafoide, semilunar, piramidal, pisiforme / trapézio, trapezoide, capitato, hamato. Fala em voz alta tocando na sua mão."],["larissa",95,"Tocando na mão ajudou MUITO"]]},
{"u":"isabela","h":125,"t":"🎓 Pergunte a um veterano · qual é o tema desta semana?\n\nO mais votado eu respondo aqui, com calma.","o":["Como é o internato","Como estudar sem se perder","Revalida: quando começar","Vida e custos no Paraguai"],"v":[5,6,4,2],"l":12,"c":[["carolina",30,"Votei em como estudar. Socorro!"],["renata",200,"Revalida também interessa muito"]]},
{"u":"murilo","h":121,"t":"Alguém mais estuda melhor com chuva ou sou só eu? Assunção hoje está perfeita para revisar Neuro.","l":7,"c":[["yasmin",45,"Chuva + café = 3 capítulos"]]},
{"u":"renata","h":109,"t":"🩺 Questão do dia · FÁCIL (1º ao 3º semestre)\n\nMulher de 24 anos, cansaço e vontade de mastigar gelo. Menstruação intensa. Hemograma: hemoglobina baixa e VCM baixo. Ferritina baixa. Qual é a anemia?","o":["Ferropriva","Por falta de vitamina B12","Falciforme","Aplástica"],"v":[14,2,0,1],"l":11,"c":[["henrique",70,"Vontade de mastigar gelo entrega haha"],["renata",740,"GABARITO: Ferropriva. Perda de sangue menstrual gasta o estoque de ferro. VCM baixo = hemácia pequena, e ferritina baixa confirma o estoque vazio. Na falta de B12 o VCM costuma ser alto. Mastigar gelo (pagofagia) é um tipo de pica."],["leticia",800,"Não sabia que tinha nome, amei"]]},
{"u":"caio","h":105,"t":"💬 Conversa da semana · 4º semestre\n\nQual matéria está pesando mais para vocês e o que está funcionando? Aqui Patologia está puxada, comecei a estudar pelas imagens antes do texto e melhorou.","l":10,"c":[["yasmin",50,"Patologia também. Faço uma tabela: causa, o que muda no tecido, o que o paciente sente."],["gabriel",120,"Passei por isso semestre passado. Resolve questão toda semana, não deixa para o fim."],["caio",140,"Vou roubar essa tabela, Yasmin"]]},
{"u":"leandro","h":102,"t":"Ouvi dizer que a cantina vai voltar a vender chipa quentinha de manhã. Alguém confirma essa notícia importantíssima?","l":12,"f":9,"c":[["felipe",20,"Se for verdade eu chego 30 min antes da aula"],["patricia",55,"Fonte: o cheiro no corredor hoje cedo"]]},
{"u":"isabela","h":98,"t":"🎓 Pergunte a um veterano · tema escolhido: COMO ESTUDAR SEM SE PERDER\n\nPodem mandar as perguntas nos comentários. Respondo todas até amanhã!","l":17,"c":[["carolina",20,"Quantas horas por dia você estudava no 1º semestre?"],["isabela",45,"Umas 2 a 3 horas bem feitas, todo dia. Constância ganha de maratona."],["vinicius",70,"Livro ou resumo?"],["isabela",90,"Livro para entender, resumo SEU para revisar. Resumo dos outros só ajuda depois que você já entendeu."],["henrique",160,"E quando a matéria acumula?"],["isabela",190,"Não tente recuperar tudo. Começa pelo assunto da próxima aula e encaixa 1 atrasado por dia."],["eduardo",400,"Assino embaixo. E questão desde o começo, não só na véspera."],["carolina",430,"Salvei esse post, obrigada!!"]]},
{"u":"aline","h":85,"t":"🩺 Questão do dia · MÉDIA (4º ao 6º semestre)\n\nMulher de 32 anos com palpitação, perda de peso, calor o tempo todo e olhos saltados. TSH baixo e T4 livre alto. Qual é o diagnóstico mais provável?","o":["Tireoidite de Hashimoto","Doença de Graves","Bócio multinodular tóxico","Feocromocitoma"],"v":[3,12,1,1],"l":12,"c":[["patricia",65,"Os olhos fecham o diagnóstico, não?"],["aline",735,"GABARITO: Doença de Graves. Anticorpos (TRAb) estimulam o receptor de TSH e a tireoide trabalha sem parar. O TSH cai porque a hipófise freia. Hipertireoidismo com exoftalmia aponta para Graves; Hashimoto geralmente acaba em hipotireoidismo."],["patricia",750,"Imuno finalmente servindo para alguma coisa haha"]]},
{"u":"gabriel","h":80,"t":"Procuro dupla de estudo 📚\nMatéria: Farmacologia\nQuando: sábado de manhã, biblioteca ou online\nJá tenho os cartões do Anki prontos, falta alguém para cobrar!","l":6,"c":[["patricia",40,"Sábado de manhã eu consigo. De qual parte você vai começar?"],["gabriel",52,"Antibióticos! Te mando mensagem"]]},
{"u":"natalia","h":77,"t":"Dica para quem quer começar iniciação científica: não espere o projeto perfeito. Procure um professor, ofereça ajuda com a coleta e aprenda a ler artigo. Eu comecei só organizando planilha.","l":15,"c":[["yasmin",60,"Você achou o professor como?"],["natalia",85,"Fui no fim da aula e perguntei. Simples assim, levei dois nãos antes do sim."]]},
{"u":"carolina","h":73,"a":1,"t":"Desabafo: primeira vez morando longe da família e hoje bateu forte. Alguém mais passou por isso? Melhora?","l":18,"o":["Passei e melhorou","Estou passando agora","Ainda não passei"],"v":[11,5,1]},
{"u":"patricia","h":61,"t":"🩺 Questão do dia · MÉDIA (4º ao 6º semestre)\n\nJovem de 20 anos com febre alta, dor de cabeça e rigidez de nuca. Líquor turvo, muitos neutrófilos, glicose baixa e proteína alta. Qual é a causa mais provável?","o":["Meningite viral","Meningite bacteriana","Hemorragia subaracnóidea","Meningite por fungo"],"v":[3,13,1,0],"l":13,"c":[["murilo",45,"Neuro! Fui de bacteriana sem pensar"],["leticia",110,"Como diferencia da viral?"],["patricia",730,"GABARITO: Bacteriana. Neutrófilos altos + glicose baixa + proteína alta é o padrão clássico. Na viral, em geral predominam linfócitos e a glicose fica normal. Em adulto jovem, pensar em meningococo e pneumococo."],["felipe",750,"E na suspeita forte o antibiótico não espera: colhe hemocultura e começa, mesmo que a punção vá demorar."],["leticia",760,"Perfeito, entendi"]]},
{"u":"vinicius","h":57,"t":"💬 Conversa da semana · 1º semestre\n\nQual foi a maior surpresa de vocês até agora? A minha foi descobrir que Histologia é aprender a olhar, não a decorar.","l":11,"c":[["carolina",30,"A minha foi a quantidade de nome novo por dia"],["henrique",90,"Fui calouro ontem e digo: guarda os resumos do 1º, você vai usar no 2º"],["vinicius",110,"Boa, já criei uma pasta"]]},
{"u":"yasmin","h":54,"t":"Qual método vocês mais usam para revisar?","o":["Flashcards","Questões","Mapa mental","Reler o resumo","Explicar para alguém"],"v":[5,6,3,2,2],"l":9,"c":[["renata",25,"Mapa mental, claro 😌"],["gabriel",60,"Anki até no ônibus"]]},
{"u":"eduardo","h":50,"t":"Plantão de cirurgia ontem: entrei às 7h, saí às 7h. Aprendi mais de fio e nó do que no semestre inteiro. Treinem nó em casa, com barbante mesmo!","l":17,"c":[["felipe",35,"Treino na cadeira da cozinha"],["leticia",200,"Já quero chegar nessa fase"]]},
{"u":"murilo","h":46,"t":"Dizem que a biblioteca vai abrir até meia-noite na semana de provas. Se for verdade, eu me mudo para lá.","l":14,"f":7,"d":1,"c":[["aline",40,"Levo o chimarrão"],["leandro",70,"Finalmente um horário para quem funciona de madrugada"]]},
{"u":"felipe","h":37,"t":"🩺 Questão do dia · DIFÍCIL (7º semestre em diante)\n\nMulher de 19 anos com diabetes tipo 1 chega com vômitos e respiração profunda. Glicemia 480, pH 7,12, cetonas altas e potássio 2,9 mEq/L. Já está recebendo soro. Qual é o próximo passo?","o":["Começar insulina na veia agora","Repor potássio antes da insulina","Dar bicarbonato e insulina juntos","Só soro e repetir exames em 6 horas"],"v":[7,9,1,0],"l":15,"c":[["otavio",50,"Pegadinha clássica! O potássio decide."],["gabriel",90,"Eu iria direto na insulina..."],["felipe",725,"GABARITO: Repor potássio antes. A insulina joga potássio para dentro da célula. Com 2,9 ele cairia mais e poderia causar arritmia grave. O consenso de 2024 orienta segurar a insulina até o potássio passar de 3,5. Bicarbonato não é rotina com esse pH."],["isabela",745,"Vi exatamente isso no plantão. Decorem!"],["gabriel",760,"Anotado para nunca mais errar"]]},
{"u":"leticia","h":33,"t":"Procuro dupla de estudo 📚\nMatéria: Bioquímica\nQuando: segunda e quarta à tarde\nTô no 2º semestre da UNIDA. Prometo levar lanche.","l":7,"c":[["henrique",18,"Falou lanche, falou comigo. Bioquímica é meu ponto fraco"],["leticia",30,"Fechou! Segunda então"]]},
{"u":"aline","h":30,"t":"🎓 Pergunte a um veterano · internato\n\nEstou no 8º e comecei a rodar no hospital. Perguntem o que quiserem sobre essa fase!","l":13,"c":[["caio",25,"O que você queria ter aprendido antes?"],["aline",40,"Exame físico bem feito. Aparelho você aprende lá, mão e ouvido precisam de treino."],["renata",75,"O que levar no bolso?"],["aline",95,"Caneta sobrando, caderninho, lanterna e uma barrinha de cereal. A barrinha é a mais importante."],["yasmin",180,"Dá medo?"],["aline",200,"Dá, e passa. Pergunte sempre, ninguém espera que você saiba tudo."]]},
{"u":"leandro","h":27,"a":1,"t":"Alguém mais trava na prova oral mesmo sabendo a matéria? O que ajudou vocês?","open":1,"l":12,"c":[["natalia",50,"Treinar em voz alta com alguém fazendo perguntas. Na terceira vez já muda muito."],["eduardo",90,"Começa respondendo o que você tem certeza. Isso acalma."],["leandro",120,"Vou tentar os dois, obrigado"]]},
{"u":"beatriz","h":25,"t":"Primeira sessão da dupla de Fisio: 40 questões de renal e só uma briga (sobre aldosterona). Recomendo muito arrumar uma dupla!","l":14,"c":[["leandro",15,"Eu estava certo sobre a aldosterona, só registrando"],["beatriz",22,"Não estava 😂"]]},
{"u":"natalia","h":13,"t":"🩺 Questão do dia · DIFÍCIL (7º semestre em diante)\n\nMulher de 35 anos, 4º dia de dengue. A febre baixou hoje. Qual destes achados é SINAL DE ALARME e muda a conduta?","o":["Dor atrás dos olhos","Manchas vermelhas na pele","Dor abdominal forte e contínua","Dor no corpo"],"v":[1,3,12,0],"l":14,"c":[["aline",35,"Boa! Muita gente relaxa quando a febre baixa"],["murilo",150,"Votei nas manchas, me enganou"],["natalia",735,"GABARITO: Dor abdominal forte e contínua. Junto com vômitos persistentes, sangramento de mucosa, sonolência ou irritabilidade e hematócrito subindo, avisa risco de extravasar plasma. Isso costuma aparecer justo quando a febre cai. Paciente precisa de soro na veia e observação. Evitar AAS e anti-inflamatórios."],["isabela",745,"Importantíssimo por aqui no verão."]]},
{"u":"renata","h":9.5,"t":"💬 Conversa da semana · 6º semestre\n\nComo vocês estão dividindo o tempo entre hospital e teoria? Eu separei 1 hora por dia para ler só sobre o paciente que vi de manhã.","l":10,"c":[["murilo",40,"Ótima ideia, ligar com o paciente faz fixar"],["felipe",85,"Fiz igual no 6º. Melhor hábito da faculdade."]]},
{"u":"henrique","h":6.5,"t":"Bioquímica 1 x 0 Henrique. Prova hoje foi puxada, mas acho que o ciclo da ureia eu salvei. Força para quem faz amanhã!","l":12,"c":[["leticia",12,"Segunda a gente vira esse placar"],["beatriz",50,"Sobrevivi a essa matéria, você também vai"]]},
{"u":"patricia","h":4,"t":"Onde vocês estudam melhor?","o":["Em casa","Biblioteca","Cafeteria","Na faculdade, entre aulas"],"v":[6,5,3,2],"l":8,"c":[["caio",30,"Em casa, se esconderem meu celular"],["carolina",55,"Biblioteca, em casa eu durmo"]]},
{"u":"otavio","h":2,"t":"Quem anima uma corrida leve no domingo cedo, em Assunção? 5 km, ritmo de quem estudou a semana toda sentado.","l":9,"c":[["murilo",14,"Vou, mas devagar"],["isabela",31,"Se eu não estiver de plantão, conta comigo"]]},
{"u":"carolina","h":0.6,"t":"Consegui diferenciar os três tipos de músculo na lâmina sem olhar o livro!!! Pequena vitória do dia 🎉","l":11,"c":[["vinicius",5,"Me ensina amanhã?"],["yasmin",11,"É assim que começa, parabéns!"]]}
]$j$;
  -- conversas: a, b e mensagens [quem, minutos atrás, texto]; a última fica sem ler
  chats jsonb := $j$[
{"a":"rafael","b":"vinicius","m":[["vinicius",1500,"Oi Rafael! Vi sua questão do nervo radial. Você tem dica de como estudar Anatomia no começo?"],["rafael",1480,"Fala, Vinícius! Estuda por região e sempre com imagem do lado. Depois tenta explicar sem olhar."],["vinicius",1474,"Faz sentido. E atlas, qual você usou?"],["rafael",1460,"Netter para começar está ótimo. A biblioteca costuma ter."],["vinicius",18,"Fiz o membro superior assim e fui bem no teste! Valeu demais"]]},
{"a":"beatriz","b":"leandro","m":[["beatriz",9000,"Oi! Vamos começar por renal na terça?"],["leandro",8985,"Bora, 20h?"],["beatriz",8980,"Fechado. Cada um leva 20 questões"],["leandro",1390,"Tá, revisei: você estava certa sobre a aldosterona 😅"],["beatriz",1385,"Vou imprimir essa mensagem"],["leandro",50,"Amanhã ácido-base?"]]},
{"a":"gabriel","b":"patricia","m":[["gabriel",4700,"Oi Patrícia! Sábado 9h funciona para Farmaco?"],["patricia",4660,"Funciona! Começamos por beta-lactâmicos?"],["gabriel",4655,"Isso. Te mando os cartões na sexta"],["patricia",130,"Já revisei os primeiros 50, estão ótimos"]]},
{"a":"henrique","b":"leticia","m":[["leticia",1900,"Oi! Segunda às 15h na videochamada?"],["henrique",1890,"Perfeito. Qual lanche virtual você vai levar?"],["leticia",1885,"Pão de queijo, claro"],["henrique",380,"Saí da prova agora. Ciclo da ureia caiu em peso!"],["leticia",370,"Anotado, começamos por ele"]]},
{"a":"rafael","b":"felipe","m":[["felipe",3000,"Mano, quer revezar a questão do dia? Eu fico com as difíceis"],["rafael",2980,"Fechado! Eu e a Renata ficamos com as fáceis"],["felipe",75,"A da cetoacidose rendeu. Amanhã é sua vez"]]},
{"a":"isabela","b":"carolina","m":[["carolina",5700,"Oi Isabela, obrigada pelas respostas no post dos veteranos!"],["isabela",5650,"Imagina! Como está a adaptação?"],["carolina",5640,"Melhorando. Montei um horário de 2 horas por dia"],["isabela",5630,"Perfeito. Qualquer coisa me chama"]]}
]$j$;
  -- anúncios: r = compras já avaliadas [quem, estrelas, texto]
  shop jsonb := $j$[
{"u":"renata","h":140,"cat":"mapa","title":"Mapas mentais de Semiologia","d":"20 mapas mentais feitos por mim: anamnese, exame cardíaco, pulmonar, abdome e neurológico. Ótimo para revisar antes da prática.","s":"Semiologia","sem":5,"p":30000,"pv":"Inclui um mapa de uma página com a ordem completa do exame físico.","r":[["caio",5,"Lindos e fáceis de entender."],["gabriel",5,"Usei antes da prova prática, ajudou muito."],["patricia",4,"Muito bom, só queria mais sobre neuro."]]},
{"u":"gabriel","h":118,"cat":"flashcards","title":"Flashcards de Farmacologia (Anki)","d":"500 cartões que escrevi durante o semestre: antibióticos, anti-hipertensivos, analgésicos e sistema nervoso autônomo.","s":"Farmacologia","sem":5,"p":35000,"pv":"Exemplo: qual efeito colateral clássico dos inibidores da ECA? Tosse seca.","r":[["patricia",5,"Reviso no ônibus todo dia."],["renata",4,"Bem organizado por classe."]]},
{"u":"felipe","h":96,"cat":"monitoria","title":"Monitoria de Semiologia (1 hora)","d":"Aula online ou em Ciudad del Este. Treinamos anamnese e exame físico com casos. O horário combinamos pelo chat.","s":"Semiologia","sem":6,"p":70000,"r":[["renata",5,"Paciente e muito didático."],["caio",5,"Perdi o medo da prova prática."]]},
{"u":"yasmin","h":70,"cat":"resumo","title":"Resumo ilustrado de Histologia","d":"35 páginas com desenhos meus dos tecidos básicos e o que procurar em cada lâmina. Feito para quem está começando.","s":"Histologia","sem":1,"p":25000,"pv":"Sumário: epitélios, conjuntivo, cartilagem, osso, músculo, nervoso e sangue.","r":[["carolina",5,"Finalmente entendi as lâminas!"],["vinicius",5,"Os desenhos são perfeitos."]]},
{"u":"otavio","h":48,"cat":"videoaula","title":"ECG do zero: aula gravada","d":"Aula de 1h10 que gravei explicando um passo a passo para ler qualquer ECG, com 10 traçados comentados.","s":"Cardiologia","sem":7,"p":45000,"pv":"Roteiro: ritmo, frequência, eixo, onda P, PR, QRS, ST e onda T.","r":[["felipe",5,"O passo a passo é excelente."]]},
{"u":"natalia","h":22,"cat":"questoes","title":"100 questões comentadas de Microbiologia","d":"Questões escritas por mim, com comentário em todas as alternativas: bactérias, vírus, fungos e parasitas.","s":"Microbiologia","sem":4,"p":40000,"pv":"Exemplo: coco gram-positivo, catalase positiva e coagulase positiva? Staphylococcus aureus."},
{"u":"leandro","h":7,"a":1,"cat":"resumo","title":"Resumo de Fisiologia renal","d":"12 páginas diretas: filtração, túbulos, aldosterona, ADH e equilíbrio ácido-base, com esquemas simples.","s":"Fisiologia","sem":3,"p":20000,"pv":"Tem uma tabela de onde cada diurético age."}
]$j$;
  ids jsonb := '{}'; all_ids uuid[] := '{}'; sorted uuid[]; e jsonb; x jsonb;
  uid uuid; au uuid; a uuid; b uuid; em text; pid bigint; oid bigint; cid bigint; ts bigint; i int; k int; n int;
begin
  if exists (select 1 from auth.users where email = 'rafael@exemplo.com') then
    raise notice 'Os 20 alunos de teste já existem. Para recriar, rode antes o demo-remover.sql.'; return;
  end if;
  if not exists (select 1 from public.profiles where role = 'admin') then
    raise exception 'Crie primeiro a sua conta de verdade no site: a primeira conta vira administradora.';
  end if;

  for e in select * from jsonb_array_elements(people) loop
    uid := gen_random_uuid(); em := (e->>0) || '@exemplo.com';
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
      extensions.crypt('demo1234', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"],"demo":"alunos-20"}',
      jsonb_build_object('name', e->>1, 'faculty', e->>2, 'adult', true, 'accept_terms', true), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
    update public.profiles set semester = e->>3, bio = e->>4, last_seen = t - (e->>5)::bigint * m, verified = (e->>6) = '1',
      created_at = t - 12 * 1440 * m where id = uid;
    ids := ids || jsonb_build_object(e->>0, uid); all_ids := all_ids || uid;
  end loop;

  -- O feed segue a ordem de criação, por isso do mais antigo para o mais novo.
  for e in select v from jsonb_array_elements(posts) v order by (v->>'h')::numeric desc loop
    au := (ids->>(e->>'u'))::uuid; ts := t - ((e->>'h')::numeric * 60 * m)::bigint;
    insert into public.posts(user_id, type, text, anon, comments_open, created_at)
    values (au, case when e ? 'o' then 'poll' else 'text' end, e->>'t', e ? 'a', not (e ? 'a') or e ? 'open', ts) returning id into pid;
    -- Quem vota e reage muda a cada post, sem contar o autor.
    select array_agg(q order by md5(q::text || pid)) into sorted from unnest(all_ids) q where q <> au;
    if e ? 'o' then
      n := 0;
      for i in 0 .. jsonb_array_length(e->'o') - 1 loop
        insert into public.poll_options(post_id, label, pos) values (pid, e->'o'->>i, i) returning id into oid;
        k := (e->'v'->>i)::int;
        insert into public.poll_votes(post_id, user_id, option_id) select pid, q, oid from unnest(sorted[n + 1 : n + k]) q;
        n := n + k;
      end loop;
    end if;
    select array_agg(q order by md5(pid || q::text)) into sorted from unnest(sorted) q;
    n := coalesce((e->>'l')::int, 0); k := coalesce((e->>'d')::int, 0);
    insert into public.reactions(post_id, user_id, value, created_at)
      select pid, q, case when o <= n then 1 else -1 end, ts + ((t - ts) * o / 40) from unnest(sorted[1 : n + k]) with ordinality as z(q, o);
    insert into public.fofocas(post_id, user_id) select pid, q from unnest(sorted[1 : coalesce((e->>'f')::int, 0)]) q;
    for x in select * from jsonb_array_elements(coalesce(e->'c', '[]')) loop
      insert into public.comments(post_id, user_id, text, created_at)
      values (pid, (ids->>(x->>0))::uuid, x->>2, least(ts + (x->>1)::bigint * m, t - m));
    end loop;
  end loop;

  for e in select * from jsonb_array_elements(chats) loop
    a := least((ids->>(e->>'a'))::uuid, (ids->>(e->>'b'))::uuid); b := greatest((ids->>(e->>'a'))::uuid, (ids->>(e->>'b'))::uuid);
    n := jsonb_array_length(e->'m');
    insert into public.conversations(a_id, b_id, last_at, created_at)
    values (a, b, t - (e->'m'->(n - 1)->>1)::bigint * m, t - (e->'m'->0->>1)::bigint * m) returning id into cid;
    for i in 0 .. n - 1 loop
      x := e->'m'->i; ts := t - (x->>1)::bigint * m;
      insert into public.messages(conv_id, sender_id, body_enc, created_at, read_at)
      values (cid, (ids->>(x->>0))::uuid, public._enc(x->>2), ts, case when i < n - 1 then ts + 2 * m end);
    end loop;
  end loop;

  for e in select v from jsonb_array_elements(shop) v order by (v->>'h')::numeric desc loop
    au := (ids->>(e->>'u'))::uuid; ts := t - ((e->>'h')::numeric * 60 * m)::bigint;
    insert into public.listings(user_id, category, title, description, subject, semester, price, anon, preview_text, link_url, created_at, updated_at)
    values (au, e->>'cat', e->>'title', e->>'d', e->>'s', (e->>'sem')::smallint, (e->>'p')::bigint, e ? 'a', coalesce(e->>'pv', ''),
      case when e->>'cat' <> 'monitoria' then 'https://exemplo.com/material-de-exemplo' end, ts, ts) returning id into pid;
    i := 0;
    for x in select * from jsonb_array_elements(coalesce(e->'r', '[]')) loop
      i := i + 1; uid := (ids->>(x->>0))::uuid;
      insert into public.orders(listing_id, buyer_id, seller_id, price, status, payment_status, created_at, released_at)
      values (pid, uid, au, (e->>'p')::bigint, 'released', 'confirmed_by_seller', ts + i * 300 * m, ts + i * 320 * m) returning id into oid;
      insert into public.listing_reviews(order_id, listing_id, buyer_id, seller_id, stars, text, created_at)
      values (oid, pid, uid, au, (x->>1)::int, x->>2, ts + i * 600 * m);
    end loop;
  end loop;
  raise notice 'Pronto! 20 alunos de teste criados. Senha de todos: demo1234';
end $do$;
