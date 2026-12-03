/* Tanya Master — panel tanya-jawab (ketik / suara) untuk Master MBK.
   Tanpa AI & tanpa biaya: pertanyaan dikenali dari pola kata, jawabannya dihitung dari data master.
   Dimuat dari index.html:  <script src="ask-master.js?v=1"></script>  (letakkan satu folder dengan index.html).
   Ringan: saat halaman dibuka hanya tombol kecil yang dibuat; panel & perhitungan baru berjalan setelah dipakai. */
(function(){
'use strict';
if(window.__mbkAsk)return;window.__mbkAsk=true;
var $=function(i){return document.getElementById(i)};
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}

/* ================= Waktu & angka ================= */
var BULAN=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
var MON={januari:1,jan:1,februari:2,feb:2,maret:3,april:4,apr:4,mei:5,juni:6,jun:6,juli:7,jul:7,agustus:8,agu:8,agt:8,september:9,sep:9,sept:9,oktober:10,okt:10,november:11,nov:11,desember:12,des:12};
function todayUtc(){var n=new Date();return Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())}
function fdate(ms){return new Date(ms).toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'})}
function fnum(n,d){return Number(n).toLocaleString('id-ID',{maximumFractionDigits:d==null?0:d,minimumFractionDigits:d==null?0:d})}
function ymKey(y,m0){return y+'-'+String(m0+1).padStart(2,'0')}
function monthLabel(key){var p=key.split('-');return BULAN[+p[1]-1]+' '+p[0]}
function monthRange(y,m0){return{from:Date.UTC(y,m0,1),to:Date.UTC(y,m0+1,1),kind:'month',y:y,m0:m0,label:BULAN[m0]+' '+y}}
function plural(n,s){return fnum(n)+' '+s}

/* ================= Normalisasi teks ================= */
var ALIAS={yg:'yang',utk:'untuk',dgn:'dengan',aja:'saja',gak:'tidak',ga:'tidak',ngga:'tidak',nggak:'tidak',tdk:'tidak',udah:'sudah',sdh:'sudah',blm:'belum',brp:'berapa',kpn:'kapan',bln:'bulan',thn:'tahun',mgg:'minggu',jd:'jadi',gmn:'bagaimana',gimana:'bagaimana',tlt:'telat',dr:'dari',bgt:'banget',klo:'kalau',kalo:'kalau',trs:'terus',sih:'',dong:'',deh:'',nih:'',tuh:'',ya:'',kok:'',lah:'',tolong:'',coba:'',mohon:'',please:'',pls:''};
function norm(s){
  s=String(s||'').toLowerCase().replace(/[^a-z0-9\s]/g,' ');
  var t=s.split(/\s+/).filter(Boolean),o=[];
  t.forEach(function(w){
    if(ALIAS[w]!==undefined){if(ALIAS[w])o.push(ALIAS[w]);return}
    if(w.length>5&&/nya$/.test(w))w=w.slice(0,-3);
    o.push(w);
  });
  return o.join(' ');
}
function lev(a,b){var m=a.length,n=b.length,d=[],i,j;for(i=0;i<=m;i++)d[i]=[i];for(j=1;j<=n;j++)d[0][j]=j;
  for(i=1;i<=m;i++)for(j=1;j<=n;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[m][n]}
function tokMatch(tok,p){
  if(tok===p)return true;
  if(p.length<6)return false;
  if(tok.length>=p.length&&tok.indexOf(p)>=0)return true;
  return tok.length>=5&&Math.abs(tok.length-p.length)<=1&&lev(tok,p)<=1;
}
function has(s,list){
  var t=s.split(' '),pad=' '+s+' ';
  for(var i=0;i<list.length;i++){
    var p=list[i];
    if(p.indexOf(' ')>=0){if(pad.indexOf(' '+p+' ')>=0)return true;continue}
    for(var j=0;j<t.length;j++)if(tokMatch(t[j],p))return true;
  }
  return false;
}

/* ================= Akses data master (aman bila belum siap) ================= */
function G(name){try{return (0,eval)(name)}catch(e){return undefined}}
function dataUnits(){var d=G('DATA');return Array.isArray(d)?d:[]}
function catOf(r){return r.t==='T'||r.t==='B'||r.t==='W'?r.t:'D'}
var CATN={D:'Forklift Diesel',B:'Forklift Baterai',T:'Traktor',W:'Wheel Loader',F:'Forklift'};
function catLabel(c){return CATN[c]||''}
function catOk(r,c){if(!c)return true;if(c==='F')return r.t!=='T'&&r.t!=='W';return catOf(r)===c}
function kindName(r){return CATN[catOf(r)]}
function woReady(){return !!window.mbkWoStoreReady}
function woRecords(){
  var f=G('getRateWoSourceStore'),st=f?f():(window.mbkGetWoStore?window.mbkGetWoStore():{records:{}});
  return Object.values((st&&st.records)||{}).map(function(i){return i&&i.current||i}).filter(Boolean);
}
function upcoming(){var f=G('getUpcomingRows');return f?f():[]}
var codeIdx=null,deptList=null;
function buildIdx(){
  if(codeIdx)return;codeIdx={};var dset={};
  dataUnits().forEach(function(r){codeIdx[String(r.c).toLowerCase().replace(/[\s\-_.]/g,'')]=r;if(r.d)dset[r.d]=1});
  deptList=Object.keys(dset).map(function(d){return{d:d,n:dnorm(d)}});
}
function findCode(raw){
  buildIdx();
  var s=String(raw||'').toLowerCase(),re=/\b([a-z]{1,10})[\s\-_.]?(\d{1,4})\b/g,m;
  var seen=[];
  while((m=re.exec(s))){var k=m[1]+m[2],r=codeIdx[k];if(r)return r;seen.push(k)}
  // toleransi: kode di data lebih panjang (mis. FD-A72) atau pengguna menulis sebagian; terima bila hanya satu unit yang cocok
  var keys=Object.keys(codeIdx);
  for(var i=0;i<seen.length;i++){
    if(!/\d/.test(seen[i]))continue;
    var h=keys.filter(function(c){return c.length>seen[i].length&&c.slice(-seen[i].length)===seen[i]&&!/\d/.test(c.charAt(c.length-seen[i].length-1)||'')});
    if(h.length===1)return codeIdx[h[0]];
  }
  var d=s.match(/\bunit\s+(\d{1,3})\b/);
  if(d){var hits=dataUnits().filter(function(r){var x=String(r.c).match(/(\d+)$/);return x&&+x[1]===+d[1]});if(hits.length===1)return hits[0]}
  return null;
}

/* ================= Kata kunci ================= */
var W={
  TELAT:['terlambat','telat','keterlambatan','molor','overdue','lewat jadwal','kelewat','ketinggalan','kelewatan'],
  SEDANG:['sedang dikerjakan','sedang dikerjain','belum selesai','masih dikerjakan','wo terbuka','wo open','sedang servis','sedang diservis','sedang proses','masih proses'],
  BELUM:['belum ada wo','belum diservis','belum di servis','belum servis','belum ada servis','belum pernah servis','belum dikerjakan','tidak ada wo servis','belum pm','belum dipm','belum di pm','belum ada pm'],
  AWAL:['lebih awal','servis maju','maju dari jadwal','lebih cepat','duluan dari jadwal','lebih dulu dari jadwal'],
  SESUAI:['sesuai jadwal','tepat waktu','tepat jadwal','on time','sesuai rencana','sesuai'],
  MENDEKATI:['mendekati jadwal','mendekati','hampir jatuh tempo','hampir jadwal'],
  MENUNGGU:['menunggu data','menunggu wo','masih menunggu'],
  SERING:['sering','tersering','terbanyak','paling banyak','langganan','berulang','seringkali','rentan','paling parah'],
  TOPHI:['tertinggi','paling tinggi','terbesar','paling besar','paling rajin','paling aktif','paling banyak dipakai','paling sering dipakai','paling sering pakai','paling sering dipake','terbanyak dipakai','sering dipakai'],
  TOPLO:['terendah','paling rendah','paling kecil','paling jarang dipakai','paling sedikit dipakai','jarang dipakai'],
  LAJU:['laju','lajur','kinerja','dipakai','dipake','utilisasi','produktivitas','hm per hari','hm hari','pemakaian','jam per hari'],
  UBAH:['perubahan','naik','turun','dibanding','bandingkan','berubah','dibandingkan','selisih laju','bertambah','berkurang'],
  UNC:['belum cukup','belum bisa dihitung','tidak bisa dihitung','tidak dapat dihitung','belum ada update hm','belum dihitung','belum terhitung','data hm belum'],
  RUSAK:['rusak','breakdown','break down','mogok','bermasalah','kerusakan','trouble','masalah'],
  RIWAYAT:['riwayat','history','histori','rekam jejak','catatan perbaikan','daftar perbaikan','list perbaikan'],
  PERBAIKI:['perbaikan','diperbaiki','repair','masuk bengkel','dibetulkan','diperbaikin','dibenerin','dibenahi'],
  TERAKHIR:['terakhir','terbaru','paling baru','baru saja','last'],
  WO:['wo','work order','workorder','order kerja'],
  WORK:['dikerjakan','dikerjain','pekerjaan','kerjaan','diservis','dilakukan','dikerjakan apa'],
  COUNT:['berapa','jumlah','total','ada berapa','banyaknya'],
  JADWAL:['jadwal','servis','service','pm','preventive','perawatan','maintenance','kapan','agenda'],
  NEXT:['terdekat','berikutnya','selanjutnya','mendatang','segera','akan datang','paling awal','berikut'],
  HM:['hm','hour meter','jam kerja','jam terakhir','jam pakai','jam operasi'],
  INFO:['interval','tiap berapa','berapa jam sekali','berapa hm sekali','periode servis','info unit','detail unit','spesifikasi'],
  ATT:['perlu perhatian','butuh perhatian','urgent','mendesak','prioritas','requiring attention','perhatian'],
  HELP:['bantuan','help','contoh pertanyaan','bisa apa','cara pakai','menu bantuan','apa saja yang bisa'],
  DEPT:['departemen','dept','bagian','divisi']
};
var STOP={};
('unit apa mana saja siapa yang di dari untuk dengan dan atau ada berapa jumlah total kapan bulan tahun minggu hari ini itu lalu depan kemarin besok lusa sekarang terakhir terbaru riwayat history sering paling banyak jadwal servis service pm wo laju kerja hm jam breakdown rusak perbaikan diperbaiki terlambat telat belum sudah sesuai lebih awal forklift traktor tractor loader wheel diesel solar baterai battery listrik electric kode data departemen dept bagian divisi tiap interval info detail daftar list tampilkan lihat cari carikan tunjukkan saya kita kami kapan masuk bengkel sedang akan tidak bisa bisakah apakah apa kah lagi juga masih semua seluruh setahun ke depan menurut berdasarkan terdekat berikutnya').split(' ').forEach(function(w){STOP[w]=1});

function catIn(s){
  var f=[];
  if(has(s,['wheel loader','loader','wl']))f.push('W');
  if(has(s,['traktor','tractor','trailer']))f.push('T');
  if(has(s,['baterai','battery','listrik','electric','elektrik','aki']))f.push('B');
  if(has(s,['diesel','solar']))f.push('D');
  if(f.length>1)return'';           // beberapa jenis disebut sekaligus = tanpa filter
  if(f.length)return f[0];
  if(has(s,['forklift','fork lift','fork']))return'F';
  return'';
}
var DA={gudang:'gd',bahan:'bhn',powder:'pwd',serbuk:'pwd',departemen:'',dept:''};
function dnorm(s){return norm(s).split(' ').map(function(w){return DA[w]!==undefined?DA[w]:w}).filter(Boolean).join(' ')}
function findDept(s){
  buildIdx();if(!deptList.length)return null;
  s=dnorm(s);var t=s.split(' '),best=null,bestLen=0,i,n,k,gram,hits;
  for(i=0;i<t.length;i++){
    if(STOP[t[i]]||t[i].length<2)continue;
    for(n=1;n<=4&&i+n<=t.length;n++){
      var seg=t.slice(i,i+n);if(seg.some(function(x){return STOP[x]}))break;
      gram=seg.join(' ');if(gram.length<4)continue;
      hits=deptList.filter(function(x){return (' '+x.n+' ').indexOf(' '+gram+' ')>=0||x.n.indexOf(gram)>=0});
      if(hits.length&&gram.length>bestLen){best=hits;bestLen=gram.length}
    }
  }
  if(!best)return null;
  // abaikan kecocokan satu kata pendek yang bukan nama departemen
  if(bestLen<5)return null;
  return{names:best.map(function(x){return x.d})};
}
function pmIn(s){
  var m=s.match(/\bpm (\d{3,4})\b/)||s.match(/\b(\d{3,4}) (?:jam|hm)\b/)||s.match(/\bpm(\d{3,4})\b/);
  return m?+m[1]:0;
}

/* ---- tanggal / periode ---- */
function parseWhen(raw,s,mode){
  var td=new Date(),y=td.getFullYear(),m0=td.getMonth(),d0=td.getDate(),T=todayUtc(),m,i;
  function inferYear(mm){ // mm 0-based; mode 'future' => ke depan, selain itu => yang terbaru yang sudah lewat
    if(mode==='future'){return mm>=m0?y:y+1}
    return mm<=m0?y:y-1;
  }
  if((m=String(raw).match(/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2,4})\b/))){
    var yy=+m[3];if(yy<100)yy+=2000;var ms=Date.UTC(yy,+m[2]-1,+m[1]);
    return{from:ms,to:ms+864e5,kind:'day',label:fdate(ms)};
  }
  var t=s.split(' ');
  for(i=0;i<t.length;i++){ // "5 januari 2027"
    if(/^\d{1,2}$/.test(t[i])&&MON[t[i+1]]){
      var mm=MON[t[i+1]]-1,yr=/^20\d{2}$/.test(t[i+2]||'')?+t[i+2]:inferYear(mm),ms2=Date.UTC(yr,mm,+t[i]);
      return{from:ms2,to:ms2+864e5,kind:'day',label:fdate(ms2)};
    }
  }
  if(has(s,['hari ini','sekarang ini']))return{from:T,to:T+864e5,kind:'day',label:'hari ini'};
  if(has(s,['besok']))return{from:T+864e5,to:T+2*864e5,kind:'day',label:'besok'};
  if(has(s,['lusa']))return{from:T+2*864e5,to:T+3*864e5,kind:'day',label:'lusa'};
  if(has(s,['minggu ini','pekan ini'])||has(s,['minggu depan','pekan depan'])||has(s,['minggu lalu','pekan lalu'])){
    var dow=(new Date(T).getUTCDay()+6)%7,off=has(s,['minggu depan','pekan depan'])?7:has(s,['minggu lalu','pekan lalu'])?-7:0,st=T-dow*864e5+off*864e5;
    return{from:st,to:st+7*864e5,kind:'week',label:off>0?'minggu depan':off<0?'minggu lalu':'minggu ini'};
  }
  for(i=0;i<t.length;i++){
    if(MON[t[i]]&&!/^\d+$/.test(t[i])){
      var mo=MON[t[i]]-1,yr2=/^20\d{2}$/.test(t[i+1]||'')?+t[i+1]:inferYear(mo);
      return monthRange(yr2,mo);
    }
  }
  if(has(s,['bulan ini']))return monthRange(y,m0);
  if(has(s,['bulan lalu','bulan kemarin','bulan sebelumnya','bulan yang lalu'])){var pm=new Date(y,m0-1,1);return monthRange(pm.getFullYear(),pm.getMonth())}
  if(has(s,['bulan depan','bulan berikutnya'])){var nm=new Date(y,m0+1,1);return monthRange(nm.getFullYear(),nm.getMonth())}
  m=s.match(/\btahun (20\d{2})\b/)||s.match(/\b(20\d{2})\b/);
  if(m)return{from:Date.UTC(+m[1],0,1),to:Date.UTC(+m[1]+1,0,1),kind:'year',label:'tahun '+m[1]};
  if(has(s,['tahun ini']))return{from:Date.UTC(y,0,1),to:Date.UTC(y+1,0,1),kind:'year',label:'tahun '+y};
  if(has(s,['tahun depan']))return{from:Date.UTC(y+1,0,1),to:Date.UTC(y+2,0,1),kind:'year',label:'tahun '+(y+1)};
  return null;
}

