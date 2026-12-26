// Publish only the browser bundle, the single font it embeds, and their licenses.
import {copyFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
const out=process.argv[2]||'_site/monitor/pdf-assets';
mkdirSync(out,{recursive:true});
for(const [source,target] of [
  ['jspdf/dist/jspdf.umd.min.js','jspdf.umd.min.js'],
  ['jspdf/LICENSE','jspdf-license.txt'],
  ['@expo-google-fonts/noto-sans-sc/400Regular/NotoSansSC_400Regular.ttf','NotoSansSC.ttf'],
  ['@expo-google-fonts/noto-sans-sc/LICENSE_FONT','font-license.txt']
]) copyFileSync(join('node_modules',source),join(out,target));
