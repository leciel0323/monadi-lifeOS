import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const supabase=createClient('https://tlannzitwptndqqunpfs.supabase.co','sb_publishable_xfr5YDgDuEhA-51zVhDaaw_xNlIx3S9',{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce',storageKey:'lifelog-auth-v1'}});
const ui=window.lifeLogBridge.menu();
ui.status.textContent='同期機能を確認中…（診断版2）';
const bridge=window.lifeLogBridge;
const META_KEY='lifelog-sync-meta-v1',OWNER_KEY='lifelog-sync-owner-v1';
function loadMeta(){try{let m=JSON.parse(localStorage.getItem(META_KEY));if(m&&typeof m==='object')return {days:m.days||{},meals:m.meals||{},templates:m.templates||0,goals:m.goals||0};}catch{}return {days:{},meals:{},templates:0,goals:0};}
let meta=loadMeta(),before=bridge.snapshot(),user=null,initialized=false,starting=false,pending=false,timer=null,incoming=false,sequence=0,needsRun=false;
function say(s){ui.status.textContent=s;ui.status.dataset.syncVersion='diagnostics2';}
function showUser(u){user=u;ui.login.textContent=u?'ログイン済み':'ログイン';ui.logout.hidden=!u;if(!u){initialized=false;say('ログインすると複数端末間でデータの同期ができます');}}
function saveMeta(){try{localStorage.setItem(META_KEY,JSON.stringify(meta))}catch{}}
function snapshot(){return bridge.snapshot()}
function asJSON(v){return JSON.stringify(v);}
function changed(){
 const after=snapshot();if(incoming){before=after;return}
 const now=Date.now();
 for(const day of new Set([...Object.keys(before.db.days||{}),...Object.keys(after.db.days||{})]))if(asJSON(before.db.days?.[day])!==asJSON(after.db.days?.[day]))meta.days[day]=now;
 for(const day of new Set([...Object.keys(before.extra.meals||{}),...Object.keys(after.extra.meals||{})]))if(asJSON(before.extra.meals?.[day])!==asJSON(after.extra.meals?.[day]))meta.meals[day]=now;
 if(asJSON(before.db.templates)!==asJSON(after.db.templates)||asJSON(before.db.habitSchedule)!==asJSON(after.db.habitSchedule))meta.templates=now;
 if(asJSON(before.extra.goals)!==asJSON(after.extra.goals))meta.goals=now;
 before=after;sequence++;saveMeta();if(user&&initialized)queue();
}
window.lifeLogSync={changed};
function queue(ms=1200){if(!user||!navigator.onLine)return;clearTimeout(timer);timer=setTimeout(()=>{timer=null;void sync()},ms)}
function meaningful(d){if(!d)return false;return Object.values(d.db.days||{}).some(x=>x&&(x.weight||x.memo||x.mood||x.waterMl||x.water||(x.habits||[]).some(h=>h.d)||(x.tasks||[]).length))||Object.values(d.extra.meals||{}).some(a=>Array.isArray(a)&&a.length)||!!d.extra.goals?.weight}
function select(l,r,lt,rt,localPreferred){if(l===undefined)return r;if(r===undefined)return l;if(asJSON(l)===asJSON(r))return l;if(lt>rt)return l;if(rt>lt)return r;return localPreferred?l:r}
function combine(local,cloud,remoteMeta,localPreferred){
 const cm=remoteMeta||{days:{},meals:{},templates:0,goals:0};
 const output={db:structuredClone(local.db),extra:structuredClone(local.extra)};
 const mergedMeta={days:{},meals:{},templates:Math.max(meta.templates,cm.templates||0),goals:Math.max(meta.goals,cm.goals||0)};
 output.db.days={};
 for(const key of new Set([...Object.keys(local.db.days||{}),...Object.keys(cloud.db.days||{})])){
 const a=meta.days[key]||0,b=cm.days?.[key]||0;
 let preferred=localPreferred;
 const left=local.db.days?.[key],right=cloud.db.days?.[key];
 if(a===b&&a===0&&left&&right){const lm=meaningful({db:{days:{[key]:left}},extra:{meals:{},goals:{}}}),rm=meaningful({db:{days:{[key]:right}},extra:{meals:{},goals:{}}});if(!lm&&rm)preferred=false;if(lm&&!rm)preferred=true}
 output.db.days[key]=select(left,right,a,b,preferred);mergedMeta.days[key]=Math.max(a,b);
 }
 const config=select(
 {templates:local.db.templates||[],habitSchedule:local.db.habitSchedule},
 {templates:cloud.db.templates||[],habitSchedule:cloud.db.habitSchedule},
 meta.templates||0,cm.templates||0,localPreferred
 );
 output.db.templates=config.templates;
 output.db.habitSchedule=config.habitSchedule;
 output.extra.meals={};
 for(const key of new Set([...Object.keys(local.extra.meals||{}),...Object.keys(cloud.extra.meals||{})])){
 const a=meta.meals[key]||0,b=cm.meals?.[key]||0;
 output.extra.meals[key]=select(local.extra.meals?.[key],cloud.extra.meals?.[key],a,b,localPreferred);
 mergedMeta.meals[key]=Math.max(a,b);
 }
 output.extra.goals=select(local.extra.goals,cloud.extra.goals,meta.goals||0,cm.goals||0,localPreferred)||{weight:''};
 return {output,mergedMeta};
}
function errorMessage(e){const code=String(e?.code||'');const m=String(e?.message||e);if(code==='42P01'||code==='PGRST205')return 'テーブルがAPIから見つかりません（'+code+'：'+m+'）。SupabaseのプロジェクトとSchema Cacheを確認してください';if(code==='42501')return 'アクセス権限がありません（'+code+'：'+m+'）';return (code?'['+code+'] ':'')+m}
async function sync(first=false){
 if(!user||!navigator.onLine){if(user)say('オフライン：端末内に保存中');return}
 if(pending){needsRun=true;return}
 pending=true;const startedVersion=sequence; say('同期中…');
 try{
  const currentUser=user.id;
  const {data:row,error:readError}=await supabase.from('life_log_data').select('payload').eq('user_id',currentUser).maybeSingle();
  if(readError)throw readError;
  if(!user||user.id!==currentUser)return;
  let local=snapshot(),final={output:local,mergedMeta:meta};
  if(row?.payload?.db&&row.payload.extra){
    const cloud=row.payload;
    let localPreferred=true;
    if(first&&meaningful(local)&&meaningful(cloud)&&!localStorage.getItem('lifelog-sync-linked-'+currentUser)){
      localPreferred=confirm('端末とクラウドの両方に記録があります。\nOK：同じ日付は端末の記録を優先\nキャンセル：同じ日付はクラウドを優先\n別の日付の記録は両方残します。');
    }
    final=combine(local,cloud,cloud.meta,localPreferred);
  }
  if(sequence!==startedVersion){queue(600);return}
  final.output=bridge.normalize(final.output);
  const {error:writeError}=await supabase.from('life_log_data').upsert({user_id:currentUser,payload:{format:'lifelog-sync-v1',...final.output,meta:final.mergedMeta},updated_at:new Date().toISOString()},{onConflict:'user_id'});
  if(writeError)throw writeError;
  if(!user||user.id!==currentUser)return;
  if(sequence!==startedVersion){queue(600);return}
  incoming=true;
  try{bridge.apply(final.output);meta=final.mergedMeta;saveMeta();before=snapshot()}finally{incoming=false}
  localStorage.setItem(OWNER_KEY,currentUser);
  localStorage.setItem('lifelog-sync-linked-'+currentUser,'true');
  initialized=true;say('同期済み · 自動同期中');
 }catch(e){initialized=true;say('同期エラー：'+errorMessage(e)+'。記録は端末に保存されています')}
 finally{pending=false;if(needsRun&&user){needsRun=false;queue(250)}}
}
async function begin(u){
 if(!u){showUser(null);return}
 if(starting||user?.id===u.id&&initialized)return;
 starting=true;showUser(u);say('同期の準備中…');
 try{
  const prev=localStorage.getItem(OWNER_KEY);
  if(prev&&prev!==u.id&&meaningful(snapshot())&&!confirm('別のGoogleアカウントです。端末内の記録をこのアカウントにも共有しますか？')){await supabase.auth.signOut();return}
  await sync(true);
 }finally{starting=false}
}
ui.login.onclick=async()=>{
 bridge.closeMenu();
 if(user){say('ログイン済み · '+ui.status.textContent);return}
 say('Googleログインに移動中…');
 const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});
 if(error)say('ログインエラー：'+errorMessage(error));
};
ui.logout.onclick=async()=>{
 bridge.closeMenu();
 if(!confirm('ログアウトしますか？ 端末内の記録は残ります。'))return;
 const {error}=await supabase.auth.signOut();
 if(error)say('ログアウトエラー：'+errorMessage(error));else showUser(null);
};
supabase.auth.onAuthStateChange((event,session)=>{
 if(event==='SIGNED_OUT'){showUser(null);return}
 if(session?.user&&(!user||user.id!==session.user.id))setTimeout(()=>{void begin(session.user)},0);
});
(async()=>{
 try{
  const {data,error}=await supabase.auth.getSession();
  if(error)throw error;
  if(data.session?.user)await begin(data.session.user);else showUser(null);
 }catch(e){say('ログイン状態を確認できません：'+errorMessage(e))}
})();
window.addEventListener('online',()=>queue(100));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue(200)});
setInterval(()=>{if(user&&initialized)queue(100)},45000);
