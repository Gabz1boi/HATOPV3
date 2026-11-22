import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const get = p=>readFileSync(new URL('../'+p, import.meta.url),'utf8');
test('HATOPV3 references only the fresh project and deployment',()=>{
 const docs=['PANDUAN_DARI_NOL_HATOPV3.md','CHECKLIST_PASANG.md','README.md','supabase/functions/hatop-qris/index.ts'];
 for(const p of docs){
  const s=get(p);
  assert.doesNotMatch(s,/hatopv-2|HATOPV2|HATOP_FINAL_SATU_PAKET/i,`${p} contains old project reference`);
 }
 assert.match(get('PANDUAN_DARI_NOL_HATOPV3.md'),/hatopv-3\.vercel\.app/);
 assert.match(get('PANDUAN_DARI_NOL_HATOPV3.md'),/HATOPV3/);
});
test('QRIS backend supports current Supabase secret keys as well as legacy service role',()=>{
 for(const p of ['supabase/functions/hatop-qris/index.ts','supabase/functions/hatop-qris-webhook/index.ts']){
  const s=get(p);
  assert.match(s,/SUPABASE_SECRET_KEYS/,`${p} needs modern secret keys`);
  assert.match(s,/SUPABASE_SERVICE_ROLE_KEY/,`${p} needs legacy fallback`);
  assert.match(s,/apikey:service/,`${p} should send service apikey`);
 }
});
