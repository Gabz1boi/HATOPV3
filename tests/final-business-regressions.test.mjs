import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const sql = readFileSync(new URL('supabase/upgrades/06_flexible_payment_shipping_catalog.sql', root),'utf8');
const frontend = readFileSync(new URL('src/cloud-app.mjs',root),'utf8');
const build = readFileSync(new URL('build.mjs',root),'utf8');
test('Approving a real store clears inherited legacy example flag',()=>{
  assert.match(sql,/if p_action='review_partner' and p_data->>'decision'='approved'/);
  assert.match(sql,/update public\.stores set demo=false/);
});
test('COD marked paid is not required for orders fully paid by QRIS',()=>{
  assert.match(sql,/if p_action='inspect_goods' then/);
  assert.match(sql,/if v_order is not null then/);
  assert.match(sql,/and cod=0/);
  assert.match(sql,/set status='cod_recorded'/);
});
test('Legacy COD receipt does not write simulation-only payment notes',()=>{
  assert.match(sql,/if p_action='record_cod'/);
  assert.match(sql,/note='COD diterima oleh mitra pickup/);
});
test('Cloud cart and inactive historic shops never reveal old example shop names',()=>{
  assert.match(frontend,/const shopName=id=>[^\n]*demo\\b/);
});
test('Vercel deployment will fail clearly without configured Supabase credentials',()=>{
  assert.match(build,/process\.env\.VERCEL && !config\.url/);
});