/* ================= Hasil jawaban ================= */
function R(text,o){o=o||{};o.text=text;return o}
function unitPass(c){return function(r){return catOk(r,c.cat)&&(!c.dept||c.dept.names.indexOf(r.d)>=0)}}
function filterNote(c){
  var a=[];if(c.cat)a.push(catLabel(c.cat));if(c.dept)a.push('departemen '+c.dept.names.join(' / '));if(c.when)a.push(c.when.label);
  return a.length?' ('+a.join(', ')+')':'';
}
function noWo(){return R('Data WO aktual belum termuat, jadi bagian ini belum bisa dijawab. Coba lagi beberapa detik lagi, atau buka menu Impor WO untuk memastikan datanya sudah ada.',{wait:true})}
function sisaText(ms){var d=Math.round((ms-todayUtc())/864e5);return d<0?'terlambat '+(-d)+' hari':d===0?'hari ini':d+' hari lagi'}
function pmHM(x){var r=x.r;if(x.targetHM)return x.targetHM;var p=x.p||0,k=x.k||0;return r.t==='T'?p*100:r.t==='W'?(r.hm0||0)+(p+1)*(r.h||250):(k+1)*(r.h||200)}
function pmType(x){if(x.j)return x.j;var j=G('jenis');return x.r.t==='B'?100:(j?j(x.p,x.r):0)}
function rowMs(x){return Date.UTC(x.rv.getUTCFullYear(),x.rv.getUTCMonth(),x.rv.getUTCDate())}

/* ---- tindakan buka halaman ---- */
function can(v){return !!document.querySelector('#mainNavigation [data-view-target="'+v+'"]')}
function openView(v){
  if(!can(v)){return false}
  var sh=$('appShell');if(sh)sh.classList.remove('m-gapmode');
  if(typeof setActiveView==='function')setActiveView(v);else{var b=document.querySelector('#mainNavigation [data-view-target="'+v+'"]');if(b)b.click()}
  window.scrollTo(0,0);return true;
}
function fire(el,ev){if(el)el.dispatchEvent(new Event(ev,{bubbles:true}))}
function setVal(id,v,ev){var e=$(id);if(!e)return;e.value=v;fire(e,ev||'change')}
var ACT={
  gap:function(o){
    if(!openView('dashboard'))return false;
    if(window.innerWidth<=700&&$('appShell'))$('appShell').classList.add('m-gapmode');
    var tab=document.querySelector('[data-pmgap-tab="gap"]');if(tab)tab.click();
    if($('pmGapKind'))$('pmGapKind').value=o.cat&&o.cat!=='F'?o.cat:'ALL';
    if($('pmGapFrom'))$('pmGapFrom').value=o.from||'';
    if($('pmGapTo'))$('pmGapTo').value=o.to||'';
    setVal('pmGapFilter',o.filter||'act');
    setTimeout(function(){var p=$('pmGapPanel');if(p&&p.scrollIntoView)p.scrollIntoView({behavior:'smooth',block:'start'})},250);return true;
  },
  dash:function(){return openView('dashboard')},
  sched:function(o){
    if(!openView('schedule'))return false;
    var rs=G('resetSearchFilters');if(typeof rs==='function')rs();
    if(o.cat&&o.cat!=='F'&&$('categoryFilter'))setVal('categoryFilter',o.cat);
    if(o.code){var q=$('q');if(q){q.value=o.code;fire(q,'input')}}
    if(o.day){var d=new Date(o.day),p=function(n){return String(n).padStart(2,'0')},s=p(d.getUTCDate())+'/'+p(d.getUTCMonth()+1)+'/'+d.getUTCFullYear(),sd=$('serviceDate');if(sd){sd.value=s;fire(sd,'change')}}
    return true;
  },
  rate:function(o){
    if(!openView('rateAnalysis'))return false;
    setTimeout(function(){
      if(o.month&&$('rateMonth'))setVal('rateMonth',o.month);
      if($('rateCategoryFilter'))setVal('rateCategoryFilter',o.cat&&o.cat!=='F'?o.cat:'');
      if($('rateUnitFilter')){$('rateUnitFilter').value=o.code||'';fire($('rateUnitFilter'),'input');fire($('rateUnitFilter'),'change')}
    },80);return true;
  },
  wo:function(o){
    if(!openView('woAnalysis'))return false;
    setTimeout(function(){var e=$('woUnitFilter');if(e){e.value=o.code||'';fire(e,'input');fire(e,'change')}},100);return true;
  },
  view:function(o){return openView(o.v)}
};

