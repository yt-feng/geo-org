// Only publish a rewritten entry point after its JS and CSS have both built.
// The plain source entry still works when developing without a site build.
import {build} from 'esbuild';
import {basename,join} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const folder=process.argv[2]||'_site/monitor';
const index=join(folder,'index.html');
const doc=readFileSync(index,'utf8');
const styles=[];
let entry=false;
const stripped=doc.replace(/<link\b[^>]*>/gi,tag=>{
  const href=tag.match(/href="\/monitor\/([a-z-]+\.(?:js|css))"/)?.[1];
  if(!href)return tag;
  if(tag.includes('rel="modulepreload"'))return '';
  if(tag.includes('rel="stylesheet"')){styles.push(href);return '';}
  return tag;
}).replace(/<script\b[^>]*src="\/monitor\/app\.js"[^>]*>\s*<\/script>/i,()=>{entry=true;return '';});
assert(entry&&styles.includes('base.css')&&styles.includes('library.css'),'Missing monitor entry or styles');
const common={bundle:true,minify:true,charset:'utf8',metafile:true,target:'es2022',outdir:join(folder,'compiled'),entryNames:'[name]-[hash]'};
const app=await build({...common,entryPoints:['monitor/app.js'],format:'esm'});
const css=await build({...common,stdin:{contents:styles.map(s=>'@import "./'+s+'";').join('\n'),resolveDir:'monitor',loader:'css'}});
function asset(result,ext){
  const files=Object.keys(result.metafile.outputs).filter(file=>file.endsWith(ext));
  assert.equal(files.length,1);
  const file=files[0];
  console.log(basename(file),result.metafile.outputs[file].bytes);
  return '/monitor/compiled/'+basename(file);
}
const code=asset(app,'.js'),style=asset(css,'.css');
assert(stripped.includes('</head>'));
writeFileSync(index,stripped.replace('</head>',`<link rel="stylesheet" href="${style}">\n<script type="module" src="${code}"></script>\n</head>`));
