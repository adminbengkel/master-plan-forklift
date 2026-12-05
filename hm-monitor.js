/* Monitoring HM Unit — sisa HM menuju servis PM berikutnya.
   Aturan (sesuai kesepakatan):
   - Titik awal = HM saat servis terakhir (dari WO aktual). Servis berikutnya jatuh tempo di titik awal + interval HM unit.
   - Urutan jenis servis mengikuti urutan PM master (fungsi jenis()), jadi servis besar (400/1200/2400, dst.) otomatis ikut siklus.
   - Toleransi keterlambatan default 50 HM setelah jatuh tempo.
   - Laju terkini dihitung dari beberapa jendela waktu (14/28/56 hari) agar fluktuasi terlihat sebagai rentang. */
(function(){
'use strict';
var DAY=864e5,SETKEY='mbkHmSettings';
var DEF={tol:50,warnHm:30,warnDay:10,stale:7,missDay:7,missAll:0};
var MAXRATE=24,flags=[],fieldInfo={n:0,unk:0,err:'',at:0,loading:false};
var st={cat:'',status:'act',q:''},cache=null,cacheKey='';
function $(id){return document.getElementById(id)}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function nf(n,d){return Number(n).toLocaleString('id-ID',{maximumFractionDigits:d||0,minimumFractionDigits:d||0})}
function loadSet(){var s=Object.assign({},DEF);try{var j=JSON.parse(localStorage.getItem(SETKEY)||'{}');Object.keys(DEF).forEach(function(k){var v=Number(j[k]);if(isFinite(v)&&v>=0)s[k]=v})}catch(e){}return s}
function saveSet(s){try{localStorage.setItem(SETKEY,JSON.stringify(s))}catch(e){}}
var SET=loadSet();
function todayMs(){var d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())}
function dms(ds){return Date.parse(ds+'T00:00:00Z')}
function fd(ms){var d=new Date(ms);return String(d.getUTCDate()).padStart(2,'0')+' '+['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'][d.getUTCMonth()]+' '+d.getUTCFullYear()}
function kindOf(u){return u.t==='T'?'Traktor':u.t==='B'?'Forklift Baterai':u.t==='W'?'Wheel Loader':'Forklift Diesel'}
function catKey(u){return u.t==='B'?'B':u.t==='T'?'T':u.t==='W'?'W':'D'}
function baseInt(u){return u.h||(u.t==='T'?100:u.t==='B'?100:200)}
function pmType(p,u){return u.t==='B'?100:jenis(p,u)}
function jobText(j,u){try{return u.t==='T'?(TRACTOR_JOBS[j]||''):(KJ[j]||'')}catch(e){return''}}

/* ---------- Pengumpulan data per unit dari WO aktual ---------- */
function collect(){
  var store=getRateWoSourceStore(),by=new Map();
  DATA.forEach(function(u){by.set(u.c,{unit:u,reads:[],svc:[]})});
  Object.values(store.records||{}).forEach(function(item){
    var r=item&&item.current||item;if(!r)return;
    var unit=rateUnitForRecord(r);if(!unit)return;
    var ds=reportImportedWoDate(r);if(!ds)return;               // WO belum selesai tidak dihitung
    var ms=dms(ds);if(!isFinite(ms))return;
    var hm=parseRateHm(r),o=by.get(unit.c);if(!o)return;
    if(hm!==null)o.reads.push({ms:ms,hm:hm,wo:String(r.woId||''),src:'WO'});
    var det=null;try{det=pmDetectService(r,unit)}catch(e){}
    if(det)o.svc.push({ms:ms,hm:hm,wo:String(r.woId||''),conf:det.conf});
  });
  // HM lapangan (form QR): window.mbkFieldHm = [{id,unit,ms,t,hm,by,status}] — divalidasi terhadap pembacaan sebelumnya
  flags=[];
  var fb={};(window.mbkFieldHm||[]).forEach(function(f){(fb[f.unit]=fb[f.unit]||[]).push(f)});
  Object.keys(fb).forEach(function(c){
    var o=by.get(c);if(!o)return;
    var base=o.reads.slice().sort(function(a,b){return a.ms-b.ms||a.hm-b.hm});
    fb[c].sort(function(a,b){return a.t-b.t}).forEach(function(f){
      if(f.status==='rejected')return;
      var prev=null;for(var i=base.length-1;i>=0;i--){if(base[i].ms<=f.ms){prev=base[i];break}}
      var why='';
      if(f.status!=='verified'&&prev){
        var days=Math.max(1,(f.ms-prev.ms)/DAY);
        if(f.hm<prev.hm-0.05)why='lebih kecil dari HM sebelumnya ('+nf(prev.hm,prev.hm%1?1:0)+')';
        else if((f.hm-prev.hm)/days>MAXRATE)why='naik '+nf(f.hm-prev.hm,1)+' HM dalam '+Math.round(days)+' hari (tidak wajar)';
      }
      if(why){flags.push({f:f,why:why});return}
      var rd={ms:f.ms,hm:f.hm,wo:'',src:'Lapangan'+(f.by?' ('+f.by+')':'')};
      o.reads.push(rd);base.push(rd);base.sort(function(a,b){return a.ms-b.ms||a.hm-b.hm});
    });
  });
  return by;
}

/* ---------- Perhitungan satu unit ---------- */
function calcUnit(o,now,S,openMap){
  var u=o.unit,res={unit:u,status:'nodata',notes:[]};
  o.reads.sort(function(a,b){return a.ms-b.ms||a.hm-b.hm});
  var reads=o.reads,last=reads[reads.length-1];
  if(last){res.hmNow=last.hm;res.hmDate=last.ms;res.hmAge=Math.round((now-last.ms)/DAY);res.hmSrc=last.src;}
  // servis: gabungkan WO servis yang berdekatan (≤5 hari) menjadi satu kejadian
  var sv=o.svc.slice().sort(function(a,b){return a.ms-b.ms}),ev=[];
  sv.forEach(function(s){var p=ev[ev.length-1];if(p&&s.ms-p.ms<=5*DAY){if(p.hm==null&&s.hm!=null){p.hm=s.hm;p.wo=s.wo}}else ev.push({ms:s.ms,hm:s.hm,wo:s.wo})});
  // servis tanpa HM sendiri: pakai pembacaan HM terdekat (≤5 hari)
  ev.forEach(function(e){if(e.hm==null){var best=null;reads.forEach(function(r){var d=Math.abs(r.ms-e.ms);if(d<=5*DAY&&(!best||d<best.d))best={d:d,hm:r.hm}});if(best){e.hm=best.hm;e.est=true}}});
  // nomor PM berikutnya: servis sejak jadwal master dimulai menggeser urutan
  var f0=Date.parse(u.f+'T00:00:00Z'),after=ev.filter(function(e){return e.ms>=f0-10*DAY}).length,nextP=(u.p||1)+after;
  res.nextP=nextP;res.nextType=pmType(nextP,u);res.nextJob=jobText(res.nextType,u);res.interval=baseInt(u);
  var lastEv=null;for(var i=ev.length-1;i>=0;i--){if(ev[i].hm!=null){lastEv=ev[i];break}}
  if(openMap&&openMap.get(u.c)&&openMap.get(u.c).length){res.open=openMap.get(u.c)[openMap.get(u.c).length-1]}
  if(lastEv){res.svcHm=lastEv.hm;res.svcDate=lastEv.ms;res.svcWo=lastEv.wo;if(lastEv.est)res.notes.push('HM servis diperkirakan dari pembacaan terdekat');
    var prev=null;for(var j=ev.length-1;j>=0;j--){if(ev[j]!==lastEv&&ev[j].hm!=null&&ev[j].ms<lastEv.ms){prev=ev[j];break}}
    if(prev){var dd=lastEv.hm-prev.hm;res.prevGap=dd;if(dd<res.interval-S.tol)res.notes.push('Servis terakhir hanya '+nf(dd)+' HM setelah servis sebelumnya (terlalu awal)')}
    res.due=lastEv.hm+res.interval}
  else res.notes.push(ev.length?'HM saat servis terakhir tidak terbaca di WO':'Belum ada WO servis terdeteksi');
  // laju: beberapa jendela waktu
  var rates=[];
  if(last){[14,28,56].forEach(function(W){var win=reads.filter(function(r){return r.ms>=last.ms-W*DAY});if(win.length>=2){var a=win[0],b=win[win.length-1],span=(b.ms-a.ms)/DAY;if(span>=5&&b.hm>=a.hm)rates.push({W:W,rate:(b.hm-a.hm)/span})}})}
  if(rates.length){var v=rates.map(function(x){return x.rate});res.rMin=Math.min.apply(null,v);res.rMax=Math.max.apply(null,v);res.rNow=(rates.filter(function(x){return x.W===28})[0]||rates[0]).rate}
  // status
  if(res.due!=null&&res.hmNow!=null){
    var sisa=res.due-res.hmNow;res.sisa=sisa;
    var worstDays=(res.rMax>0&&sisa>0)?sisa/res.rMax:null;
    if(sisa<-S.tol)res.status='over';
    else if(sisa<=0)res.status='due';
    else if(sisa<=S.warnHm||(worstDays!=null&&worstDays<=S.warnDay))res.status='warn';
    else res.status='ok';
    if(sisa>0&&res.rMax>0){res.dMin=sisa/res.rMax;res.dMax=res.rMin>0?sisa/res.rMin:null;res.dateMin=now+res.dMin*DAY;res.dateMax=res.dMax!=null?now+res.dMax*DAY:null}
    if(res.hmNow<res.svcHm)res.notes.push('HM terkini lebih kecil dari HM servis terakhir — periksa data')
  }
  return res;
}
var ST={over:{t:'Lewat toleransi',c:'over',o:0},due:{t:'Jatuh tempo',c:'due',o:1},warn:{t:'Waspada',c:'warn',o:2},ok:{t:'Aman',c:'ok',o:3},nodata:{t:'Data belum cukup',c:'nodata',o:4}};
function compute(){
  var key=(window.mbkWoStoreVersion||'')+'|'+JSON.stringify(SET)+'|'+todayMs();
  var store=getRateWoSourceStore();key+='|'+Object.keys(store.records||{}).length+'|'+(window.mbkFieldHm||[]).map(function(f){return f.id+f.status}).join(',').length+'|'+(window.mbkFieldHm||[]).length;
  if(cache&&cacheKey===key)return cache;
  var by=collect(),now=todayMs(),openMap=null;
  try{var sv=pmServices();openMap=sv&&sv.openByUnit}catch(e){}
  var rows=[];by.forEach(function(o){rows.push(calcUnit(o,now,SET,openMap))});
  cache=rows;cacheKey=key;return rows;
}

/* ---------- HM lapangan dari form QR (koleksi hm_reports) ----------
   Hemat kuota baca: hanya jendela 120 hari terakhir; data disimpan di cache browser dan
   kunjungan berikutnya hanya mengambil laporan BARU. Pembacaan penuh ulang sekali sehari / lewat "muat ulang penuh". */
var WIN_DAYS=120,CKEY='mbkHmFieldCache1',raw=[];
function cacheRead(){try{var c=JSON.parse(localStorage.getItem(CKEY)||'null');if(c&&c.v===1&&Array.isArray(c.docs))return c}catch(e){}return null}
function cacheWrite(full){try{var o=cacheRead()||{};localStorage.setItem(CKEY,JSON.stringify({v:1,uid:window.currentUser&&window.currentUser.uid,fullAt:full?Date.now():(o.fullAt||Date.now()),docs:raw}))}catch(e){}}
function rebuildField(){
  var norm=function(s){return String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'')};
  var known={},nk={};DATA.forEach(function(u){known[u.c.toUpperCase()]=u.c;nk[norm(u.c)]=u.c});
  var nkeys=Object.keys(nk),cmemo={};
  // cocokkan kode dari QR dengan kode master: persis, tanpa tanda baca, atau kode master lebih panjang/pendek (hanya bila satu unit yang cocok)
  var match=function(r){
    var code=String(r||'').trim().toUpperCase();if(known[code])return known[code];
    var n=norm(code);if(!n)return null;if(cmemo[n]!==undefined)return cmemo[n];
    var x=nk[n]||null;
    if(!x){var h=nkeys.filter(function(k){return k.length>n.length?(k.slice(-n.length)===n&&!/\d/.test(k.charAt(k.length-n.length-1)||'')):(n.slice(-k.length)===k&&!/\d/.test(n.charAt(n.length-k.length-1)||''))});if(h.length===1)x=nk[h[0]]}
    return cmemo[n]=x;
  };
  var out=[],unk={};
  raw.forEach(function(d){
    var c=match(d.unit),hm=Number(d.hm);
    if(!c){unk[String(d.unit||'').toUpperCase()]=1;return}
    if(!isFinite(hm))return;var dt=new Date(d.t);
    out.push({id:d.id,unit:c,hm:hm,by:d.by||'',status:d.status||'new',t:d.t,ms:Date.UTC(dt.getFullYear(),dt.getMonth(),dt.getDate()),orig:d.orig});
  });
  window.mbkFieldHm=out;fieldInfo.n=out.length;fieldInfo.unk=Object.keys(unk).length;fieldInfo.unkList=Object.keys(unk).slice(0,5);cache=null;
}
function mapDoc(d){var x=d.data(),dt=x.createdAt&&x.createdAt.toDate?x.createdAt.toDate():null;if(!dt)return null;return{id:d.id,unit:String(x.unit||''),hm:Number(x.hm),by:String(x.by||''),status:x.status||'new',t:dt.getTime(),orig:x.hmOriginal==null?undefined:Number(x.hmOriginal)}}
function fetchPages(q,acc){
  return q.limit(1000).get().then(function(sn){
    sn.docs.forEach(function(d){var r=mapDoc(d);if(r)acc.push(r)});
    if(sn.docs.length<1000)return acc;
    return fetchPages(q.startAfter(sn.docs[sn.docs.length-1]),acc);
  });
}
function loadField(force,full){
  if(fieldInfo.loading)return;
  if(!force&&fieldInfo.at&&Date.now()-fieldInfo.at<60000)return;
  if(!window.db||!window.currentUser)return;
  fieldInfo.loading=true;
  var now=Date.now(),cutoff=now-WIN_DAYS*864e5,c=cacheRead(),TS=firebase.firestore.Timestamp;
  var useCache=c&&c.uid===window.currentUser.uid&&!full&&now-(c.fullAt||0)<864e5;
  var base=window.db.collection('hm_reports').orderBy('createdAt','asc'),p;
  if(useCache){
    raw=c.docs.slice();var maxT=0;raw.forEach(function(r){if(r.t>maxT)maxT=r.t});
    p=fetchPages(base.where('createdAt','>=',TS.fromMillis(Math.max(maxT,cutoff))),[]).then(function(add){
      var by={};raw.forEach(function(r){by[r.id]=r});add.forEach(function(r){by[r.id]=r});
      raw=Object.keys(by).map(function(k){return by[k]}).filter(function(r){return r.t>=cutoff});cacheWrite(false);
    });
  }else{
    p=fetchPages(base.where('createdAt','>=',TS.fromMillis(cutoff)),[]).then(function(all){raw=all;cacheWrite(true)});
  }
  p.then(function(){rebuildField();fieldInfo.err='';fieldInfo.at=Date.now()})
  .catch(function(e){fieldInfo.err=(e&&e.code==='permission-denied')?'Tidak ada izin membaca hm_reports (periksa aturan Firestore).':String((e&&e.message)||e);fieldInfo.at=Date.now()})
  .then(function(){fieldInfo.loading=false;if($('hmMonitorPage'))paint()});
}
function fail(e){alert('Gagal menyimpan: '+((e&&e.code==='permission-denied')?'tidak punya izin untuk tindakan ini.':(e&&e.message)||e))}
function isAdminRole(){return window.currentRole==='admin'}
function decide(id,status){
  if(!window.db)return;
  window.db.collection('hm_reports').doc(id).update({status:status}).then(function(){
    raw.forEach(function(r){if(r.id===id)r.status=status});cacheWrite(false);rebuildField();paint();
  }).catch(fail);
}
function editHm(id){
  var r=raw.filter(function(x){return x.id===id})[0];if(!r)return;
  var v=prompt('HM baru untuk '+r.unit+' (sebelumnya '+r.hm+'):',r.hm);if(v===null)return;
  var n=Number(String(v).trim().replace(/\s/g,'').replace(',','.'));
  if(!isFinite(n)||n<=0||n>200000){alert('Angka HM tidak valid.');return}
  var upd={hm:Math.round(n*10)/10,editedAt:firebase.firestore.FieldValue.serverTimestamp()};
  if(r.orig==null)upd.hmOriginal=r.hm;
  window.db.collection('hm_reports').doc(id).update(upd).then(function(){
    if(r.orig==null)r.orig=r.hm;r.hm=upd.hm;cacheWrite(false);rebuildField();paint();
  }).catch(fail);
}
function delHm(id){
  var r=raw.filter(function(x){return x.id===id})[0];if(!r)return;
  if(!confirm('Hapus laporan '+r.unit+' · '+r.hm+' HM ini secara permanen?'))return;
  window.db.collection('hm_reports').doc(id).delete().then(function(){
    raw=raw.filter(function(x){return x.id!==id});cacheWrite(false);rebuildField();paint();
  }).catch(fail);
}