/* ================= Penjawab ================= */
var H={};

H.help=function(){return R('Saya bisa menjawab pertanyaan seputar data master: jumlah unit, jadwal PM, selisih PM vs WO aktual, laju kerja, WO/perbaikan, dan breakdown. Tulis seperti biasa, boleh bahasa santai. Contoh di bawah bisa diketuk.',{chips:true})};

H.units_count=function(c){
  var d=dataUnits(),k={D:0,B:0,T:0,W:0};d.forEach(function(r){k[catOf(r)]++});
  if(c.cat){var n=d.filter(function(r){return catOk(r,c.cat)}).length;return R('Ada '+fnum(n)+' unit '+catLabel(c.cat)+(c.cat==='F'?' (diesel '+k.D+', baterai '+k.B+')':'')+' dari total '+fnum(d.length)+' unit.',{action:{label:'Buka Master Data',fn:function(){return ACT.view({v:'units'})}}})}
  return R('Total ada '+fnum(d.length)+' unit: '+k.D+' forklift diesel, '+k.B+' forklift baterai, '+k.T+' traktor, dan '+k.W+' wheel loader.',{action:{label:'Buka Master Data',fn:function(){return ACT.view({v:'units'})}}});
};

H.services_total=function(c){
  var up=upcoming(),k={D:0,B:0,T:0,W:0},us={};
  up.forEach(function(x){k[catOf(x.r)]++;us[x.r.c]=1});
  return R('Jadwal PM Desember 2026 – Desember 2027 totalnya '+fnum(up.length)+' servis untuk '+fnum(Object.keys(us).length)+' unit: forklift diesel '+fnum(k.D)+', baterai '+fnum(k.B)+', traktor '+fnum(k.T)+', wheel loader '+fnum(k.W)+'.',{action:{label:'Buka Dashboard',fn:function(){return ACT.dash()}}});
};

H.attention=function(c){
  var now=Date.now(),up=upcoming().filter(function(x){return x.priority!=='normal'&&unitPass(c)(x.r)}),us={},cr=0,hi=0;
  up.forEach(function(x){us[x.r.c]=1;if(x.priority==='critical')cr++;else hi++});
  if(!up.length)return R('Tidak ada jadwal PM yang perlu perhatian saat ini'+filterNote(c)+'.');
  var items=up.map(function(x){return{t:x.r.c,s:'PM '+pmType(x)+' HM · '+kindName(x.r),r:sisaText(rowMs(x)),bad:x.priority==='critical'}});
  return R('Ada '+fnum(up.length)+' jadwal PM yang perlu perhatian pada '+fnum(Object.keys(us).length)+' unit: '+fnum(cr)+' sudah lewat jadwal dan '+fnum(hi)+' jatuh tempo dalam 7 hari'+filterNote(c)+'.',{items:items,action:{label:'Buka Dashboard',fn:function(){return ACT.dash()}}});
};

H.sched_unit=function(c){
  var u=c.code,T=todayUtc(),rows=upcoming().filter(function(x){return x.r.c===u.c}).sort(function(a,b){return a.rv-b.rv});
  if(!rows.length)return R('Belum ada jadwal PM untuk unit '+u.c+' pada Desember 2026 – Desember 2027.');
  if(c.when){rows=rows.filter(function(x){var ms=rowMs(x);return ms>=c.when.from&&ms<c.when.to});
    if(!rows.length)return R('Unit '+u.c+' tidak punya jadwal PM pada '+c.when.label+'.',{action:{label:'Buka jadwal '+u.c,fn:function(){return ACT.sched({code:u.c})}}})}
  var next=rows.filter(function(x){return rowMs(x)>=T}),first=(next.length?next:rows)[0];
  var items=rows.map(function(x){return{t:fdate(rowMs(x)),s:'PM '+pmType(x)+' HM · target '+fnum(pmHM(x))+' HM',r:sisaText(rowMs(x)),bad:rowMs(x)<T}});
  var txt=(next.length?'Jadwal PM terdekat '+u.c+' ('+kindName(u)+'): ':'Jadwal PM '+u.c+' ('+kindName(u)+'): ')+fdate(rowMs(first))+', PM '+pmType(first)+' HM ('+sisaText(rowMs(first))+'). Total '+fnum(rows.length)+' jadwal'+(c.when?' pada '+c.when.label:' sampai Desember 2027')+'.';
  return R(txt,{items:items,action:{label:'Buka jadwal '+u.c,fn:function(){return ACT.sched({code:u.c})}}});
};

H.sched_range=function(c){
  var pass=unitPass(c),w=c.when,rows=upcoming().filter(function(x){var ms=rowMs(x);return pass(x.r)&&(!w||(ms>=w.from&&ms<w.to))&&(!c.pm||pmType(x)===c.pm)});
  var us={};rows.forEach(function(x){us[x.r.c]=1});
  var lab=(c.pm?'PM '+c.pm+' HM ':'')+filterNote(c);
  if(!rows.length)return R('Tidak ada jadwal PM '+(c.pm?c.pm+' HM ':'')+'pada rentang itu'+filterNote(c)+'.');
  var items=rows.map(function(x){return{t:x.r.c,s:fdate(rowMs(x))+' · '+kindName(x.r),r:'PM '+pmType(x)+' HM',bad:rowMs(x)<todayUtc()}});
  var txt=c.count?'Ada '+fnum(rows.length)+' jadwal '+(c.pm?'PM '+c.pm+' HM ':'PM ')+'pada '+fnum(Object.keys(us).length)+' unit'+filterNote(c)+'.'
    :fnum(rows.length)+' jadwal PM'+(c.pm?' ('+c.pm+' HM)':'')+' pada '+fnum(Object.keys(us).length)+' unit'+filterNote(c)+'.';
  var day=w&&w.kind==='day'?w.from:0;
  return R(txt,{items:items,action:{label:'Buka Jadwal PM',fn:function(){return ACT.sched({cat:c.cat,day:day})}}});
};

H.sched_next=function(c){
  var pass=unitPass(c),T=todayUtc(),rows=upcoming().filter(function(x){return pass(x.r)&&rowMs(x)>=T});
  if(!rows.length)return R('Tidak ada jadwal PM mendatang'+filterNote(c)+'.');
  var items=rows.slice(0,100).map(function(x){return{t:x.r.c,s:fdate(rowMs(x))+' · '+kindName(x.r),r:'PM '+pmType(x)+' HM'}});
  var f=rows[0];
  return R('PM terdekat'+filterNote(c)+': '+f.r.c+' pada '+fdate(rowMs(f))+' (PM '+pmType(f)+' HM, '+sisaText(rowMs(f))+').',{items:items,action:{label:'Buka Jadwal PM',fn:function(){return ACT.sched({cat:c.cat})}}});
};

H.unit_info=function(c){
  var r=c.code;
  return R(r.c+' adalah '+kindName(r)+(r.d?' di '+r.d:'')+'. Interval PM '+fnum(r.h||0)+' HM (perkiraan sekitar '+fnum(r.i||0)+' hari sekali).',{action:{label:'Buka jadwal '+r.c,fn:function(){return ACT.sched({code:r.c})}}});
};

H.units_dept=function(c){
  var d=c.dept,rows=dataUnits().filter(function(r){return d.names.indexOf(r.d)>=0&&catOk(r,c.cat)});
  if(!rows.length)return R('Tidak ada unit di departemen '+d.names.join(' / ')+filterNote({cat:c.cat})+'.');
  rows.sort(function(a,b){return String(a.c).localeCompare(String(b.c),undefined,{numeric:true})});
  return R('Ada '+fnum(rows.length)+' unit di '+d.names.join(' / ')+(c.cat?' ('+catLabel(c.cat)+')':'')+'.',{items:rows.map(function(r){return{t:r.c,s:kindName(r),r:'PM '+fnum(r.h||0)+' HM'}}),action:{label:'Buka Master Data',fn:function(){return ACT.view({v:'units'})}}});
};

