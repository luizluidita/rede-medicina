'use strict';
// Perguntas para os testes. As verdadeiras ficam só no banco, porque o repositório é público: aqui são todas inventadas,
// com os mesmos temas e quantidades que exercitam as regras. BANCO=/caminho/perguntas.json usa outro arquivo (fora do repositório).
//   node supabase/test/banco.js | psql ...   escreve o SQL que as carrega num banco de teste
const fs = require('node:fs');
const LV = ['facil', 'media', 'dificil'], NM = { facil: 'fácil', media: 'média', dificil: 'difícil' };
const W = ['Zarpim', 'Lumbério', 'Quoste', 'Trelina', 'Fúgaro', 'Mandrel', 'Ossuvita', 'Bilanto', 'Crevasso', 'Nólipo'];
// tema, semestre, [fáceis, médias, difíceis] por tipo
const T = [
  ['', null, { abcd: [4, 4, 4], vf: [2, 2, 2], pistas: [2, 2, 2], foto: [3, 3, 2] }], ['Coração', null, { abcd: [8, 7, 5], vf: [1, 1, 0], pistas: [1, 0, 1] }], ['Tecido muscular', null, { abcd: [3, 3, 2] }],
  ['Anatomia', 1, { abcd: [16, 12, 12] }], ['Fisiologia', 3, { abcd: [7, 6, 5] }], ['Bioquímica', 3, { abcd: [4, 5, 5] }], ['Farmacologia', 4, { abcd: [24, 24, 30] }], ['Cardiologia', 5, { abcd: [4, 6, 6] }]];
function fixture() {
  const l = [], n = { abcd: 0, vf: 0, pistas: 0, foto: 0 };
  for (const [topic, sem, ks] of T) for (const [kind, c] of Object.entries(ks)) LV.forEach((level, v) => {
    for (let i = 0; i < c[v]; i++) {
      const k = ++n[kind], w = j => W[(k * 3 + j) % 10] + ' ' + (k + j), long = kind === 'abcd' && k % 9 === 0; // uma em nove é comprida: mais tempo de leitura e tela cheia
      const q = kind === 'pistas' ? `Primeira pista inventada ${k}\nSegunda pista inventada ${k}, um pouco maior\nTerceira pista inventada ${k}: rima com ${w(0)}` : kind === 'vf' ? `Afirmação inventada ${k}: ${w(0)} vem antes de ${w(1)}.`
        : kind === 'foto' ? `Imagem de teste ${k}: que nome inventado ela tem?` : `Pergunta inventada ${k} (${topic || 'variadas'}, ${NM[level]}): qual é o nome certo?` + (long ? ' Este enunciado é comprido de propósito, com vários detalhes inventados, para testar o tempo de leitura e o encaixe na tela pequena.' : '');
      l.push({ id: `${kind}-${String(k).padStart(2, '0')}`, kind, topic, sem, level, subject: topic || 'Variadas', q, options: kind === 'vf' ? ['Verdadeiro', 'Falso'] : [0, 1, 2, 3].map(j => w(j) + (long ? ' com nome comprido também aqui' : '')), answer: k % (kind === 'vf' ? 2 : 4),
        explain: `Explicação inventada ${k}, só para o teste.`, img: kind === 'foto' ? `quiz/f0${k}.webp` : '' });
    }
  });
  return l;
}
const list = process.env.BANCO ? JSON.parse(fs.readFileSync(process.env.BANCO, 'utf8')) : fixture();
module.exports = { list, byId: new Map(list.map(x => [x.id, x])) };
if (require.main === module) process.stdout.write(require('../gera-jogo.js').perguntas(list));
