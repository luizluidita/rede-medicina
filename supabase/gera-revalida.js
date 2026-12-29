'use strict';
// Escreve o SQL que carrega uma ou mais provas do Revalida ou do Enare. As questões NÃO ficam no repositório.
//   node supabase/gera-revalida.js provas.json > /caminho/fora/do/repositorio.sql
// Formato: [{ key, title, minutes, cut, source, url, questions: [{ n, body: [{t}|{img,alt}], options: [4 textos; 5 no Enare], answer: posição da certa ou null (anulada) }] }]. product: 'enare' só nas do Enare
const q = v => (v === null || v === undefined ? 'null' : "'" + String(typeof v === 'object' ? JSON.stringify(v) : v).replace(/'/g, "''") + "'");
function sql(exams) {
  return exams.map(e => {
    if (e.product === 'enare' && !e.minutes) throw new Error(`${e.key}: falta o tempo de prova (minutes: 240)`);
    const seen = new Set();
    for (const x of e.questions) {
      if (seen.has(x.n) || x.options.length !== (e.product === 'enare' ? 5 : 4) || x.options.some(o => !o.trim()) || !x.body.length || !(x.answer === null || x.options[x.answer] !== undefined)) throw new Error(`${e.key}, questão ${x.n}: confira`);
      seen.add(x.n);
    }
    return `insert into public.reval_exams(key, product, title, minutes, cut, source, url, active) values (${q(e.key)}, ${q(e.product || 'revalida')}, ${q(e.title)}, ${e.minutes || 300}, ${e.cut == null ? 'null' : +e.cut}, ${q(e.source)}, ${q(e.url)}, true)
  on conflict (key) do update set product = excluded.product, title = excluded.title, minutes = excluded.minutes, cut = excluded.cut, source = excluded.source, url = excluded.url, active = true;\n`
      + e.questions.map(x => `insert into public.reval_questions values (${q(e.key)}, ${x.n}, ${q(x.body)}, ${q(x.options)}, ${x.answer === null ? 'null' : x.answer}) on conflict (exam, n) do update set body = excluded.body, options = excluded.options, answer = excluded.answer;\n`).join('');
  }).join('\n');
}
module.exports = { sql };
if (require.main === module) process.stdout.write(sql(JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'))));
