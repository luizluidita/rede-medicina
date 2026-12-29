'use strict';
// Ronda Vital: fases, vilões, cores e perguntas próprias (usadas sem internet ou quando acabam as do dia).
// q pergunta · a três respostas, a primeira é a certa · w o porquê. Nada daqui vem do banco do quiz, que é privado.
const RONDA_DADOS = (() => {
const FASES = [
  { nome: 'Coração', m: 'sangue', org: 0, tema: 3, g: [18, 20, 3, 21], n: ['Malária', 'Dengue', 'Chagas', 'Mononucleose'], par: ['#ff8f86', '#d93a5c'], rim: '#ffd9d0', rim2: '#97163c', chao: ['#7d0f33', '#4c0722'], fio: '#a3204c', pil: '#ffe08a', pg: '#ffb52e', som: 'rgba(40,0,20,.6)', chip: 'rgba(74,10,44,.72)', luz: '#ffd0c0', q: [
    { q: 'Qual célula do sangue carrega o oxigênio?', a: ['Hemácia', 'Plaqueta', 'Neutrófilo'], w: 'A hemácia é cheia de hemoglobina, que pega o oxigênio no pulmão e solta nos tecidos.' },
    { q: 'Quem chega primeiro para tampar um corte?', a: ['Plaqueta', 'Hemácia', 'Linfócito'], w: 'As plaquetas grudam no vaso ferido e formam o primeiro tampão. Depois vem a rede de fibrina.' },
    { q: 'Qual célula produz os anticorpos?', a: ['Plasmócito', 'Hemácia', 'Plaqueta'], w: 'O linfócito B ativado vira plasmócito, uma fábrica de anticorpos.' },
    { q: 'Qual vaso leva o sangue do coração para o corpo?', a: ['Aorta', 'Veia cava', 'Veia porta'], w: 'A aorta sai do ventrículo esquerdo. As veias cavas fazem o caminho de volta.' },
    { q: 'Quem é o doador universal de hemácias?', a: ['O negativo', 'AB positivo', 'A positivo'], w: 'Sem os antígenos A, B e D, a hemácia O negativo pode ser usada na emergência.' }] },
  { nome: 'Pulmão', m: 'ar', org: 1, tema: 0, bol: 1, g: [2, 13, 12, 19], n: ['Covid-19', 'Tuberculose', 'Resfriado', 'Aspergilose'], par: ['#c9f1ff', '#62bdea'], rim: '#ffffff', rim2: '#2a86c4', chao: ['#1b5fa0', '#0f3c74'], fio: '#2f7cc0', pil: '#e4fbff', pg: '#8fe9ff', som: 'rgba(0,30,70,.5)', chip: 'rgba(14,60,112,.76)', luz: '#ffffff', q: [
    { q: 'Onde o oxigênio passa do ar para o sangue?', a: ['Alvéolos', 'Brônquios', 'Traqueia'], w: 'A parede do alvéolo é finíssima e encosta no capilar. Ali o oxigênio entra e o gás carbônico sai.' },
    { q: 'Qual é o principal músculo da inspiração?', a: ['Diafragma', 'Trapézio', 'Peitoral maior'], w: 'O diafragma desce ao contrair, o tórax aumenta e o ar entra. O nervo dele é o frênico.' },
    { q: 'Quantos lobos tem o pulmão direito?', a: ['Três', 'Dois', 'Quatro'], w: 'O direito tem lobos superior, médio e inferior. O esquerdo tem dois e divide espaço com o coração.' },
    { q: 'O que impede o alvéolo de colabar?', a: ['Surfactante', 'Muco', 'Histamina'], w: 'O surfactante diminui a tensão superficial. Quem produz é o pneumócito tipo II.' },
    { q: 'Chiado que vai e volta e melhora com broncodilatador?', a: ['Asma', 'Pneumotórax', 'Derrame pleural'], w: 'Na asma, o brônquio inflamado se fecha e depois volta a abrir, sozinho ou com remédio.' }] },
  { nome: 'Estômago', m: 'bolha', org: 2, tema: 1, bol: 1, g: [7, 4, 10, 11], n: ['H. pylori', 'E. coli', 'Giárdia', 'Ameba'], par: ['#ffc27a', '#ee6f4a'], rim: '#ffe9c4', rim2: '#a8371f', chao: ['#6f9a12', '#3f6a0a'], fio: '#8fbd22', pil: '#ffffff', pg: '#f6ff9a', som: 'rgba(30,40,0,.55)', chip: 'rgba(100,35,15,.76)', luz: '#fff0c0', q: [
    { q: 'Onde a maior parte dos nutrientes é absorvida?', a: ['Intestino delgado', 'Estômago', 'Intestino grosso'], w: 'O delgado tem pregas, vilosidades e microvilosidades. O grosso absorve principalmente água e sais.' },
    { q: 'Qual bactéria causa muitas úlceras de estômago?', a: ['H. pylori', 'E. coli', 'S. aureus'], w: 'A Helicobacter pylori inflama a mucosa. Tratar a bactéria ajuda a úlcera a não voltar.' },
    { q: 'Qual célula do estômago produz o ácido?', a: ['Parietal', 'Principal', 'Caliciforme'], w: 'A célula parietal solta ácido clorídrico. A principal solta pepsinogênio.' },
    { q: 'Qual órgão produz a bile?', a: ['Fígado', 'Vesícula biliar', 'Pâncreas'], w: 'O fígado produz a bile e a vesícula guarda e concentra. Ela ajuda a digerir gordura.' },
    { q: 'Onde a vitamina B12 é absorvida?', a: ['Íleo', 'Duodeno', 'Cólon'], w: 'Ela chega ao íleo terminal presa ao fator intrínseco, que vem do estômago.' }] },
  { nome: 'Cérebro', m: 'cerebro', org: 3, tema: 0, g: [0, 14, 17, 18], n: ['Meningococo', 'Zóster', 'Sífilis', 'Malária'], par: ['#ffc6de', '#e77db4'], rim: '#fff2f8', rim2: '#9a2f78', chao: ['#4b1c86', '#2b0e58'], fio: '#6a35b0', pil: '#fff27a', pg: '#ffe14a', som: 'rgba(40,0,60,.55)', chip: 'rgba(58,20,96,.76)', luz: '#ffffff', q: [
    { q: 'Qual lobo do cérebro processa a visão?', a: ['Occipital', 'Temporal', 'Frontal'], w: 'O córtex visual fica no lobo occipital, bem na parte de trás da cabeça.' },
    { q: 'Quem cuida do equilíbrio e da coordenação?', a: ['Cerebelo', 'Hipotálamo', 'Hipocampo'], w: 'O cerebelo ajusta o movimento. Lesão nele causa ataxia, a marcha desequilibrada.' },
    { q: 'Quem faz a mielina no cérebro e na medula?', a: ['Oligodendrócito', 'Célula de Schwann', 'Micróglia'], w: 'No sistema nervoso central é o oligodendrócito. Nos nervos periféricos, a célula de Schwann.' },
    { q: 'Febre, dor de cabeça e nuca rígida lembram o quê?', a: ['Meningite', 'Enxaqueca', 'Labirintite'], w: 'É a tríade clássica da meningite, uma emergência. Nem sempre os três sinais aparecem juntos.' },
    { q: 'Qual nervo move os músculos da expressão do rosto?', a: ['Facial (VII)', 'Trigêmeo (V)', 'Vago (X)'], w: 'O facial faz sorrir e fechar os olhos. O trigêmeo dá a sensibilidade do rosto e a mastigação.' }] },
  { nome: 'Ossos', m: 'osso', org: 4, tema: 2, g: [5, 13, 15, 16], n: ['Estafilococo', 'Tuberculose', 'Chikungunya', 'Brucelose'], par: ['#23626b', '#123a4a'], rim: '#f7ecd2', rim2: '#a98d5e', chao: ['#0c2633', '#071822'], fio: '#123848', pil: '#ffffff', pg: '#9ff0ff', som: 'rgba(0,0,0,.6)', chip: 'rgba(5,24,34,.8)', luz: '#6fe0e8', q: [
    { q: 'Qual é o maior osso do corpo?', a: ['Fêmur', 'Tíbia', 'Úmero'], w: 'O fêmur é o osso da coxa, o mais longo e um dos mais fortes do corpo.' },
    { q: 'Qual célula reabsorve o osso velho?', a: ['Osteoclasto', 'Osteoblasto', 'Condrócito'], w: 'O osteoclasto retira e o osteoblasto constrói. O osso se renova a vida inteira.' },
    { q: 'Qual vitamina ajuda o intestino a absorver cálcio?', a: ['Vitamina D', 'Vitamina K', 'Vitamina B12'], w: 'A falta de vitamina D causa raquitismo na criança e osteomalácia no adulto.' },
    { q: 'Quantos ossos tem, em geral, um adulto?', a: ['206', '186', '306'], w: 'O bebê nasce com mais peças, que vão se juntando até chegar a cerca de 206.' },
    { q: 'Qual bactéria mais causa infecção no osso?', a: ['S. aureus', 'E. coli', 'Pneumococo'], w: 'O Staphylococcus aureus é a causa mais comum de osteomielite.' }] },
  { nome: 'Plantão da madrugada', curto: 'Plantão', m: 'noite', org: 5, tema: 0, g: [2, 5, 20, 10], n: ['Covid-19', 'Estafilococo', 'Dengue', 'Giárdia'], par: ['#4a3aa6', '#261a63'], rim: '#8f7bff', rim2: '#150b3d', chao: ['#1c1838', '#121026'], fio: '#282348', pil: '#ffe27a', pg: '#ffb52e', som: 'rgba(0,0,0,.7)', chip: 'rgba(10,5,35,.8)', luz: '#ffd98a', q: [
    { q: 'Na parada do adulto, quantas compressões por minuto?', a: ['100 a 120', '60 a 80', '140 a 160'], w: 'Comprima forte e rápido no meio do peito, deixando o tórax voltar entre uma e outra.' },
    { q: 'Anafilaxia: qual é o primeiro remédio?', a: ['Adrenalina', 'Corticoide', 'Anti-histamínico'], w: 'Adrenalina no músculo da coxa, sem demora. Os outros vêm depois e não a substituem.' },
    { q: 'Boca torta, fala enrolada e braço fraco de repente?', a: ['AVC', 'Infarto', 'Crise de asma'], w: 'Marque a hora em que começou e chame ajuda. O tratamento do AVC depende do tempo.' },
    { q: 'A escala de coma de Glasgow vai de quanto a quanto?', a: ['3 a 15', '0 a 10', '1 a 20'], w: 'Ela soma olhos, fala e movimento. Quinze é o paciente acordado e orientado.' },
    { q: 'Glicose baixa e paciente acordado: o que dar?', a: ['Açúcar pela boca', 'Insulina', 'Só água'], w: 'Se ele engole bem, açúcar pela boca. Se estiver inconsciente, glicose na veia ou glucagon.' }] }
];
// Duração exata de cada volta da música (gerada por arte/ronda/musica.py) e onde começa cada som em ronda-sons.mp3
const VOLTA = { musica0: 48.81356009, musica1: 55.38462585, brava: 12 }, SONS = { come0: [.2, .16], come1: [.48, .16], seringa: [.76, 1.339], virus: [2.219, .96], morre: [3.3, 2.426], vence: [5.846, 2.299], certo: [8.265, 2.004], erro: [10.389, 1.391], toque: [11.9, .179], pronto: [12.199, 1.36] };
return { FASES, VOLTA, SONS };
})();
if (typeof module !== 'undefined') module.exports = RONDA_DADOS;