/* ---- Selisih PM vs WO ---- */
function gapData(){
  if(!woReady()){var e=window.mbkEnsureWoCloudSync;if(e)try{e()}catch(x){}return null}
  var svc=G('pmServices')();if(!svc||!svc.total)return{empty:true};
  return{svc:svc,gap:G('pmGapCompute')(upcoming(),svc)};
}
function gapRight(r){
  if(r.status==='missing')return'lewat '+r.days+' hari, belum ada WO';
  if(r.status==='late')return'+'+r.delta+' hari dari jadwal';
  if(r.status==='early')return Math.abs(r.delta)+' hari lebih awal';
  if(r.status==='soon')return r.days>=0?'hari ini':'dalam '+(-r.days)+' hari';
  if(r.status==='open')return'WO dibuka '+fdate(r.svc.ms)+', belum selesai';
  if(r.status==='pending')return'menunggu data WO';
  return'sesuai jadwal';
}
var GST={missing:'Belum ada WO servis',late:'Terlambat',open:'Sedang dikerjakan',pending:'Menunggu data WO',soon:'Mendekati jadwal',early:'Lebih awal',ok:'Sesuai jadwal'};
function rangeNote(g){return 'Berdasarkan data WO aktual '+fdate(g.svc.minMs)+' – '+fdate(g.svc.maxMs)+'.'}
H.gap_status=function(c){
  var g=gapData();if(!g)return noWo();if(g.empty)return R('Belum ada data WO aktual yang diimpor, jadi jadwal PM belum bisa dicocokkan.');
  var sts=c.statuses,pass=unitPass(c),w=c.when,rows=g.gap.rows.filter(function(r){return sts.indexOf(r.status)>=0&&pass(r.unit)&&(!w||(r.rv>=w.from&&r.rv<w.to))});
  var lab=sts.map(function(s){return GST[s]}).join(' / ');
  var us={},order=[],cnt={};rows.forEach(function(r){var k=r.unit.c;if(!us[k]){us[k]=r;order.push(k);cnt[k]=0}cnt[k]++;cnt[r.status]=(cnt[r.status]||0)+1});
  var f=sts.length===1?sts[0]:'act';
  var act={label:'Buka Selisih PM',fn:function(){return ACT.gap({filter:f==='act'&&sts.every(function(s){return['missing','late','open','pending','soon'].indexOf(s)>=0})?'act':f,cat:c.cat,from:w?new Date(w.from).toISOString().slice(0,10):'',to:w?new Date(w.to-864e5).toISOString().slice(0,10):''})}};
  if(!rows.length)return R('Tidak ada unit yang berstatus "'+lab+'"'+filterNote(c)+'. '+rangeNote(g),{action:act});
  var items=order.map(function(k){var r=us[k];return{t:k,s:kindName(r.unit)+' · jadwal '+fdate(r.rv)+(cnt[k]>1?' (+'+(cnt[k]-1)+' jadwal lain)':''),r:gapRight(r),bad:r.status==='missing'||r.status==='late'}});
  var breakdown='';if(sts.length>1){var parts=[];sts.forEach(function(s){var n=rows.filter(function(r){return r.status===s}).length;if(n)parts.push(fnum(n)+' '+GST[s].toLowerCase())});breakdown=' ('+parts.join(', ')+')'}
  var txt=c.count&&!c.who?'Ada '+fnum(order.length)+' unit ('+fnum(rows.length)+' jadwal) berstatus "'+lab+'"'+filterNote(c)+breakdown+'.'
    :fnum(order.length)+' unit berstatus "'+lab+'"'+filterNote(c)+breakdown+'. Paling mendesak: '+order[0]+'.';
  return R(txt+' '+rangeNote(g),{items:items,action:act});
};
H.gap_freq=function(c){
  var g=gapData();if(!g)return noWo();if(g.empty)return R('Belum ada data WO aktual yang diimpor, jadi jadwal PM belum bisa dicocokkan.');
  var pass=unitPass(c),agg={};
  g.gap.rows.forEach(function(r){if((r.status==='late'||r.status==='missing')&&pass(r.unit)){var a=agg[r.unit.c]||(agg[r.unit.c]={u:r.unit,late:0,miss:0,max:0});if(r.status==='late'){a.late++;a.max=Math.max(a.max,r.delta)}else{a.miss++;a.max=Math.max(a.max,r.days)}}});
  var list=Object.keys(agg).map(function(k){return agg[k]}).sort(function(a,b){return (b.late+b.miss)-(a.late+a.miss)||b.max-a.max});
  if(!list.length)return R('Belum ada unit yang tercatat terlambat servis'+filterNote(c)+'. '+rangeNote(g));
  var items=list.map(function(a){return{t:a.u.c,s:kindName(a.u)+' · '+(a.late?a.late+'x terlambat':'')+(a.late&&a.miss?', ':'')+(a.miss?a.miss+'x belum ada WO':''),r:(a.late+a.miss)+' kali',bad:true}});
  var top=list[0];
  return R('Unit yang paling sering terlambat servis: '+top.u.c+' ('+(top.late+top.miss)+' kali)'+(list[1]?', lalu '+list[1].u.c+' ('+(list[1].late+list[1].miss)+' kali)':'')+(list[2]?' dan '+list[2].u.c+' ('+(list[2].late+list[2].miss)+' kali)':'')+filterNote(c)+'. '+rangeNote(g),{items:items,action:{label:'Buka Selisih PM',fn:function(){return ACT.gap({filter:'act',cat:c.cat})}}});
};