/* ---------- Tampilan ---------- */
function build(){
  var main=$('appMain');if(!main||$('hmMonitorPage'))return;
  var css=document.createElement('style');css.id='hm-css';
  css.textContent=
  '#appShell[data-active-view="hmMonitor"] #appMain [data-view]:not([data-view="hmMonitor"]){display:none!important}'+
  '#hmMonitorPage{color:#0f172a}'+
  '#hmMonitorPage .hm-tool{display:flex;flex-wrap:wrap;gap:10px;align-items:end;background:#fff;border:1px solid #e6ecf6;border-radius:14px;padding:14px;margin-bottom:12px}'+
  '#hmMonitorPage .hm-f{display:flex;flex-direction:column;gap:5px;min-width:0}'+
  '#hmMonitorPage .hm-f label{font-size:11px;font-weight:800;letter-spacing:.03em;text-transform:uppercase;color:#334155}'+
  '#hmMonitorPage .hm-f input,#hmMonitorPage .hm-f select{height:40px;border:1px solid #cbd5e1;border-radius:10px;padding:0 10px;background:#fff;color:#0f172a;font:13px/1 inherit;min-width:150px}'+
  '#hmMonitorPage .hm-f.sm input{min-width:0;width:84px}'+
  '#hmMonitorPage .hm-set{flex:1 0 100%}#hmMonitorPage .hm-set summary{cursor:pointer;font:700 12px/1 inherit;color:#2563eb;padding:4px 0}#hmMonitorPage .hm-setbody{display:flex;flex-wrap:wrap;gap:10px;margin-top:8px}'+
  '#hmMonitorPage .hm-fld{background:#fff;border:1px solid #e6ecf6;border-radius:14px;padding:12px 14px;margin-bottom:12px;font-size:12.5px;color:#334155}#hmMonitorPage .hm-fld b{color:#0f172a}#hmMonitorPage .hm-fld .bad{color:#b91c1c;font-weight:700}#hmMonitorPage .hm-fl{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 0;border-top:1px solid #eef2f7}#hmMonitorPage .hm-fl span{flex:1 1 220px}#hmMonitorPage .hm-fl button{border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:6px 10px;font:700 12px/1 inherit;cursor:pointer;color:#0f172a}#hmMonitorPage .hm-fl button.y{background:#dcfce7;border-color:#86efac;color:#15803d}#hmMonitorPage .hm-fl button.n{background:#fee2e2;border-color:#fca5a5;color:#b91c1c}'+
  '#hmMonitorPage .hm-chips{display:flex;flex-wrap:wrap;gap:8px;margin:2px 0 12px}'+
  '#hmMonitorPage .hm-chip{border:1px solid #dbe3f0;border-radius:999px;background:#fff;padding:6px 12px;font:700 12px/1 inherit;cursor:pointer;color:#334155}'+
  '#hmMonitorPage .hm-chip b{margin-right:6px;font-size:13px}'+
  '#hmMonitorPage .hm-chip.on{outline:2px solid #2563eb}'+
  '#hmMonitorPage .hm-chip.over{background:#fee2e2;color:#b91c1c;border-color:#fca5a5}#hmMonitorPage .hm-chip.due{background:#ffedd5;color:#c2410c;border-color:#fdba74}#hmMonitorPage .hm-chip.warn{background:#fef3c7;color:#b45309;border-color:#fcd34d}#hmMonitorPage .hm-chip.ok{background:#dcfce7;color:#15803d;border-color:#86efac}#hmMonitorPage .hm-chip.nodata{background:#e2e8f0;color:#475569;border-color:#cbd5e1}'+
  '#hmMonitorPage .hm-wrap{background:#fff;border:1px solid #e6ecf6;border-radius:14px;overflow:auto}'+
  '#hmMonitorPage table{width:100%;border-collapse:collapse;font-size:12.5px;table-layout:auto}#hmMonitorPage td>div{min-width:0}'+
  '#hmMonitorPage th{position:sticky;top:0;background:#f8fafc;color:#475569;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.03em;padding:10px 12px;border-bottom:1px solid #e2e8f0;white-space:nowrap}'+
  '#hmMonitorPage td{padding:9px 10px;border-bottom:1px solid #eef2f7;vertical-align:top;color:#0f172a;background:#fff}#hmMonitorPage td,#hmMonitorPage th{text-align:left}#hmMonitorPage th{padding:10px 10px}#hmMonitorPage tr:hover td{background:#f8fafc}'+
  '#hmMonitorPage td small{display:block;color:#64748b;font-size:11px;line-height:1.35;margin-top:2px}'+
  '#hmMonitorPage .u{font-weight:800;font-size:13.5px}'+
  '#hmMonitorPage .pill{display:inline-block;padding:4px 10px;border-radius:999px;font-weight:800;font-size:11.5px;white-space:nowrap}'+
  '#hmMonitorPage .pill.over{background:#fee2e2;color:#b91c1c}#hmMonitorPage .pill.due{background:#ffedd5;color:#c2410c}#hmMonitorPage .pill.warn{background:#fef3c7;color:#b45309}#hmMonitorPage .pill.ok{background:#dcfce7;color:#15803d}#hmMonitorPage .pill.nodata{background:#e2e8f0;color:#475569}'+
  '#hmMonitorPage .neg{color:#b91c1c;font-weight:800}#hmMonitorPage .stale{color:#b45309;font-weight:700}'+
  '#hmMonitorPage .note{color:#64748b;font-size:12px;margin:10px 2px}#hmMonitorPage .hm-open{color:#0e7490;font-weight:700}'+
  '#hmMonitorPage .hm-empty{padding:26px;text-align:center;color:#64748b}'+
  '@media(max-width:700px){#hmMonitorPage .hm-tool{display:grid;grid-template-columns:1fr 1fr}#hmMonitorPage .hm-f input,#hmMonitorPage .hm-f select{min-width:0;width:100%}#hmMonitorPage .hm-f.sm input{width:100%}'+
  '#hmMonitorPage table,#hmMonitorPage tbody,#hmMonitorPage tr,#hmMonitorPage td{display:block}#hmMonitorPage thead{display:none}#hmMonitorPage tr{padding:10px 12px;border-bottom:1px solid #e2e8f0}#hmMonitorPage td{border:0;padding:3px 0;display:flex;gap:10px;justify-content:space-between;text-align:right}#hmMonitorPage td::before{content:attr(data-l);color:#64748b;font-size:11px;text-align:left;flex:0 0 38%}#hmMonitorPage td>div{flex:1}}';
  document.head.appendChild(css);
  var sec=document.createElement('section');sec.id='hmMonitorPage';sec.setAttribute('data-view','hmMonitor');sec.hidden=true;sec.style.display='none';
  sec.innerHTML=
  '<div class="hm-tool">'+
   '<div class="hm-f"><label for="hmCat">Jenis unit</label><select id="hmCat"><option value="">Semua jenis unit</option><option value="D">Forklift Diesel</option><option value="B">Forklift Baterai</option><option value="T">Traktor</option><option value="W">Wheel Loader</option></select></div>'+
   '<div class="hm-f"><label for="hmStatus">Status</label><select id="hmStatus"><option value="act">Perlu perhatian</option><option value="all">Semua status</option><option value="over">Lewat toleransi</option><option value="due">Jatuh tempo</option><option value="warn">Waspada</option><option value="ok">Aman</option><option value="nodata">Data belum cukup</option><option value="stale">HM perlu diperbarui</option></select></div>'+
   '<div class="hm-f"><label for="hmQ">Cari kode unit</label><input type="search" id="hmQ" list="hmUnits" placeholder="mis. A72 atau T1" autocomplete="off"><datalist id="hmUnits"></datalist></div>'+
   '<details class="hm-set"><summary>Pengaturan batas</summary><div class="hm-setbody">'+
   '<div class="hm-f sm"><label for="hmTol">Toleransi (HM)</label><input type="number" id="hmTol" min="0" step="5"></div>'+
   '<div class="hm-f sm"><label for="hmWarnHm">Waspada (HM)</label><input type="number" id="hmWarnHm" min="0" step="5"></div>'+
   '<div class="hm-f sm"><label for="hmWarnDay">Waspada (hari)</label><input type="number" id="hmWarnDay" min="0" step="1"></div>'+
   '<div class="hm-f sm"><label for="hmStale">HM basi (hari)</label><input type="number" id="hmStale" min="1" step="1"></div>'+
   '<div class="hm-f sm"><label for="hmMissDay">Belum lapor (hari)</label><input type="number" id="hmMissDay" min="1" step="1"></div>'+
   '</div></details>'+
  '</div><div id="hmField"></div><div class="hm-chips" id="hmChips"></div><div class="hm-wrap" id="hmTable"></div><p class="note" id="hmNote"></p>';
  main.appendChild(sec);
  $('hmCat').onchange=function(){st.cat=this.value;paint()};
  $('hmStatus').onchange=function(){st.status=this.value;paint()};
  $('hmQ').oninput=function(){st.q=this.value;paint()};
  [['hmTol','tol'],['hmWarnHm','warnHm'],['hmWarnDay','warnDay'],['hmStale','stale'],['hmMissDay','missDay']].forEach(function(p){var el=$(p[0]);el.value=SET[p[1]];el.onchange=function(){var v=Number(this.value);if(isFinite(v)&&v>=0){SET[p[1]]=v;saveSet(SET)}else this.value=SET[p[1]];paint()}});
  var dl=$('hmUnits');dl.innerHTML=DATA.map(function(u){return'<option value="'+esc(u.c)+'">'}).join('');
}
function paint(){
  var host=$('hmTable');if(!host)return;
  var rows;try{rows=compute()}catch(e){host.innerHTML='<div class="hm-empty">Data WO belum siap: '+esc(e.message||e)+'</div>';return}
  paintField();
  var q=st.q.trim().toLowerCase();
  var base=rows.filter(function(r){return(!st.cat||catKey(r.unit)===st.cat)&&(!q||r.unit.c.toLowerCase().indexOf(q)>=0)});
  var cnt={over:0,due:0,warn:0,ok:0,nodata:0,stale:0};base.forEach(function(r){cnt[r.status]++;if(r.hmAge!=null&&r.hmAge>SET.stale)cnt.stale++});
  var order=['over','due','warn','ok','nodata'];
  $('hmChips').innerHTML=order.map(function(k){return'<button type="button" class="hm-chip '+k+(st.status===k?' on':'')+'" data-s="'+k+'"><b>'+nf(cnt[k])+'</b>'+ST[k].t+'</button>'}).join('')+'<button type="button" class="hm-chip nodata'+(st.status==='stale'?' on':'')+'" data-s="stale"><b>'+nf(cnt.stale)+'</b>HM perlu diperbarui</button>';
  $('hmChips').querySelectorAll('.hm-chip').forEach(function(b){b.onclick=function(){st.status=st.status===b.dataset.s?'act':b.dataset.s;$('hmStatus').value=st.status;paint()}});
  var list=base.filter(function(r){
    if(st.status==='all')return true;if(st.status==='act')return r.status==='over'||r.status==='due'||r.status==='warn';
    if(st.status==='stale')return r.hmAge!=null&&r.hmAge>SET.stale;return r.status===st.status});
  list.sort(function(a,b){return ST[a.status].o-ST[b.status].o||(a.sisa==null?1e9:a.sisa)-(b.sisa==null?1e9:b.sisa)||a.unit.c.localeCompare(b.unit.c,'id',{numeric:true})});
  if(!list.length){host.innerHTML='<div class="hm-empty">'+(rows.some(function(r){return r.hmNow!=null})?'Tidak ada unit pada filter ini.':'Belum ada data WO yang diimpor, atau data WO masih dimuat dari Firebase.')+'</div>'}
  else{
    var h='<table><thead><tr><th>Unit</th><th>HM terkini</th><th>Servis terakhir</th><th>Servis berikutnya</th><th>Sisa HM</th><th>Laju (HM/hari)</th><th>Perkiraan</th><th>Status</th></tr></thead><tbody>';
    list.forEach(function(r){
      var u=r.unit,hmTxt=r.hmNow!=null?nf(r.hmNow,r.hmNow%1?1:0)+' HM':'—';
      var age=r.hmAge!=null?'<small class="'+(r.hmAge>SET.stale?'stale':'')+'">'+fd(r.hmDate)+' ('+(r.hmAge<=0?'hari ini':r.hmAge+' hari lalu')+') · '+esc(r.hmSrc)+'</small>':'<small>belum ada HM terbaca</small>';
      var sv=r.svcHm!=null?nf(r.svcHm,r.svcHm%1?1:0)+' HM<small>'+fd(r.svcDate)+(r.svcWo?' · '+esc(r.svcWo):'')+'</small>':'—';
      var nx='PM '+nf(r.nextType)+' HM'+(r.due!=null?'<small>jatuh tempo '+nf(r.due)+' HM<br>batas toleransi '+nf(r.due+SET.tol)+' HM</small>':'');
      var sisa=r.sisa!=null?'<span class="'+(r.sisa<0?'neg':'')+'">'+(r.sisa>0?nf(r.sisa):r.sisa===0?'0':'−'+nf(Math.abs(r.sisa)))+' HM</span>'+(r.sisa<0?'<small>'+(r.sisa>=-SET.tol?'dalam toleransi (sisa '+nf(SET.tol+r.sisa)+' HM)':'melewati toleransi')+'</small>':''):'—';
      var rate=r.rNow!=null?nf(r.rMin,1)+' – '+nf(r.rMax,1)+'<small>terkini '+nf(r.rNow,1)+'</small>':'<small>belum cukup data</small>';
      var est='—';if(r.dMin!=null){est=r.dMax!=null&&Math.round(r.dMax)>Math.round(r.dMin)?Math.max(0,Math.round(r.dMin))+'–'+Math.round(r.dMax)+' hari':Math.max(0,Math.round(r.dMin))+' hari';est+='<small>'+(r.dateMax!=null&&Math.round(r.dMax)>Math.round(r.dMin)?fd(r.dateMin)+' – '+fd(r.dateMax):'± '+fd(r.dateMin))+'</small>'}else if(r.status==='due'||r.status==='over')est='Sekarang';
      var notes=r.notes.slice();if(r.open)notes.unshift('<span class="hm-open">WO servis sedang berjalan ('+esc(r.open.woId)+')</span>');
      h+='<tr><td data-l="Unit"><div><span class="u">'+esc(u.c)+'</span><small>'+kindOf(u)+' · '+esc(u.d||'-')+'</small></div></td>'+
        '<td data-l="HM terkini"><div>'+hmTxt+age+'</div></td><td data-l="Servis terakhir"><div>'+sv+'</div></td><td data-l="Servis berikutnya"><div>'+nx+'</div></td>'+
        '<td data-l="Sisa HM"><div>'+sisa+'</div></td><td data-l="Laju (HM/hari)"><div>'+rate+'</div></td><td data-l="Perkiraan"><div>'+est+'</div></td>'+
        '<td data-l="Status"><div><span class="pill '+ST[r.status].c+'">'+ST[r.status].t+'</span>'+notes.map(function(n){return'<small>'+(n.indexOf('<span')===0?n:esc(n))+'</small>'}).join('')+'</div></td></tr>';
    });
    host.innerHTML=h+'</tbody></table>';
  }
  $('hmNote').textContent='Servis berikutnya jatuh tempo di HM servis terakhir + interval unit (Diesel/Baterai/Traktor sesuai master, Wheel Loader 250). Toleransi '+SET.tol+' HM setelah jatuh tempo. Perkiraan hari memakai rentang laju 14/28/56 hari terakhir. HM terkini diambil dari laporan operator (QR) dan WO aktual yang sudah selesai; servis dibaca dari WO.'+' Menampilkan '+nf(list.length)+' dari '+nf(base.length)+' unit.';
}
function paintField(){
  var el=$('hmField');if(!el)return;
  var h='<b>HM dari operator (QR):</b> ';
  if(fieldInfo.err)h+='<span class="bad">'+esc(fieldInfo.err)+'</span>';
  else if(fieldInfo.loading&&!fieldInfo.at)h+='memuat...';
  else{
    var last=0;(window.mbkFieldHm||[]).forEach(function(f){if(f.t>last)last=f.t});
    h+=nf(fieldInfo.n)+' laporan'+(last?', terakhir '+fd(Date.UTC(new Date(last).getFullYear(),new Date(last).getMonth(),new Date(last).getDate())):'');
    if(fieldInfo.unk)h+=' · <span class="bad">'+fieldInfo.unk+' kode unit tidak dikenal (diabaikan): '+esc((fieldInfo.unkList||[]).join(', '))+'</span>';
    h+=' · <a href="#" id="hmReload">muat ulang</a> · <a href="#" id="hmReloadFull">muat ulang penuh</a>';
    if(flags.length){
      h+='<div style="margin-top:8px"><b class="bad">'+flags.length+' laporan perlu dicek</b> (tidak dipakai dalam perhitungan sampai diterima):';
      flags.slice(0,30).forEach(function(x){var f=x.f;h+='<div class="hm-fl"><span><b>'+esc(f.unit)+'</b> · '+nf(f.hm,f.hm%1?1:0)+' HM · '+fd(f.ms)+(f.by?' · '+esc(f.by):'')+'<br><small>'+esc(x.why)+'</small></span><button class="y" data-id="'+esc(f.id)+'" data-a="verified">Terima</button><button class="n" data-id="'+esc(f.id)+'" data-a="rejected">Tolak</button></div>'});
      if(flags.length>30)h+='<div class="hm-fl"><span>…dan '+(flags.length-30)+' lainnya</span></div>';
      h+='</div>';
    }
  }
  // unit belum lapor (untuk pengingat lewat WA)
  if(!fieldInfo.err&&fieldInfo.at){
    var lastBy={};(window.mbkFieldHm||[]).forEach(function(f){if(f.status==='rejected')return;var o=lastBy[f.unit];if(!o||f.t>o.t)lastBy[f.unit]=f});
    var nowT=Date.now(),lim=SET.missDay*864e5,all2=!!SET.missAll;
    var miss=DATA.filter(function(u){var l=lastBy[u.c];return all2?(!l||nowT-l.t>lim):(l&&nowT-l.t>lim)}).map(function(u){var l=lastBy[u.c];return{u:u,l:l,days:l?Math.floor((nowT-l.t)/864e5):null}});
    var rep=DATA.filter(function(u){return lastBy[u.c]}).length;
    miss.sort(function(a,b){return(b.days==null?1e9:b.days)-(a.days==null?1e9:a.days)||a.u.c.localeCompare(b.u.c,'id',{numeric:true})});
    window.__hmMiss=miss;
    h+='<details class="hm-miss"'+(st.mopen?' open':'')+' style="margin-top:10px"><summary style="cursor:pointer;font-weight:700;color:#2563eb">Unit belum lapor &gt; '+SET.missDay+' hari ('+nf(miss.length)+(all2?' dari '+nf(DATA.length)+' unit':' dari '+nf(rep)+' unit yang pernah lapor')+')</summary>'+
      '<div style="margin:8px 0;display:flex;flex-wrap:wrap;gap:8px;align-items:center"><select id="hmMissScope" style="height:34px;border:1px solid #cbd5e1;border-radius:8px;padding:0 8px;color:#0f172a;background:#fff;font-size:13px"><option value="0"'+(all2?'':' selected')+'>Hanya unit yang pernah lapor</option><option value="1"'+(all2?' selected':'')+'>Semua unit (termasuk belum pernah lapor)</option></select>'+
      '<button type="button" id="hmMissCopy" style="border:1px solid #86efac;background:#dcfce7;color:#15803d;border-radius:8px;padding:8px 12px;font:700 12px/1 inherit;cursor:pointer">Salin teks untuk WA</button><span id="hmMissMsg" style="color:#15803d;font-weight:700"></span></div>';
    if(!miss.length)h+='<div class="hm-fl"><span>Semua unit '+(all2?'':'yang pernah lapor ')+'sudah melapor dalam '+SET.missDay+' hari terakhir.</span></div>';
    miss.slice(0,200).forEach(function(x){h+='<div class="hm-fl"><span><b>'+esc(x.u.c)+'</b> · '+esc(x.u.d||'-')+' <small>'+(x.l?'terakhir '+x.days+' hari lalu ('+nf(x.l.hm,x.l.hm%1?1:0)+' HM'+(x.l.by?', '+esc(x.l.by):'')+')':'belum pernah lapor')+'</small></span></div>'});
    if(miss.length>200)h+='<div class="hm-fl"><span>…dan '+(miss.length-200)+' lainnya (tersalin semua di teks WA)</span></div>';
    h+='</details>';
  }
  // riwayat laporan (edit / hapus)
  if(!fieldInfo.err&&(window.mbkFieldHm||[]).length){
    var hq=(st.hq||'').trim().toLowerCase(),fl={};flags.forEach(function(x){fl[x.f.id]=x.why});
    var all=(window.mbkFieldHm||[]).filter(function(f){return!hq||f.unit.toLowerCase().indexOf(hq)>=0}).sort(function(a,b){return b.t-a.t}).slice(0,hq?60:20);
    var adm=isAdminRole(),mgr=adm||['supervisor','head_bengkel','kepala_bengkel'].indexOf(window.currentRole)>=0;
    h+='<details class="hm-hist"'+(st.hopen?' open':'')+' style="margin-top:10px"><summary style="cursor:pointer;font-weight:700;color:#2563eb">Riwayat laporan'+(hq?'':' (20 terbaru)')+'</summary>'+
      '<div style="margin:8px 0"><input type="search" id="hmHq" placeholder="Cari kode unit..." value="'+esc(st.hq||'')+'" style="height:34px;border:1px solid #cbd5e1;border-radius:8px;padding:0 10px;color:#0f172a;background:#fff;font-size:13px"></div>';
    if(!all.length)h+='<div class="hm-fl"><span>Tidak ada laporan.</span></div>';
    all.forEach(function(f){
      var tag=f.status==='rejected'?' · <b class="bad">ditolak</b>':f.status==='verified'?' · diterima':fl[f.id]?' · <b class="bad">perlu dicek</b>':'';
      var d=new Date(f.t),tm=fd(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()))+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
      h+='<div class="hm-fl"><span><b>'+esc(f.unit)+'</b> · '+nf(f.hm,f.hm%1?1:0)+' HM'+(f.orig!=null?' <small>(dikoreksi dari '+nf(f.orig,f.orig%1?1:0)+')</small>':'')+' · '+tm+(f.by?' · '+esc(f.by):'')+tag+'</span>'+
        (mgr?(f.status==='rejected'?'<button class="y" data-id="'+esc(f.id)+'" data-a="verified">Terima</button>':'<button class="n" data-id="'+esc(f.id)+'" data-a="rejected">Tolak</button>'):'')+
        (adm?'<button data-ed="'+esc(f.id)+'">Edit HM</button><button class="n" data-del="'+esc(f.id)+'">Hapus</button>':'')+'</div>';
    });
    h+='</details>';
  }
  el.className='hm-fld';el.innerHTML=h;
  var r=$('hmReload');if(r)r.onclick=function(e){e.preventDefault();loadField(true)};
  var rf=$('hmReloadFull');if(rf)rf.onclick=function(e){e.preventDefault();loadField(true,true)};
  var md=el.querySelector('.hm-miss');if(md)md.addEventListener('toggle',function(){st.mopen=md.open});
  var ms=$('hmMissScope');if(ms)ms.onchange=function(){SET.missAll=Number(this.value)?1:0;saveSet(SET);st.mopen=true;paintField()};
  var mc=$('hmMissCopy');if(mc)mc.onclick=function(){
    var list=window.__hmMiss||[],by={};list.forEach(function(x){var k=x.u.d||'Lainnya';(by[k]=by[k]||[]).push(x.u.c)});
    var t='Pengingat update HM mingguan.\nUnit berikut belum lapor HM lebih dari '+SET.missDay+' hari:\n';
    Object.keys(by).forEach(function(k){t+='\n'+k+': '+by[k].join(', ')});
    t+='\n\nMohon scan QR di unit dan isi HM hari ini. Terima kasih.';
    var done=function(){var s=$('hmMissMsg');if(s){s.textContent='Tersalin';setTimeout(function(){s.textContent=''},2000)}};
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(done,function(){prompt('Salin teks ini:',t)});else prompt('Salin teks ini:',t);
  };
  var hd=el.querySelector('.hm-hist');if(hd)hd.addEventListener('toggle',function(){st.hopen=hd.open});
  var hqi=$('hmHq');if(hqi)hqi.oninput=function(){st.hq=this.value;st.hopen=true;var pos=this.selectionStart;paintField();var n=$('hmHq');if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}};
  el.querySelectorAll('button[data-ed]').forEach(function(b){b.onclick=function(){editHm(b.dataset.ed)}});
  el.querySelectorAll('button[data-del]').forEach(function(b){b.onclick=function(){delHm(b.dataset.del)}});
  el.querySelectorAll('button[data-id]').forEach(function(b){b.onclick=function(){decide(b.dataset.id,b.dataset.a)}});
}
window.mbkHmRender=function(){build();loadField(false);paint()};
window.mbkHmCompute=compute;      // untuk pengujian / Tanya Master
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build);else build();
})();
