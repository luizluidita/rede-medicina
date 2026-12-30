# Monta a prévia fora do app (só com as perguntas próprias). Uso: python3 arte/ronda/previa.py PASTA
import sys,os,shutil,re
R=os.path.dirname(os.path.abspath(__file__))+'/../../'; O=sys.argv[1]+'/'; os.makedirs(O,exist_ok=True)
for f in ['ronda-arte.webp','ronda-premios.webp','ronda-musica0.mp3','ronda-musica1.mp3','ronda-brava.mp3','ronda-sons.mp3','ronda.css','ronda-dados.js','ronda.js']: shutil.copy(R+f,O+f)
app=open(R+'app.js',encoding='utf8').read(); ic=lambda k: re.search(r"[{,\s]"+k+r":\s*'([^']*)'",app).group(1)
import json
I=json.dumps({k:ic(k) for k in ('back','sound','mute','lock')})
open(O+'index.html','w',encoding='utf8').write('''<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Ronda Vital</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap"><link rel="stylesheet" href="ronda.css">
<style>html,body{margin:0;height:100%;background:#24103a;overflow:hidden}#s-ronda{max-width:600px;margin:0 auto}#roH .ro-hd>a{display:none}</style></head><body><section id="s-ronda"><div id="roH"></div></section><div id="roE" hidden></div>
<script src="ronda-dados.js"></script><script src="ronda.js"></script><script>
const I='''+I+''', RO = window.M_RONDA({ $: s => document.querySelector(s), esc: s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), ic: (n, z = 24) => `<svg width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${I[n]}"/></svg>`, api: null, me: () => null, cur: () => 'ronda', todas: true }); RO.home();
</script></body></html>''')