/* ---- WO / perbaikan ---- */
function woByUnit(){
  var f=G('rateUnitForRecord'),map={};
  woRecords().forEach(function(r){var u=f(r);if(!u)return;(map[u.c]||(map[u.c]={u:u,all:[],rep:[]})).all.push(r)});
  var isRep=G('rateWoIsRepair');
  Object.keys(map).forEach(function(k){map[k].rep=map[k].all.filter(function(r){try{return isRep(r)}catch(e){return false}})});
  return map;
}
function woDate(r){var f=G('reportImportedWoDate');try{return f(r)||''}catch(e){return''}}
function woText(r){var f=G('rateWoWorkText'),t='';try{t=f?f(r):''}catch(e){}t=String(t||r.fields&&r.fields.description||'').replace(/\s+/g,' ').trim();return t.length>140?t.slice(0,140)+'…':t}
function woRange(){var ds=woRecords().map(woDate).filter(Boolean).sort();return ds.length?fdate(Date.parse(ds[0]+'T00:00:00Z'))+' – '+fdate(Date.parse(ds[ds.length-1]+'T00:00:00Z')):''}
function repWin(c){ // jendela waktu: periode eksplisit > "semua" > 30 hari terakhir data WO (sama dgn Top 5 Dashboard)
  var wf=G('woFinishMs');if(!wf)return null;
  var raw=String(c.raw||'');
  if(c.when&&c.when.from!=null)return{from:c.when.from,to:c.when.to,label:c.when.label,ms:wf};
  if(/semua|seluruh|keseluruhan|sepanjang|total|selama ini/i.test(raw))return{all:true,label:'seluruh data WO',ms:wf};
  var isRep=G('rateWoIsRepair'),end=0,lim=Date.now()+864e5;
  woRecords().forEach(function(r){try{if(!isRep(r))return}catch(e){return}var m=wf(r);if(m&&m<=lim&&m>end)end=m});
  if(!end)return{all:true,label:'seluruh data WO',ms:wf};
  return{from:end-30*864e5,to:end+1,label:'30 hari terakhir ('+fdate(end-30*864e5)+' – '+fdate(end)+')',ms:wf,def:true};
}
function inWin(w,r){if(!w||w.all)return true;var m=w.ms(r);return m&&m>=w.from&&m<w.to}
H.repair_freq=function(c){
  if(!woReady()){var e=window.mbkEnsureWoCloudSync;if(e)try{e()}catch(x){}return noWo()}
  var pass=unitPass(c),m=woByUnit(),w=repWin(c);
  var list=Object.keys(m).map(function(k){var a=m[k];return{u:a.u,all:a.all,rep:a.rep.filter(function(r){return inWin(w,r)})}}).filter(function(a){return a.rep.length&&pass(a.u)}).sort(function(a,b){return b.rep.length-a.rep.length||b.all.length-a.all.length});
  var wl=w?w.label:'seluruh data WO',fn=filterNote({cat:c.cat,dept:c.dept});
  if(!list.length)return R('Belum ada WO perbaikan yang tercatat'+fn+' pada '+wl+'.');
  var items=list.map(function(a){return{t:a.u.c,s:kindName(a.u)+' · '+a.all.length+' WO tersimpan',r:a.rep.length+' WO perbaikan',bad:true}});
  var t=list[0];
  return R('Unit dengan WO perbaikan terbanyak'+fn+': '+t.u.c+' ('+t.rep.length+' WO perbaikan)'+(list[1]?', lalu '+list[1].u.c+' ('+list[1].rep.length+')':'')+(list[2]?' dan '+list[2].u.c+' ('+list[2].rep.length+')':'')+'. Periode: '+wl+'.'+(w&&w.def?' (Sama dengan Top 5 di Dashboard. Tambahkan kata "semua" atau sebut bulan untuk periode lain.)':''),{items:items,action:{label:'Buka Analisa WO',fn:function(){return ACT.wo({code:list[0].u.c})}}});
};
H.svc_last=function(c){
  var g=gapData();if(!g)return noWo();if(g.empty)return R('Belum ada data WO aktual yang diimpor, jadi riwayat servis belum bisa dicari.');
  var code=c.code.c,list=(g.svc.byUnit.get(code)||[]).slice().sort(function(a,b){return b.ms-a.ms});
  var nxt=upcoming().filter(function(x){return x.r.c===code}).map(rowMs).filter(function(m){return m>=todayUtc()}).sort(function(a,b){return a-b})[0];
  var nt=nxt?' Jadwal PM berikutnya: '+fdate(nxt)+' ('+sisaText(nxt)+').':'';
  var rng=' Berdasarkan WO aktual '+woRange()+'.';
  if(!list.length){
    var wl=H.wo_last(c);
    if(wl&&wl.items&&wl.items.length)return R('Belum ada WO yang terdeteksi sebagai servis untuk unit '+code+'.'+rng+nt+' Servis dikenali dari kata servis/PM, ganti oli, atau pekerjaan rutin di WO. Sebagai gantinya, ini WO terbaru unit '+code+' (cek apakah ada yang sebenarnya servis): '+wl.text.replace(/^WO terakhir [^:]+: /,''),{items:wl.items,action:wl.action});
    return R('Belum ada WO tersimpan untuk unit '+code+' pada data WO aktual.'+rng+nt,{action:{label:'Buka Analisa WO '+code,fn:function(){return ACT.wo({code:code})}}});
  }
  var f=list[0],d=Math.round((todayUtc()-f.ms)/864e5);
  var ago=d<=0?'hari ini':d+' hari yang lalu';
  var items=list.slice(0,10).map(function(x){return{t:x.woId||'-',s:(x.conf==='kuat'?'Keyakinan kuat':'Keyakinan mungkin')+(x.withRepair?' · bersama perbaikan':'')+' · '+x.why.join(' · '),r:fdate(x.ms)}});
  return R('Servis terakhir '+code+': '+fdate(f.ms)+' ('+ago+', WO '+(f.woId||'-')+', '+(f.conf==='kuat'?'keyakinan kuat':'keyakinan mungkin')+'). Total '+list.length+' servis terdeteksi.'+nt+rng,{items:items,action:{label:'Buka Analisa WO '+code,fn:function(){return ACT.wo({code:code})}}});
};
H.wo_detail=function(c){
  if(!woReady()){var e=window.mbkEnsureWoCloudSync;if(e)try{e()}catch(x){}return noWo()}
  var num=String(parseInt(c.woNum,10)),rec=null;
  woRecords().forEach(function(r){if(rec)return;var d=String(r.woId||'').replace(/\D/g,'');if(d&&String(parseInt(d,10))===num)rec=r});
  if(!rec)return R('WO dengan nomor '+c.woNum+' tidak ditemukan di data WO aktual yang tersimpan. Kemungkinan WO itu belum diimpor, atau nomornya berbeda. '+rangeNoteAll());
  var f=rec.fields||{},fin=String(f.actualorderfinish||'').trim(),G_=function(n){return G(n)};
  var unit=null;try{unit=G('rateUnitForRecord')(rec)}catch(e){}
  var hm=null;try{hm=G('parseRateHm')(rec)}catch(e){}
  var isRep=false;try{isRep=!!G('rateWoIsRepair')(rec)}catch(e){}
  var det=null;try{det=unit?G('pmDetectService')(rec,unit):null}catch(e){}
  var items=[],add=function(t,v){v=String(v==null?'':v).replace(/\s+/g,' ').trim();if(v)items.push({t:t,s:v})};
  add('Unit',(rec.equipmentCode||'-')+(unit?' → '+unit.c+' · '+kindName(unit)+(unit.d?' · '+unit.d:''):' (tidak cocok dengan unit di master)'));
  add('Kategori WO',f.wocategory);
  add('Dikerjakan oleh',f.assignedto);
  add('Dibuat',f.ordercreate);add('Disetujui',f.orderapproved);
  add('Mulai aktual',f.actualorderstart);add('Selesai aktual',fin||'belum ada (WO belum selesai)');
  add('Durasi aktual',f.actualordertime);
  add('HM terbaca',hm==null?'tidak terbaca di deskripsi':fnum(hm,hm%1?1:0));
  add('Deskripsi',f.description);add('Diagnosa',f.diagnosa);
  (rec.tasks||[]).forEach(function(t,i){add('Task '+(i+1),(t.taskDesc||t.taskCode||'')+((t.taskStart||t.taskFinish)?' ('+(t.taskStart||'—')+' s/d '+(t.taskFinish||'—')+')':''))});
  (rec.materials||[]).forEach(function(m,i){add('Material '+(i+1),(m.item||m.partCode||'')+(m.qty?' — qty '+m.qty:'')+(m.partCode&&m.item?' ('+m.partCode+')':''))});
  add('Dikenali sebagai',(isRep?'WO perbaikan':'WO bukan perbaikan')+(det?' · SERVIS ('+(det.conf==='kuat'?'keyakinan kuat':'keyakinan mungkin')+': '+det.why.join('; ')+')':' · bukan servis'));
  add('Sumber impor',rec.sourceFilename);
  var st=fin?'selesai '+fin:'belum selesai',lead='Rincian '+(rec.woId||('WO '+c.woNum))+': unit '+(unit?unit.c:(rec.equipmentCode||'-'))+', '+st+(hm!=null?', HM '+fnum(hm,hm%1?1:0):'')+'.';
  return R(lead,{items:items,showAll:true,action:unit?{label:'Buka Analisa WO '+unit.c,fn:function(){return ACT.wo({code:unit.c})}}:null});
};
function rangeNoteAll(){var r=woRange();return r?'Rentang data WO: '+r+'.':''}
H.repair_hist=function(c){
  if(!woReady()){var e=window.mbkEnsureWoCloudSync;if(e)try{e()}catch(x){}return noWo()}
  var a=woByUnit()[c.code.c];
  if(!a||!a.rep.length)return R('Belum ada WO perbaikan tersimpan untuk unit '+c.code.c+'.',{action:{label:'Buka Analisa WO '+c.code.c,fn:function(){return ACT.wo({code:c.code.c})}}});
  var list=a.rep.slice().sort(function(x,y){return woDate(y).localeCompare(woDate(x))}),f=list[0],d=woDate(f);
  var items=list.slice(0,15).map(function(r){var dd=woDate(r);return{t:String(r.woId||'-'),s:woText(r)||'(tanpa deskripsi)',r:dd?fdate(Date.parse(dd+'T00:00:00Z')):'-'}});
  return R('Riwayat perbaikan '+c.code.c+': '+list.length+' WO perbaikan dari '+a.all.length+' WO tersimpan. Terakhir '+(f.woId||'-')+(d?' (selesai '+fdate(Date.parse(d+'T00:00:00Z'))+')':'')+(woText(f)?' — '+woText(f):'')+'.'+(list.length>15?' Menampilkan 15 terbaru.':''),{items:items,action:{label:'Buka Analisa WO '+c.code.c,fn:function(){return ACT.wo({code:c.code.c})}}});
};
H.wo_count=function(c){
  if(!woReady())return noWo();
  var m=woByUnit(),a=m[c.code.c];
  if(!a)return R('Belum ada WO tersimpan untuk unit '+c.code.c+'.');
  var ds=a.all.map(woDate).filter(Boolean).sort();
  return R(c.code.c+' punya '+fnum(a.all.length)+' WO tersimpan, '+fnum(a.rep.length)+' di antaranya WO perbaikan'+(ds.length?' (tanggal selesai '+fdate(Date.parse(ds[0]+'T00:00:00Z'))+' – '+fdate(Date.parse(ds[ds.length-1]+'T00:00:00Z'))+')':'')+'.',{action:{label:'Buka Analisa WO '+c.code.c,fn:function(){return ACT.wo({code:c.code.c})}}});
};
H.wo_total=function(c){
  if(!woReady())return noWo();
  var recs=woRecords(),m=woByUnit();
  return R('Ada '+fnum(recs.length)+' WO tersimpan untuk '+fnum(Object.keys(m).length)+' unit (tanggal selesai '+woRange()+').',{action:{label:'Buka Analisa WO',fn:function(){return ACT.wo({code:''})}}});
};
H.wo_last=function(c){
  if(!woReady())return noWo();
  var a=woByUnit()[c.code.c];if(!a||!a.all.length)return R('Belum ada WO tersimpan untuk unit '+c.code.c+'.');
  var list=a.all.slice().sort(function(x,y){return woDate(y).localeCompare(woDate(x))}),f=list[0],d=woDate(f);
  var items=list.slice(0,10).map(function(r){var dd=woDate(r);return{t:String(r.woId||'-'),s:woText(r)||'(tanpa deskripsi)',r:dd?fdate(Date.parse(dd+'T00:00:00Z')):'-'}});
  return R('WO terakhir '+c.code.c+': '+(f.woId||'-')+(d?' (selesai '+fdate(Date.parse(d+'T00:00:00Z'))+')':'')+(woText(f)?' — '+woText(f):'')+'.',{items:items,action:{label:'Buka Analisa WO '+c.code.c,fn:function(){return ACT.wo({code:c.code.c})}}});
};

/* ---- Breakdown ---- */
function bdRows(){var b=G('breakdownRows');return Array.isArray(b)?b:[]}
H.bd_freq=function(c){
  var pass=unitPass(c),by=G('by')||{},agg={};
  bdRows().forEach(function(r){var u=by[String(r.unitCode||'').toLowerCase()];if(!u||!pass(u))return;(agg[u.c]||(agg[u.c]={u:u,n:0}))['n']++});
  var list=Object.keys(agg).map(function(k){return agg[k]}).sort(function(a,b){return b.n-a.n});
  if(!list.length){ // belum ada laporan manual: pakai WO perbaikan sebagai pendekatan
    var r=H.repair_freq(c);if(r.wait)return r;
    r.text='Belum ada laporan breakdown yang dicatat, jadi saya pakai WO perbaikan sebagai gantinya. '+r.text;return r;
  }
  var t=list[0];
  return R('Unit dengan laporan breakdown terbanyak: '+t.u.c+' ('+t.n+' laporan)'+(list[1]?', lalu '+list[1].u.c+' ('+list[1].n+')':'')+(list[2]?' dan '+list[2].u.c+' ('+list[2].n+')':'')+filterNote(c)+'.',{items:list.map(function(a){return{t:a.u.c,s:kindName(a.u),r:a.n+' laporan',bad:true}}),action:{label:'Buka Data Breakdown',fn:function(){return ACT.view({v:'breakdown'})}}});
};
H.bd_last=function(c){
  var rows=bdRows().filter(function(r){return !c.code||String(r.unitCode).toLowerCase()===c.code.c.toLowerCase()}).slice().sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''))});
  if(!rows.length&&c.code){var rh=H.repair_hist(c);if(rh.wait)return rh;rh.text='Belum ada laporan breakdown manual untuk unit '+c.code.c+', jadi saya tampilkan WO perbaikannya. '+rh.text;return rh}
  if(!rows.length)return R('Belum ada laporan breakdown yang dicatat.');
  var f=rows[0],dd=f.date?fdate(Date.parse(f.date+'T00:00:00Z')):'-';
  return R('Laporan breakdown terakhir: '+f.unitCode+' pada '+dd+(f.symptom?' — '+String(f.symptom).slice(0,140):'')+'.',{items:rows.slice(0,10).map(function(r){return{t:r.unitCode,s:String(r.symptom||'').slice(0,110),r:r.date?fdate(Date.parse(r.date+'T00:00:00Z')):'-'}}),action:{label:'Buka Data Breakdown',fn:function(){return ACT.view({v:'breakdown'})}}});
};
H.bd_count=function(c){
  var n=new Date(),w=c.when||monthRange(n.getFullYear(),n.getMonth()),by=G('by')||{},pass=unitPass(c);
  var rows=bdRows().filter(function(r){var ms=Date.parse(String(r.date||'')+'T00:00:00Z');if(!Number.isFinite(ms))return false;var u=by[String(r.unitCode||'').toLowerCase()];return ms>=w.from&&ms<w.to&&(!u||pass(u))});
  var us={};rows.forEach(function(r){us[r.unitCode]=1});
  if(!rows.length)return R('Tidak ada laporan breakdown pada '+w.label+filterNote({cat:c.cat,dept:c.dept})+'.');
  return R('Ada '+fnum(rows.length)+' laporan breakdown pada '+fnum(Object.keys(us).length)+' unit selama '+w.label+filterNote({cat:c.cat,dept:c.dept})+'.',{items:rows.map(function(r){return{t:r.unitCode,s:String(r.symptom||'').slice(0,110),r:fdate(Date.parse(r.date+'T00:00:00Z'))}}),action:{label:'Buka Data Breakdown',fn:function(){return ACT.view({v:'breakdown'})}}});
};

/* ---- Laju kerja & HM ---- */
function rateRows(key){var f=G('collectMonthlyRateRows');return f?f(key):[]}
function rateRow(key,code){return rateRows(key).filter(function(x){return x.unitCode===code})[0]}
function stateLabel(key){var f=G('ratePeriodState');return f?f(key).label:''}
function relMonth(k,delta){var p=k.split('-'),d=new Date(+p[0],+p[1]-1+delta,1);return ymKey(d.getFullYear(),d.getMonth())}
function curKey(){var n=new Date();return ymKey(n.getFullYear(),n.getMonth())}
function rfmt(v){return v==null?'-':fnum(v,2)}
H.hm_unit=function(c){
  if(!woReady())return noWo();
  var k=curKey();
  for(var i=0;i<12;i++){var key=relMonth(k,-i),r=rateRow(key,c.code.c);
    if(r&&r.lastHM!=null)return R('HM terakhir yang tercatat untuk '+c.code.c+' adalah '+fnum(r.lastHM)+' HM (WO tanggal '+fdate(Date.parse(r.lastDate+'T00:00:00Z'))+'). Ini angka dari WO aktual, bukan pembacaan langsung hari ini.',{action:{label:'Buka Laju Kerja '+c.code.c,fn:function(){return ACT.rate({code:c.code.c,month:key})}}})}
  return R('Belum ada catatan HM untuk '+c.code.c+' pada 12 bulan terakhir di data WO.');
};
H.rate_unit=function(c){
  if(!woReady())return noWo();
  var cands=c.when&&c.when.kind==='month'?[ymKey(c.when.y,c.when.m0)]:[curKey(),relMonth(curKey(),-1)],pick=null,row=null;
  for(var i=0;i<cands.length;i++){var r=rateRow(cands[i],c.code.c);if(r&&r.rate!=null){pick=cands[i];row=r;break}}
  if(!row){pick=cands[0];row=rateRow(pick,c.code.c)}
  if(!row)return R('Unit '+c.code.c+' tidak ditemukan pada data laju kerja.');
  var act={label:'Buka Laju Kerja '+c.code.c,fn:function(){return ACT.rate({code:c.code.c,month:pick})}};
  if(row.rate==null)return R('Laju kerja '+c.code.c+' '+monthLabel(pick)+' belum bisa dihitung: '+row.status.toLowerCase()+'.',{action:act});
  var eff=row.availabilityRate!=null&&Math.abs(row.availabilityRate-row.rate)>0.005?' (efektif tanpa downtime perbaikan '+rfmt(row.availabilityRate)+' HM/hari)':'';
  return R('Laju kerja '+c.code.c+' '+monthLabel(pick)+' ('+stateLabel(pick)+'): '+rfmt(row.rate)+' HM/hari'+eff+', dari '+fnum(row.firstHM)+' ke '+fnum(row.lastHM)+' HM selama '+fnum(row.days)+' hari ('+row.readingCount+' pembacaan).',{action:act});
};
H.rate_change=function(c){
  if(!woReady())return noWo();
  var B=null,A=null,rb=null,ra=null;
  if(c.when&&c.when.kind==='month'){B=ymKey(c.when.y,c.when.m0);A=relMonth(B,-1);rb=rateRow(B,c.code.c);ra=rateRow(A,c.code.c)}
  else{var k=curKey(),found=false;for(var i=0;i<4;i++){B=relMonth(k,-i);rb=rateRow(B,c.code.c);if(rb&&rb.rate!=null){found=true;break}}
    if(!found)return R('Laju kerja '+c.code.c+' belum bisa dihitung pada beberapa bulan terakhir (belum ada pembaruan HM atau baru satu pembacaan), jadi perubahannya belum bisa dibandingkan.',{action:{label:'Buka Laju Kerja '+c.code.c,fn:function(){return ACT.rate({code:c.code.c})}}});
    A=relMonth(B,-1);ra=rateRow(A,c.code.c)}
  var act={label:'Buka Laju Kerja '+c.code.c,fn:function(){return ACT.rate({code:c.code.c,month:B})}};
  if(!rb||rb.rate==null)return R('Laju kerja '+c.code.c+' belum bisa dihitung untuk '+monthLabel(B)+', jadi perubahannya belum bisa dibandingkan.',{action:act});
  if(!ra||ra.rate==null)return R('Laju kerja '+c.code.c+' '+monthLabel(B)+' adalah '+rfmt(rb.rate)+' HM/hari, tetapi '+monthLabel(A)+' belum punya data yang cukup untuk dibandingkan.',{action:act});
  var d=rb.rate-ra.rate,pct=ra.rate?d/ra.rate*100:0;
  return R('Laju kerja '+c.code.c+' '+(d>0.005?'naik':d<-0.005?'turun':'relatif tetap')+' dari '+rfmt(ra.rate)+' HM/hari ('+monthLabel(A)+') menjadi '+rfmt(rb.rate)+' HM/hari ('+monthLabel(B)+')'+(Math.abs(d)>0.005?': '+(d>0?'+':'−')+rfmt(Math.abs(d))+' HM/hari ('+(d>0?'+':'−')+fnum(Math.abs(pct),1)+'%)':'')+'.'+(stateLabel(B)==='Sementara'?' Catatan: '+monthLabel(B)+' masih berjalan.':''),{action:act});
};
H.rate_top=function(c){
  if(!woReady())return noWo();
  var key=c.when&&c.when.kind==='month'?ymKey(c.when.y,c.when.m0):curKey(),pass=unitPass(c),rows=rateRows(key).filter(function(x){return x.rate!=null&&pass({t:x.category,d:x.unitName})});
  var fellBack=false;
  if(!rows.length&&(!(c.when&&c.when.kind==='month')||key===curKey())){key=relMonth(key,-1);fellBack=true;rows=rateRows(key).filter(function(x){return x.rate!=null&&pass({t:x.category,d:x.unitName})})}
  if(!rows.length)return R('Belum ada unit dengan laju kerja yang bisa dihitung pada '+monthLabel(key)+filterNote({cat:c.cat})+'.');
  rows=rows.slice().sort(function(a,b){return c.low?a.rate-b.rate:b.rate-a.rate});
  var items=rows.map(function(x){return{t:x.unitCode,s:CATN[catOf({t:x.category})]+' · '+fnum(x.days)+' hari, '+x.readingCount+' pembacaan',r:rfmt(x.rate)+' HM/hari'}});
  return R((fellBack?'Bulan ini belum ada unit dengan laju kerja yang bisa dihitung, jadi saya tampilkan bulan terakhir. ':'')+'Laju kerja '+(c.low?'terendah':'tertinggi')+' '+monthLabel(key)+' ('+stateLabel(key)+')'+filterNote({cat:c.cat})+': '+rows[0].unitCode+' ('+rfmt(rows[0].rate)+' HM/hari)'+(rows[1]?', lalu '+rows[1].unitCode+' ('+rfmt(rows[1].rate)+')':'')+(rows[2]?' dan '+rows[2].unitCode+' ('+rfmt(rows[2].rate)+')':'')+'.',{items:items,action:{label:'Buka Analisa Laju Kerja',fn:function(){return ACT.rate({month:key,cat:c.cat})}}});
};
H.rate_unc=function(c){
  if(!woReady())return noWo();
  var key=c.when&&c.when.kind==='month'?ymKey(c.when.y,c.when.m0):curKey(),pass=unitPass(c),all=rateRows(key).filter(function(x){return pass({t:x.category,d:x.unitName})}),rows=all.filter(function(x){return x.rate==null});
  if(!rows.length)return R('Semua unit sudah bisa dihitung laju kerjanya pada '+monthLabel(key)+filterNote({cat:c.cat})+'.');
  return R(fnum(rows.length)+' dari '+fnum(all.length)+' unit belum bisa dihitung laju kerjanya pada '+monthLabel(key)+' ('+stateLabel(key)+')'+filterNote({cat:c.cat})+'. Penyebab umum: belum ada pembaruan HM, atau baru satu pembacaan HM.',{items:rows.map(function(x){return{t:x.unitCode,s:CATN[catOf({t:x.category})],r:x.status}}),action:{label:'Buka Analisa Laju Kerja',fn:function(){return ACT.rate({month:key,cat:c.cat})}}});
};

/* ================= Router pertanyaan ================= */
function ctxOf(raw){
  var s=norm(raw),c={raw:raw,s:s,code:findCode(raw),cat:catIn(s),pm:pmIn(s),dept:null,when:null,woNum:null};
  var wm=String(raw).match(/\bWO[\s\-_.:#]*0*(\d{3,9})\b/i)||String(raw).match(/^\s*0*(\d{5,9})\s*[?.!]*\s*$/);
  if(wm){c.woNum=wm[1];c.code=null}
  c.dept=findDept(s);
  return c;
}
function route(c){
  var s=c.s,Hs=function(k){return has(s,W[k])},code=c.code;
  if(c.woNum)return'wo_detail';
  if(!s||Hs('HELP'))return'help';
  var jadwal=Hs('JADWAL'),count=Hs('COUNT');
  var future=jadwal||Hs('NEXT');
  c.when=parseWhen(c.raw,s,future&&!Hs('TELAT')&&!Hs('RUSAK')&&!Hs('LAJU')?'future':'past');
  if(c.when&&c.when.kind==='year'&&/\bsetahun\b/.test(s))c.when=null;
  // Selisih PM / status
  var st=[];
  if(Hs('SEDANG'))st.push('open');
  if(Hs('BELUM'))st.push('missing');
  if(Hs('TELAT')){if(st.indexOf('missing')<0)st.push('missing');st.push('late')}
  if(Hs('AWAL'))st.push('early');
  if(Hs('SESUAI')&&!Hs('LAJU')&&!(has(s,['sesuai'])&&!has(s,['sesuai jadwal','tepat waktu','tepat jadwal','on time','sesuai rencana'])))st.push('ok');
  if(Hs('MENDEKATI'))st.push('soon');
  if(Hs('MENUNGGU'))st.push('pending');
  if(Hs('ATT')&&!st.length&&!code)return'attention';
  // Laju kerja & HM
  if(Hs('UNC'))return'rate_unc';
  if(Hs('LAJU')&&!Hs('RUSAK')){
    if(Hs('TOPLO')){c.low=true;return'rate_top'}
    if(Hs('TOPHI'))return'rate_top';
    if(code)return Hs('UBAH')?'rate_change':'rate_unit';
    return'rate_top';
  }
  if(code&&Hs('UBAH')&&!jadwal&&!Hs('RUSAK'))return'rate_change';
  if(Hs('TOPHI')&&!jadwal&&!Hs('RUSAK'))return'rate_top';
  if(code&&Hs('HM')&&!jadwal&&!Hs('LAJU')&&!Hs('INFO')){return'hm_unit'}
  // Status selisih
  if(st.length){
    if(Hs('SERING')&&(st.indexOf('late')>=0||st.indexOf('missing')>=0)&&!code)return'gap_freq';
    c.statuses=st;c.count=count;c.who=has(s,['unit apa','unit mana','siapa','mana saja','apa saja','yang mana','mana aja','apa aja']);
    if(code){c.statuses=st}
    return code?'gap_unit':'gap_status';
  }
  if(Hs('SERING')&&Hs('TELAT'))return'gap_freq';
  // Breakdown / perbaikan
  if(code&&Hs('JADWAL')&&(Hs('TERAKHIR')||Hs('RIWAYAT'))&&!Hs('PERBAIKI')&&!Hs('RUSAK')&&!Hs('NEXT')&&!has(s,['jadwal','berikutnya','selanjutnya','mendatang']))return'svc_last';
  if(code&&(Hs('PERBAIKI')||(Hs('RUSAK')&&Hs('RIWAYAT')&&!has(s,['breakdown','break down'])))&&(Hs('RIWAYAT')||Hs('TERAKHIR')||!Hs('SERING')))return'repair_hist';
  if(!code&&Hs('RIWAYAT')&&Hs('PERBAIKI'))return'repair_freq';
  if(!code&&Hs('RUSAK')&&(Hs('SERING')||has(s,['paling','unit apa','unit mana','mana saja','forklift apa','traktor apa','loader apa']))&&!has(s,['breakdown','break down','laporan']))return'repair_freq';
  if(Hs('PERBAIKI')&&(Hs('SERING')||has(s,['paling'])))return'repair_freq';
  if(Hs('PERBAIKI')&&!code&&!Hs('RUSAK')&&!Hs('WO'))return'repair_freq';
  if(Hs('RUSAK')){
    if(Hs('TERAKHIR'))return'bd_last';
    if(Hs('SERING')||has(s,['paling','siapa','unit apa','unit mana','mana saja']))return code?'bd_last':'bd_freq';
    if(count||c.when)return'bd_count';
    if(code)return'bd_last';
    return'bd_count';
  }
  // WO
  if(Hs('WO')){
    if(code)return Hs('TERAKHIR')?'wo_last':'wo_count';
    return'wo_total';
  }
  if(code&&Hs('TERAKHIR')&&Hs('WORK'))return'wo_last';
  if(code&&count&&has(s,['kali','pernah'])&&!jadwal)return'wo_count';
  // Info unit & departemen
  if(code&&Hs('INFO'))return'unit_info';
  if(c.dept&&!jadwal)return'units_dept';
  // Jadwal PM
  if(code&&(jadwal||Hs('NEXT')||c.when||!count))return'sched_unit';
  if(c.pm){c.count=count;return'sched_range'}
  if(jadwal||Hs('NEXT')||c.when){
    var nMon=s.split(' ').filter(function(w){return MON[w]}).length;
    if(count&&!c.cat&&(!c.when||c.when.kind==='year'||nMon>=2)&&!c.dept){return'services_total'}
    if(c.when&&c.when.kind!=='year'||(c.when&&c.when.kind==='year')){c.count=count;return'sched_range'}
    return'sched_next';
  }
  // Jumlah unit
  if(count&&has(s,['unit','forklift','traktor','tractor','loader','alat','kendaraan'])||c.cat&&count)return'units_count';
  if(c.cat&&has(s,['daftar','list','semua','data']))return'units_count';
  return'none';
}
H.gap_unit=function(c){
  var g=gapData();if(!g)return noWo();if(g.empty)return R('Belum ada data WO aktual yang diimpor, jadi jadwal PM belum bisa dicocokkan.');
  var u=c.code,rows=g.gap.rows.filter(function(r){return r.unit.c===u.c});
  if(!rows.length)return R('Belum ada jadwal '+u.c+' yang bisa dinilai terhadap data WO aktual. '+rangeNote(g));
  var items=rows.slice().sort(function(a,b){return b.rv-a.rv}).map(function(r){return{t:fdate(r.rv),s:GST[r.status]+(r.svc?' · WO '+r.svc.woId+' '+fdate(r.svc.ms):''),r:gapRight(r),bad:r.status==='missing'||r.status==='late'}});
  var cnt={};rows.forEach(function(r){cnt[r.status]=(cnt[r.status]||0)+1});
  var parts=Object.keys(GST).filter(function(k){return cnt[k]}).map(function(k){return cnt[k]+' '+GST[k].toLowerCase()});
  return R('Selisih PM '+u.c+': '+parts.join(', ')+'. '+rangeNote(g),{items:items,action:{label:'Buka Selisih PM',fn:function(){return ACT.gap({filter:'all'})}}});
};
function answer(q){
  var c=ctxOf(q),name=route(c);
  if(name==='none')return{unknown:true};
  var f=H[name];if(!f)return{unknown:true};
  try{return f(c)}catch(e){return R('Maaf, ada kendala saat menghitung jawabannya ('+(e&&e.message||e)+'). Coba pertanyaan lain atau muat ulang halaman.')}
}
window.mbkAsk=answer; // dipakai untuk pengujian

/* ================= Tampilan ================= */
var EX=['Unit mana yang terlambat servis?','Jadwal PM hari ini apa saja?','Unit mana yang perlu perhatian?','Unit apa yang paling sering diperbaiki?'];
var css=document.createElement('style');css.id='ask-css';
css.textContent=
'.ask-fab{position:fixed;right:18px;bottom:20px;z-index:1090;display:flex;align-items:center;gap:8px;height:50px;padding:0 18px 0 14px;border:0;border-radius:25px;background:#2563eb;color:#fff;font:700 14px/1 inherit;box-shadow:0 8px 24px rgba(37,99,235,.4);cursor:pointer}'+
'.ask-fab svg{width:22px;height:22px;flex:0 0 22px}'+
'#appShell[hidden]+.ask-fab{display:none}'+
'.ask-bd{position:fixed;inset:0;z-index:1205;background:rgba(15,23,42,.4);opacity:0;pointer-events:none;transition:opacity .2s;display:none}'+
'.ask-panel{position:fixed;right:18px;bottom:82px;z-index:1210;width:410px;max-width:calc(100vw - 24px);height:min(600px,calc(100vh - 110px));display:none;flex-direction:column;background:#fff;color:#0f172a;border-radius:18px;box-shadow:0 20px 60px rgba(15,23,42,.35);overflow:hidden;font-size:14px;line-height:1.45}'+
'.ask-panel.open{display:flex}'+
'.ask-hd{display:flex;align-items:center;gap:10px;padding:12px 14px;background:#1e3a8a;color:#fff}'+
'.ask-hd b{flex:1;font-size:15px}.ask-hd small{display:block;font-weight:400;opacity:.8;font-size:11.5px}'+
'.ask-hd button{border:0;background:rgba(255,255,255,.15);color:#fff;width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:15px}'+
'.ask-body{flex:1;overflow:auto;padding:12px;background:#f1f5f9;display:flex;flex-direction:column;gap:10px}'+
'.ask-m{font-size:13.5px;max-width:92%;padding:9px 12px;border-radius:14px;word-wrap:break-word}'+
'.ask-m.u{align-self:flex-end;background:#2563eb;color:#fff;border-bottom-right-radius:4px}'+
'.ask-m.b{align-self:flex-start;background:#fff;border:1px solid #e2e8f0;border-bottom-left-radius:4px;width:92%}'+
'.ask-items{margin:8px 0 2px;border-top:1px solid #e2e8f0}'+
'.ask-it{display:flex;gap:8px;align-items:flex-start;padding:7px 0;border-bottom:1px solid #eef2f7}'+
'.ask-it:last-child{border-bottom:0}.ask-it .m{flex:1;min-width:0}.ask-it b{display:block;font-size:13.5px}.ask-it small{display:block;color:#64748b;font-size:11.5px;line-height:1.3}'+
'.ask-it .r{font-size:11.5px;text-align:right;color:#334155;max-width:42%}.ask-it .r.bad{color:#b91c1c;font-weight:700}'+
'.ask-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}'+
'.ask-btn{border:1px solid #bfdbfe;background:#eff6ff;color:#1d4ed8;border-radius:999px;padding:6px 11px;font:600 12px/1.2 inherit;cursor:pointer}'+
'.ask-btn.sec{border-color:#e2e8f0;background:#f8fafc;color:#475569}'+
'.ask-chips{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px;margin-top:8px}'+
'.ask-chips button{border:1px solid #cbd5e1;background:#fff;color:#334155;border-radius:12px;padding:7px 10px;font:12px/1.25 inherit;cursor:pointer;text-align:center}'+
'.ask-ft{display:flex;gap:8px;padding:10px;background:#fff;border-top:1px solid #e2e8f0}'+
'.ask-ft input{flex:1;min-width:0;height:44px;border:1px solid #cbd5e1;border-radius:12px;padding:0 12px;font-size:16px;background:#fff;color:#0f172a}'+
'.ask-ft button{flex:0 0 44px;height:44px;border:0;border-radius:12px;background:#2563eb;color:#fff;cursor:pointer;font-size:17px}'+
'.ask-ft button.mic{background:#e2e8f0;color:#0f172a}.ask-ft button.mic.on{background:#dc2626;color:#fff}'+
'.ask-ft button svg{width:20px;height:20px}'+
'.ask-dots{display:inline-flex;gap:4px}.ask-dots i{width:6px;height:6px;border-radius:50%;background:#94a3b8;animation:askd 1s infinite}.ask-dots i:nth-child(2){animation-delay:.15s}.ask-dots i:nth-child(3){animation-delay:.3s}@keyframes askd{50%{opacity:.3}}'+
'@media(max-width:700px){.ask-fab{right:14px;bottom:calc(88px + env(safe-area-inset-bottom));height:46px;width:46px;padding:0;justify-content:center;border-radius:50%}.ask-fab span{display:none}'+
'.ask-bd{display:block}.ask-bd.open{opacity:1;pointer-events:auto}'+
'.ask-panel{left:0;right:0;bottom:0;width:auto;max-width:none;height:82dvh;border-radius:20px 20px 0 0}.ask-ft{padding-bottom:calc(10px + env(safe-area-inset-bottom))}}';
document.head.appendChild(css);

var IC={
  chat:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z"/><path d="M8.5 11h7M8.5 14.5h4"/></svg>',
  mic:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  send:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 14-8-4 16-3-6z"/></svg>'
};
var panel=null,bd=null,body=null,input=null,micBtn=null,rec=null,SR=window.SpeechRecognition||window.webkitSpeechRecognition,inited=false;

function mkFab(){
  if(document.querySelector('.ask-fab'))return;
  var b=document.createElement('button');b.type='button';b.className='ask-fab';b.setAttribute('aria-label','Tanya Master');b.innerHTML=IC.chat+'<span>Tanya Master</span>';
  var sh=$('appShell');if(sh&&sh.parentNode)sh.parentNode.insertBefore(b,sh.nextSibling);else document.body.appendChild(b);
  b.addEventListener('click',toggle);
}
function build(){
  if(panel)return;
  bd=document.createElement('div');bd.className='ask-bd';
  panel=document.createElement('div');panel.className='ask-panel';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Tanya Master');
  panel.innerHTML='<div class="ask-hd"><b>Tanya Master<small>Tanya dengan ketik atau suara</small></b><button type="button" id="askX" aria-label="Tutup">&#10005;</button></div><div class="ask-body" id="askBody"></div>'+
    '<form class="ask-ft" id="askForm"><input id="askIn" type="text" autocomplete="off" enterkeyhint="send" placeholder="Ketik pertanyaan…" aria-label="Pertanyaan">'+(SR?'<button type="button" class="mic" id="askMic" aria-label="Tanya dengan suara">'+IC.mic+'</button>':'')+'<button type="submit" aria-label="Kirim">'+IC.send+'</button></form>';
  document.body.appendChild(bd);document.body.appendChild(panel);
  body=$('askBody');input=$('askIn');micBtn=$('askMic');
  $('askX').addEventListener('click',close);bd.addEventListener('click',close);
  $('askForm').addEventListener('submit',function(e){e.preventDefault();var v=input.value.trim();if(v){input.value='';send(v)}});
  if(micBtn)micBtn.addEventListener('click',listen);
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&panel.classList.contains('open'))close()});
  welcome();
}
function welcome(){
  var d=el('div','ask-m b');d.innerHTML='Halo! Silakan ajukan pertanyaan terkait data unit di sini<div class="ask-chips" id="askEx"></div>';
  body.appendChild(d);fillChips(d.querySelector('#askEx'));
}
function fillChips(host){
  host.innerHTML='';EX.forEach(function(q){var b=el('button');b.type='button';b.textContent=q;b.addEventListener('click',function(){send(q)});host.appendChild(b)});
}
function el(t,c){var e=document.createElement(t);if(c)e.className=c;return e}
function open(){build();panel.classList.add('open');bd.classList.add('open');if(window.innerWidth>700)setTimeout(function(){input.focus()},50)}
function close(){if(!panel)return;panel.classList.remove('open');bd.classList.remove('open');stopListen();try{window.speechSynthesis&&speechSynthesis.cancel()}catch(e){}}
function toggle(){if(panel&&panel.classList.contains('open'))close();else open()}
function scrollEnd(){body.scrollTop=body.scrollHeight}
function userMsg(t){var d=el('div','ask-m u');d.textContent=t;body.appendChild(d);scrollEnd()}
function speak(t){
  try{if(!window.speechSynthesis)return;speechSynthesis.cancel();var u=new SpeechSynthesisUtterance(t);u.lang='id-ID';u.rate=1;speechSynthesis.speak(u)}catch(e){}
}
function plain(t){return String(t).replace(/\s+/g,' ')}
function botMsg(r){
  var d=el('div','ask-m b'),h='';
  if(r.unknown){
    h='Maaf, saya belum paham pertanyaan itu. Coba tulis dengan kata kunci yang lebih jelas, misalnya kode unit (A71), jenis unit (traktor), atau bulan.<div class="ask-chips" id="askEx2"></div>';
    d.innerHTML=h;body.appendChild(d);fillChips(d.querySelector('#askEx2'));scrollEnd();return;
  }
  h='<div>'+esc(r.text)+'</div>';
  var items=r.items||[],LIM=r.showAll?items0(r):5;
  if(items.length){
    h+='<div class="ask-items">'+items.slice(0,LIM).map(itemHtml).join('')+'</div>';
  }
  d.innerHTML=h;
  var row=el('div','ask-row');
  if(items.length>LIM){
    var more=el('button','ask-btn sec');more.type='button';more.textContent='Tampilkan semua ('+fnum(items.length)+')';
    more.addEventListener('click',function(){d.querySelector('.ask-items').innerHTML=items.slice(0,150).map(itemHtml).join('')+(items.length>150?'<div class="ask-it"><div class="m"><small>Menampilkan 150 teratas dari '+fnum(items.length)+'. Buka halamannya untuk daftar lengkap.</small></div></div>':'');more.remove();scrollEnd()});
    row.appendChild(more);
  }
  if(r.action){var a=el('button','ask-btn');a.type='button';a.textContent=r.action.label;a.addEventListener('click',function(){var ok=r.action.fn();if(ok===false){a.textContent='Halaman ini tidak tersedia untuk akun Anda';a.disabled=true}else if(window.innerWidth<=700)close()});row.appendChild(a)}
  var sp=el('button','ask-btn sec');sp.type='button';sp.textContent='🔊 Bacakan';sp.addEventListener('click',function(){speak(plain(r.text))});row.appendChild(sp);
  d.appendChild(row);
  if(r.chips){var ch=el('div','ask-chips');d.insertBefore(ch,row);fillChips(ch)}
  body.appendChild(d);scrollEnd();
}
function items0(r){return Math.max(5,(r.items||[]).length)}
function itemHtml(i){return'<div class="ask-it"><div class="m"><b>'+esc(i.t)+'</b><small>'+esc(i.s||'')+'</small></div><div class="r'+(i.bad?' bad':'')+'">'+esc(i.r||'')+'</div></div>'}
function saveUnknown(q){try{var k='mbkAskUnknown',a=JSON.parse(localStorage.getItem(k)||'[]');a.push(q);localStorage.setItem(k,JSON.stringify(a.slice(-40)))}catch(e){}}
function send(q){
  userMsg(q);
  var t=el('div','ask-m b');t.innerHTML='<span class="ask-dots"><i></i><i></i><i></i></span>';body.appendChild(t);scrollEnd();
  setTimeout(function(){
    var r=answer(q);t.remove();
    if(r.unknown)saveUnknown(q);
    botMsg(r);
  },30);
}
function listen(){
  if(!SR)return;
  if(rec){stopListen();return}
  try{
    rec=new SR();rec.lang='id-ID';rec.interimResults=false;rec.maxAlternatives=1;
    rec.onresult=function(e){var t=e.results[0]&&e.results[0][0]&&e.results[0][0].transcript;if(t){input.value='';send(t)}};
    rec.onerror=function(e){stopListen();if(e&&(e.error==='not-allowed'||e.error==='service-not-allowed')){var d=el('div','ask-m b');d.textContent='Izin mikrofon ditolak. Aktifkan izin mikrofon untuk situs ini di pengaturan browser, atau ketik pertanyaannya.';body.appendChild(d);scrollEnd()}};
    rec.onend=function(){stopListen()};
    rec.start();micBtn.classList.add('on');
  }catch(e){stopListen()}
}
function stopListen(){if(rec){var r=rec;rec=null;try{r.abort()}catch(e){}}if(micBtn)micBtn.classList.remove('on')}

function start(){mkFab()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
