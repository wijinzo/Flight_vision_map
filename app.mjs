import {linkedOptions,similarity,variation,inPeriod,geographicIndex,mapRoutes,aggregateMap,routeKey,growth,monthSummary,selectionIds,selectionValue,toggleMember,defaultNetworkTime,carrierDetails,sources,networkIndex,networkPeriod,networkTotal,queryNetwork,sortNetworkRoutes,toggleNetworkAirport,setNetworkEndpoint,exchangeNetwork,hasLocation,passengerWidth} from './model.mjs';
import {FlowstratesView} from './flowstrates.mjs';
import {periodComparison} from './period-view.mjs';
import {exploreEndpoints,exploreRegion,openFavorite,passengerLegend,annualSummaries,trendRoutes,filterKey,periodKey,cached} from './model.mjs';
import {worldProjection,flightPath} from './map-geometry.mjs';
import {MAX_MAP_ZOOM,placeLabels} from './airport-labels.mjs';
const $=id=>document.getElementById(id);
const fmt=n=>n==null?'—':n.toLocaleString('zh-TW');
const date=t=>Math.floor(t/12)+' 年 '+(t%12+1)+' 月';
const region=new Intl.DisplayNames(['zh-Hant'],{type:'region'});
const country=c=>c==='KR'?'韓國':/^[A-Z]{2}$/.test(c)?region.of(c):c||'未標國家';
const esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const value=(id,v)=>$(id).textContent=v;
const pressed=(id,v)=>$(id).setAttribute('aria-pressed',String(v));
const defaults={queues:{},span:null,reference:null,activeOnly:false,level:'auto',top:0,min:0,scale:'global',lock:null,pins:[],onlyPins:false,source:'combined',origin:'',destination:'',leftCountry:'',rightCountry:'',search:'',airline:'',category:'',directed:false,reversed:false,analysis:false,metric:'passengers',yearly:false,analysisRoute:null,sortBy:'flow',sortDirection:'desc'};
defaults.comparison=null;
const s={...defaults};
let multiHeld=false,allRoutes=[],airports,airlines,index,world,routes=[],groups=[],flow,page=0,timer,searchTimer,maximum,marked,locations;
const size=60;
const comparison=periodComparison({
 state:s,months:()=>index.monthsBySource[s.source],
 rows:()=>routes.slice(page*size,(page+1)*size),pair:r=>pair(r),
 onChange:()=>{recordState();flow.schedule()},onHover:id=>flow.highlight(id)
});
const sides=['origin','destination'];
const airport=id=>airports.get(id);
const code=id=>/^[A-Z0-9]{3}$/.test(id)?id:'';
const name=id=>airport(id)?.name_zh||airport(id)?.name_en||id;
const label=id=>name(id)+(code(id)&&name(id)!==id?' '+id:'');
const pair=r=>label(r.origin)+(s.directed?' → ':' ↔ ')+label(r.destination);
const monthCode=t=>Math.floor(t/12)+'/'+String(t%12+1).padStart(2,'0');
const period=()=>s.span?s.span.map(monthCode).join(' – '):s.yearly?Math.floor(s.time/12)+' 全年':date(s.time);
const periodMonths=()=>s.span?s.span[1]-s.span[0]+1:s.yearly?12:1;
const lineWidth=n=>passengerWidth(n,500000*periodMonths());
function options(el,pairs,selected){
 el.replaceChildren(...pairs.map(([id,text])=>new Option(text,id)));
 el.value=selected;
}
function tip(e,text){
 const el=$('tooltip');el.hidden=false;el.textContent=text;
 el.style.left=Math.max(4,Math.min(innerWidth-el.offsetWidth-5,e.clientX+13))+'px';
 el.style.top=Math.max(4,Math.min(innerHeight-el.offsetHeight-5,e.clientY+15))+'px';
}
function hide(){ $('tooltip').hidden=true }
function stop(){clearInterval(timer);timer=null;value('play','▶')}
function configure(){
 const table=index.tables[s.source];
 const years=[...index.calendar[s.source].year.keys()];
 if(!years.includes(Math.floor(s.time/12)))s.time=years[0]*12+s.time%12;
 options($('year'),years.map(y=>[y,y+' 年']),Math.floor(s.time/12));
 facetKey='';
 const carriers=new Set(),ids=new Set();
 for(const {row,from,to} of table){ids.add(from);ids.add(to);if(row[5])carriers.add(row[5])}
 locations=[...ids].sort((a,b)=>name(a).localeCompare(name(b),'zh-Hant'));
 const names=[...carriers].map(k=>[k,airlines[k]+(s.source==='combined'?' · '+sources[k.split(':')[0]]:'')]).sort((a,b)=>a[1].localeCompare(b[1],'zh-Hant'));
 carrierNames=names;
 $('airline').hidden=!names.length;
 $('category').hidden=!['combined','TW'].includes(s.source);
 const countries=[...new Set(locations.map(id=>airport(id).country_region).filter(Boolean))].map(c=>[c,country(c)]).sort((a,b)=>a[1].localeCompare(b[1],'zh-Hant'));
 countryNames=countries;
}
const countryKey=side=>side==='origin'?'leftCountry':'rightCountry';
let facetKey='',facets,carrierNames,countryNames;
const facetCache=new Map();
let queryKey,periodCache,monthCache,heatCache;
function pickers(){
 const key=JSON.stringify([filterKey(s),s.analysis,s.analysis&&!s.activeOnly?null:periodKey(s)]);
 if(key===facetKey)return;
 facetKey=key;facets=cached(facetCache,key,12,()=>linkedOptions(index,s,airports));
 const names=carrierNames.filter(([id])=>facets.carriers.has(id)||id===s.airline);
 options($('airline'),[['','全部航空公司'],...names.map(([id,text])=>[id,text+' · '+(facets.carriers.get(id)||0)+' 條'])],s.airline);
 for(const option of $('category').options)option.disabled=!!option.value&&s.category!==option.value&&!facets.categories.has(+option.value);
 if(!s.analysis)return;
 for(const side of sides){
  const c=s[countryKey(side)];
  options($(side+'Country'),[['','全部地區'],...countryNames.filter(([id])=>id===c||facets.countries[side].has(id))],c);
  const multi=Array.isArray(s[side]);
  options($(side),[['',s.source==='AU'?'全航點':'全機場'],...(multi?[[ ':many','已選 '+s[side].length+' 個']]:[]),...locations.filter(id=>facets[side].has(id)||selectionIds(s[side]).includes(id)).map(id=>[id,label(id)+' · '+(facets[side].get(id)||0)+' 條'])],multi?':many':s[side]);
 }
}
function chips(){
 const html=['leftCountry','origin','rightCountry','destination'].flatMap(k=>selectionIds(s[k]).map(id=>{
  const left=k==='leftCountry'||k==='origin';
  return '<button data-member="'+esc(id)+'" data-clear="'+k+'">'+(left?'起點':'終點')+' · '+esc(k.endsWith('Country')?country(id):label(id))+' ×</button>';
 })).join('');
 $('filters').innerHTML=s.analysis?html:'';
 $('scope').innerHTML=s.analysis?'':html||'點機場展開相關航線，點航線查看月份變化';
}
function recalc({locate=false,keepPage=false}={}){
 stop();hide();clearTimeout(searchTimer);
 if(!keepPage)page=0;
 $('search').value=s.search;
 $('source').value=s.source;$('category').value=s.category;$('airline').value=s.airline;
 // Keep one full historical query. Changing pages or time does not change its rows.
 const key=filterKey(s);
 if(queryKey!==key){
  allRoutes=queryNetwork(index,s,airports);
  byRoute=new Map(allRoutes.map(r=>[r.id,r]));
  periodCache=new Map();monthCache=new Map();heatCache=new Map();
  annualTotals=null;queryKey=key;
 }
 routes=allRoutes;
 clearTrend(false,true);
 if(s.metric==='flights'&&!routes.some(r=>[...r.months.values()].some(v=>v.flights!=null))){s.metric='passengers';s.lock=null;}
 if (marked){const n=routes.findIndex(r=>r.id===marked);if(n>=0)page=Math.floor(n/size);else marked=null}
 $('analysis-panel').hidden=!s.analysis;$('explore').hidden=$('timeline').hidden=s.analysis;
 pressed('overview',!s.analysis);pressed('analysis',s.analysis);pressed('both',!s.directed);pressed('one',s.directed);
 chips();

 updateTime();
 if(s.analysis&&locate)flow.locateSelection();
}
function updateTime(){
 hide();
 pickers();
 if((s.yearly||s.span)&&s.sortBy.endsWith('Growth'))s.sortBy='flow';
 const periodData=cached(periodCache,periodKey(s),4,()=>{
  const rows=networkPeriod(allRoutes,s.time,s.yearly,s.span);
  return {rows,byId:new Map(rows.map(r=>[r.id,r.total])),total:networkTotal(rows.map(r=>r.total))};
 });
 const current=periodData.rows;
 const pool=s.analysis&&!s.activeOnly?allRoutes:current;
 referenceRoute=s.sortBy==='similarity'?pool.find(r=>r.id===s.reference):null;
 if(pool.length&&!referenceRoute&&s.sortBy==='similarity')s.sortBy='flow';
 groups=sortNetworkRoutes(current,s,airports,periodData.byId);
 routes=pool===current?groups:sortNetworkRoutes(pool,s,airports,periodData.byId);
 pinSet=new Set(s.pins);
 $('active-only').checked=s.activeOnly;$('level').value=s.level;
 $('top').value=s.top;$('min').value=s.min||'';
 $('scale').value=s.scale;pressed('lock',s.lock!=null);$('lock').disabled=s.scale==='relative';
 value('lock',s.lock==null?'鎖定':'解鎖');
 value('pins',(s.onlyPins?'退出比較':'比較')+(s.pins.length?' '+s.pins.length:''));
 pressed('pins',s.onlyPins);$('pins').disabled=!s.pins.length;
 renderContext();recordState();
 $('sort-by').value=s.sortBy;
 for(const option of $('sort-by').options)if(option.value.endsWith('Growth'))option.disabled=!!(s.yearly||s.span);
 value('sort-direction',s.sortDirection==='asc'?'由小到大 ↑':'由大到小 ↓');
 $('sort-direction').title=s.sortBy==='similarity'?'依共同月份的相關係數排序':s.sortBy==='variation'?'依月載客人次變異係數排序':s.sortBy.endsWith('Growth')?'依選定月份人次變化排序，基期為零或缺值置後':s.sortBy==='average'?'有完整人次的月份平均':s.sortBy==='flow'?'依當月或全年載客人次排序；缺資料置於最後':'依機場顯示名稱排序';
 $('details').hidden=!s.analysis||routes.length!==1||!groups.length;
 const totals=periodData.total;
 const stats=[['載客人次',totals.missingPassengers?fmt(totals.knownPassengers)+'（已知；'+totals.missingPassengers+' 筆缺值）':fmt(totals.passengers)],[s.analysis?'航線（當期／歷年）':'航線',fmt(groups.length)+(s.analysis?' / '+fmt(allRoutes.length):'')],['飛行架次',totals.flights==null?'缺資料':fmt(totals.flights)],['載客率',totals.loadFactor==null?'缺資料':totals.loadFactor.toFixed(1)+'%']];
 $('stats').innerHTML='<strong>'+period()+' · '+(s.directed?'單向':'雙向')+'</strong>'+stats.map(([k,v])=>'<span>'+k+'<b>'+v+'</b></span>').join('');
 if(s.analysis){
  heat();
  value('date',s.span?periodMonths()+' 個月':period());
  $('heatmap').classList.toggle('year-selected',!!(s.yearly||s.span));
  for(const el of $('heatmap').querySelectorAll('[data-time]')){
   const on=inPeriod(+el.dataset.time,s);
   el.classList.toggle('current',on);
   el.classList.remove('year-start','year-end');
   el.querySelector('button')?.setAttribute('aria-current',String(on));
  }
  if(s.yearly||s.span)for(const row of $('heatmap').querySelectorAll('tbody tr')){
   const cells=row.querySelectorAll('td.current');
   cells[0]?.classList.add('year-start');
   cells[cells.length-1]?.classList.add('year-end');
  }
  const endpoints={};
  for(const side of sides){
   endpoints[side]=[...new Set([...routes.map(r=>r[side]),...(s.onlyPins?[]:selectionIds(s[side]))].filter(Boolean))];
   const locatedPoints=endpoints[side].some(id=>hasLocation(airport(id)));
   $(side+'Notice').hidden=locatedPoints||!endpoints[side].length;
  }
  flow.update({data:{routes},groups,state:s,airports,world,endpoints});
  flow.highlight(null);
  if(multiHeld)showCandidates();
  hint();
 }else{drawOverview();timeline()}
}
function emptyHint(){
 if(s.activeOnly&&allRoutes.length)return '當期沒有紀錄，取消「只看當期有紀錄」可查看歷年航線。';
 if(s.onlyPins)return '選取的配對不符合目前條件。退出比較或移除起終點條件。';
 if(s.search)return '找不到符合的航線，請清除搜尋或改用機場代碼。';
 if(s.airline)return '請改選全部航空公司，或移除起終點條件。';
 return '請移除起終點條件、改選雙向合計或重設。';
}
function hint(){
 if(!routes.length){value('status',emptyHint());return}
 if(s.sortBy==='similarity')return value('status','基準固定在第一列。移入熱圖查看 r 值，越接近 1 表示載客人次起伏越相似。');
 if(s.sortBy==='variation')return value('status','波動程度以月載客人次的標準差除以平均數計算。移入熱圖查看變異係數。');
 value('status','按 Ctrl 點選可多選航點。點選兩端查看單一航線；再點起點看所有終點，再點終點看所有起點。取消請按 × 或選全機場。');
 if(s.source==='AU')value('status','澳洲目的地為城市合計，未指定機場。請用選單或熱圖挑選城市。');
 if(s.source==='EU')value('status','歐盟 2016–2024 · 含國內線 · 部分流量為來源採選值 · 斜線為缺資料');
}
function enter(origin='',destination=''){
 explore(exploreEndpoints(origin,destination));
}
function explore(filters){
 marked=null;
 Object.assign(s,filters);
 recalc({locate:true});
 $('reverse-od').focus({preventScroll:true});
}
function expand(side,id,multi=false){
 marked=null;
 Object.assign(s,multi?setNetworkEndpoint(s,side,toggleMember(s[side],id)):toggleNetworkAirport(s,side,id));
 recalc();
 flow.resetOpposite(side);
 if(marked)$('heatmap').querySelector('.marked')?.scrollIntoView({block:'nearest',inline:'nearest'});
 if(routes.length)value('status',label(id)+' · 共 '+routes.length+' 條相關航線');
}
let annualTotals,trend,trendTimer,baseBars;
function clearTrend(render=true,force=false){
 clearTimeout(trendTimer);
 if(!trend||(trend.fixed&&!force))return;
 trend=null;
 if(render)timeline();
}
function previewTrend(title,select,fixed=false){
 clearTimeout(trendTimer);
 if(trend?.fixed&&!fixed)return;
 const show=()=>{
  trend={title,rows:select(),fixed};
  timeline();
 };
 if(fixed)show();else trendTimer=setTimeout(show,150);
}
function lineTitle(r){
 return r.members?mapNodes.get(r.origin).name+(s.directed?' → ':' ↔ ')+mapNodes.get(r.destination).name:pair(r);
}
function lineTrend(r,fixed=false){
 const lookup=geoIndex[levelNow];
 previewTrend(lineTitle(r),()=>{
  if(!r.members)return [byRoute.get(r.id)];
  if(s.top||s.min)return r.members.map(m=>byRoute.get(m.id));
  return trendRoutes(allRoutes,lookup,r.origin,r.destination,s.directed);
 },fixed);
}
function nodeTrend(p,fixed=false){
 const lookup=geoIndex[levelNow];
 previewTrend(mapNodes.get(p.id)?.name||label(p.id),()=>trendRoutes(allRoutes,lookup,p.id),fixed);
}
const yearTimes=()=>Array.from($('year').options,o=>Number(o.value)*12+s.time%12);
function timeline(){
 const year=Math.floor(s.time/12);
 $('year').value=year;pressed('annual',s.yearly);
 $('annual').title=s.yearly?'切回每月比較':'比較各年載客人次';
 $('play').setAttribute('aria-label',s.yearly?'播放年度':'播放月份');
 const rows=trend?.rows??allRoutes;
 const totals=s.yearly?(trend?(trend.totals??=annualSummaries(rows)):(annualTotals??=annualSummaries(rows))):null;
 $('timeline').classList.toggle('preview',!!trend);
 $('trend-close').hidden=!trend?.fixed;
 value('trend-name',trend?(trend.fixed?'固定 · ':'預覽 · ')+trend.title:'載客人次合計');
 $('trend-name').title=trend?.title||'滑過航線或航點預覽，Shift＋點擊固定';
 if(!trend&&baseBars){$('months').innerHTML=baseBars;return}
 const times=s.yearly?yearTimes():Array.from({length:12},(_,m)=>year*12+m);
 const values=times.map(t=>{
  if(s.yearly)return totals.get(Math.floor(t/12))??{value:null,missing:0};
  return trend?monthSummary(rows,t):cached(monthCache,t,120,()=>monthSummary(rows,t));
 });
 const max=Math.max(1,...values.map(v=>v.value??0));
 $('months').innerHTML=values.map(({value:v,missing},i)=>{
  const t=times[i],label=s.yearly?Math.floor(t/12)+'年':(i+1)+'月';
  const count=values[i].months?.size,partial=count>0&&count<12;
  const desc=v==null?(missing?'缺資料':s.yearly||!rows.length||rows.some(r=>coverage(r,t)==='無航線紀錄')?'無紀錄':'來源未涵蓋'):(missing?'已知 ':'')+fmt(v)+' 人次';
  const tip=label+'，'+desc+(missing?'，'+fmt(missing)+' 筆缺值':'')+(partial?'，僅 '+count+' 個月有紀錄':'');
  return '<button data-time="'+t+'" aria-pressed="'+inPeriod(t,s)+'" title="'+tip+'" aria-label="'+tip+'"><i class="'+(missing||partial?'partial':'')+'" style="height:'+Math.round((v||0)*28/max)+'px"></i>'+label+'</button>';
 }).join('');
 if(!trend)baseBars=$('months').innerHTML;
}
function heat(){
 const times=index.monthsBySource[s.source],metric=s.metric;
 const diverging=s.scale.endsWith('Growth');
 const key=[metric,diverging?s.scale:'value',s.activeOnly?periodKey(s):'all'].join('/');
 const {available,observedMax}=cached(heatCache,key,12,()=>{
  let available=false,observedMax=0;
  for(const r of routes)for(const [t,v] of r.months){
   if(v.flights!=null)available=true;
   observedMax=Math.max(observedMax,Math.abs(cellValue(r,t)??0));
  }
  return {available,observedMax};
 });
 maximum=s.lock??(diverging?Math.min(100,observedMax):observedMax);
 $('max').disabled=s.scale==='relative';
 $('ramp').title=diverging?'橘色減少、白色不變、藍色增加。超過範圍以端點色呈現，移入格子查看實際變化。':'色彩越深，數值越高';
 $('ramp').style.background=diverging?'linear-gradient(90deg,#b84b13,#fafafa,#096795)':'';
 value('low',diverging?'−'+fmt(maximum)+'%':'0');
 $('ramp').textContent=diverging?'0':'';
 $('flights').hidden=!available;
 for(const id of ['passengers','flights'])pressed(id,metric===id);
 const pages=Math.max(1,Math.ceil(routes.length/size));
 page=Math.min(page,pages-1);
 value('pages',(page+1)+' / '+pages);$('prev').disabled=!page;$('next').disabled=page>=pages-1;
 value('range',Math.floor(times[0]/12)+'–'+Math.floor(times.at(-1)/12)+' · '+fmt(routes.length)+' 列');
 $('range').title=times.length+' 個月 · '+fmt(routes.length)+' 列';
 value('max',s.scale==='relative'?'100%':(observedMax>maximum?'≥':'')+fmt(maximum)+(diverging?'%':''));$('empty').hidden=!!routes.length;if(!routes.length)value('empty',emptyHint());
 const yearGroups=d3.groups(times,t=>Math.floor(t/12));
 const head='<thead><tr><th rowspan="2">起點</th>'+yearGroups.map(([y,ms])=>'<th data-year="'+y+'" title="'+y+' 年" colspan="'+ms.length+'">'+y+' 年</th>').join('')+'<th class="end" rowspan="2">終點</th></tr><tr>'+times.map(t=>'<th class="'+(t%6===0?'half-year':'')+'" style="position:static;min-width:var(--month-width,13px);width:auto;text-align:center;padding:4px 0" data-time="'+t+'">'+(t%12+1)+'</th>').join('')+'</tr></thead>';
 const cell=(id,side)=>'<th class="'+side+'" title="'+esc(label(id))+'"><button data-end="'+side+'" aria-pressed="'+(selectionIds(s[side==='start'?'origin':'destination']).includes(id))+'">'+esc(code(id)&&name(id).length>4?code(id):name(id))+'</button></th>';
 const color=diverging?d3.scaleLinear().domain([-1,0,1]).range(['#b84b13','#fafafa','#096795']):d3.interpolateRgb('#edf6fa','#096795');
 const rows=routes.slice(page*size,(page+1)*size).map((r,i)=>{
  const peak=s.scale==='relative'?Math.max(1,...[...r.months.values()].map(v=>v[metric]||0)):maximum;
  const cells=times.map((t,j)=>{
   const v=cellValue(r,t),desc=describe(r,t);
   const absent=!r.months.has(t)&&coverage(r,t)==='來源未涵蓋';
   const attr=v==null?(absent?'class="outside"':'class="missing"'):'style="background:'+color(Math.max(-1,Math.min(1,v/Math.max(.001,peak))))+'"';
   return '<td data-time="'+t+'" class="'+(t%12===0?'jan':'')+'"><button aria-label="'+esc(desc)+'" tabindex="'+(!i&&!j?0:-1)+'" '+attr+'>'+(v===0?'0':'')+'</button></td>';
  }).join('');
  return '<tr data-flow-route="'+esc(r.id)+'" class="'+(marked===r.id?'marked':'')+'">'+cell(r.origin,'start').replace('<button',pinBox(r)+'<button')+cells+cell(r.destination,'end')+'</tr>';
 }).join('');
 $('heatmap').innerHTML=head+'<tbody>'+rows+'</tbody>';
 comparison.render();
 fitTimeLabels();
 $('heatmap-scroll').scrollTop=0;
 const month=$('heatmap').querySelector('thead [data-time="'+s.time+'"]');
 if(month)$('heatmap-scroll').scrollLeft=Math.max(0,month.offsetLeft-$('heatmap-scroll').clientWidth/2);
}
function cellValue(r,t){
 return s.scale.endsWith('Growth')?growth(r,t,s.scale==='annualGrowth'?12:1,s.metric):r.months.get(t)?.[s.metric];
}
function describe(r,t){
 const v=r.months.get(t)?.[s.metric];
 return pair(r)+rankText(r)+' · '+date(t)+' · '+(v==null?(r.months.has(t)?'欄位缺值':coverage(r,t)):fmt(v)+(s.metric==='flights'?' 架次':' 人次'))+
  (s.scale.endsWith('Growth')?' · '+(s.scale==='annualGrowth'?'年增率':'月增率')+(cellValue(r,t)==null?'無法計算':fmt(cellValue(r,t))+'%'):'');
}
function coverage(r,t){
 return [...r.sources].some(k=>sourceTimes.get(k)?.has(t))?'無航線紀錄':'來源未涵蓋';
}
const sourceTimes=new Map();
let pinSet=new Set(),byRoute=new Map();
function pinBox(r){
 const key=r.id;
 return '<input class="pin" type="checkbox" aria-label="比較 '+esc(pair(r))+'" data-pin="'+esc(key)+'" '+(pinSet.has(key)?'checked':'')+'>';
}
function rowFor(el){return routes[page*size+el.closest('tr').sectionRowIndex]}
function bindHeat(){
 const table=$('heatmap');
 function show(e){
  if(e.target.matches('input'))return;
  const td=e.target.closest('td');if(!td)return;
  const r=rowFor(td),text=describe(r,+td.dataset.time);
  value('status',text);flow.highlight(r.id);
  if(e.type==='pointerover')tip(e,text);
 }
 table.onpointerover=table.onfocusin=show;
 table.onpointerleave=table.onfocusout=()=>{hide();hint();flow.highlight(null)};
 table.onclick=e=>{
  if(e.target.matches('input'))return;
  const td=e.target.closest('td'),end=e.target.closest('[data-end]');
  if(end){const side=end.dataset.end==='start'?'origin':'destination';expand(side,rowFor(end)[side],e.ctrlKey||e.metaKey);return}
  if(!td)return;
  if(suppressClick)return;setSpan(+td.dataset.time,+td.dataset.time);
 };
 table.onkeydown=e=>{
  const td=e.target.closest('td');if(!td)return;
  const moves={ArrowRight:[0,1],ArrowLeft:[0,-1],ArrowDown:[1,0],ArrowUp:[-1,0]};
  if(!moves[e.key])return;e.preventDefault();
  const [dy,dx]=moves[e.key],btn=table.rows[td.parentElement.rowIndex+dy]?.cells[td.cellIndex+dx]?.querySelector('button:not([data-end])');
  if(btn){e.target.tabIndex=-1;btn.tabIndex=0;btn.focus()}
 };
}

// Separate SVG roots keep the static route geometry out of hover repaints.
const svg=d3.select('#map'),land=svg.append('svg').append('g');
const routeLayer=svg.append('svg').attr('class','route-layer'),lines=routeLayer.append('g');
const foreground=svg.append('svg').attr('class','map-foreground');
const focusLines=foreground.append('g').attr('class','focus-lines').attr('aria-hidden','true');
const markers=foreground.append('g'),textLayer=foreground.append('g');
const pathsByRoute=new Map(),pathsByNode=new Map();
const routeAmount=r=>r.total.passengers??r.total.knownPassengers;
// All hit paths share these listeners, even when the period changes.
function onRoute(type,handle){
 lines.on(type,e=>{
  if(e.target.classList.contains('hit'))handle(e,d3.select(e.target.parentNode).datum());
 });
}
onRoute('pointerover',(_,r)=>{highlight(r.id);lineTrend(r)});
onRoute('pointermove',(e,r)=>{
 const title=lineTitle(r)+(r.members?' · '+r.members.length+' 條':'');
 tip(e,title+'\n'+period()+' · '+(r.total.missingPassengers?'已知 ':'')+fmt(routeAmount(r))+' 人次'+(r.total.missingPassengers?'（含缺值）':''));
});
onRoute('pointerout',()=>{hide();highlight(null);clearTrend()});
onRoute('click',(e,r)=>{
 if(e.shiftKey)return lineTrend(r,true);
 if(r.members)openRegion(r.origin,r.destination);else enter(r.origin,r.destination);
});
let projection,path,width,height,transform=d3.zoomIdentity,mapIds=[],lastHover;
const zoom=d3.zoom().scaleExtent([1,MAX_MAP_ZOOM]).on('zoom',e=>{
 transform=e.transform;
 for(const layer of [land,lines,focusLines])layer.attr('transform',transform);
 hide();rememberView('overview',transform);if(levelNow!==currentLevel())drawLines();else drawPoints();
});
function resize(){
 if(s.analysis||!world)return;
 const rect=$('canvas').getBoundingClientRect();if(!rect.width||!rect.height)return;
 const center=projection?.invert(transform.invert([width/2,height/2])),old=projection?.scale();
 width=rect.width;height=rect.height;
 svg.selectAll('svg').attr('viewBox','0 0 '+width+' '+height);
 projection=worldProjection([[8,32],[width-8,height-32]]);
 path=d3.geoPath(projection);
 land.selectAll('path').data(world.features.filter(f=>f.properties.ADM0_A3!=='ATA')).join('path').attr('class','land').attr('d',path);
 if(center)centerOn(projection(center),Math.max(1,Math.min(MAX_MAP_ZOOM,transform.k*old/projection.scale())));
 drawLines();
}
function centerOn([x,y],k){svg.call(zoom.transform,d3.zoomIdentity.translate(width/2-k*x,height/2-k*y).scale(k))}
function coords(id){if(mapNodes.has(id))return mapNodes.get(id).point;const a=airport(id);return [a.longitude,a.latitude]}
function fit(){
 if(!mapIds.length)return svg.call(zoom.transform,d3.zoomIdentity);
 const points=mapIds.map(id=>projection(coords(id)));
 const [x,x1]=d3.extent(points,p=>p[0]),[y,y1]=d3.extent(points,p=>p[1]);
 centerOn([(x+x1)/2,(y+y1)/2],Math.max(1,Math.min(12,(width-120)/Math.max(1,x1-x),(height-150)/Math.max(1,y1-y))));
}
function highlight(id,node){
 const matches=(node?pathsByNode:pathsByRoute).get(id)??[];
 const mutedOpacity=lines.classed('dense') ? 0.277 : 0.143;
 routeLayer.style('opacity',id?mutedOpacity:null);
 focusLines.node().replaceChildren(...matches.map(path=>path.cloneNode(false)));
}
function drawOverview(){
 baseBars=null;clearTrend(false);
 value('count',fmt(groups.length)+' 條');
 const max=Math.max(1,...groups.map(r=>r.total.passengers||0));
 const list=$('list');let rendered=0;
 list.replaceChildren();
 function more(){
  const start=rendered;rendered=Math.min(groups.length,start+100);
  list.insertAdjacentHTML('beforeend',groups.slice(start,rendered).map((r,n)=>{
   const i=start+n;
   return '<div class="route-item">'+pinBox(r)+'<button data-route="'+i+'" title="'+esc(pair(r))+'">'+esc(pair(r))+'<small>'+fmt(r.total.passengers)+' 人次'+rankText(r)+' · '+[...r.sources].map(k=>sources[k]).join(' / ')+(located(r)?'':' · 未定位')+'</small><i style="width:'+100*r.total.passengers/max+'%"></i></button></div>';
  }).join(''));
 }
 list.onscroll=()=>{if(rendered<groups.length&&list.scrollHeight-list.scrollTop-list.clientHeight<400)more()};
 if(groups.length)more();else list.innerHTML='<div id="emptylist">當期沒有符合的航線。'+(allRoutes.length?'請切換月份或年份。':emptyHint())+'</div>';
 $('list').scrollTop=0;
 lastHover=null;
 if(!projection)resize();else drawLines();
}
const located=r=>hasLocation(airport(r.origin))&&hasLocation(airport(r.destination));
let geoIndex,levelNow,outgoing=new Set(),mapNodes=new Map(),centers;
function currentLevel(){
 return s.level==='auto'?(transform.k<2?'country':transform.k<4?'near':'airport'):s.level;
}
function openRegion(from,to){
 explore(exploreRegion(from,to,geoIndex[levelNow],locations,airports));
}
function drawLines(){
 clearTrend();
 levelNow=currentLevel();
 const shown=mapRoutes(groups,s),rows=shown.filter(located);
 let links=rows;mapNodes=new Map();
 if(levelNow!=='airport'){
  const lookup=geoIndex[levelNow];
  const result=aggregateMap(rows,lookup,s.directed);
  links=result.links;mapNodes=result.nodes;
  for(const [id,node] of mapNodes){
   node.point=centers.get(id);
   node.name=levelNow==='country'?country(id.slice(8)):name(id.slice(5))+(node.ids.size>1?'等 '+node.ids.size+' 個航點':'');
  }
  mapIds=[...mapNodes.keys()];
 }else mapIds=[...new Set(rows.flatMap(r=>[r.origin,r.destination]))];
 const inside=d3.sum([...mapNodes.values()],n=>n.inside.length);
 const levelLabel={country:'國家／地區',near:'鄰近航點',airport:'個別航點'}[levelNow];
 const months=periodMonths(),samples=passengerLegend(d3.max(links,routeAmount),months);
 const scale=s.span?'區間 '+months+' 個月':s.yearly?'全年':'單月';
 value('mapnote',(!shown.length&&groups.length?'請降低最低人次 · ':'')+levelLabel+' · '+fmt(rows.length)+' / '+fmt(groups.length)+' 條'+(inside?'（群內 '+fmt(inside)+' 條）':'')+(shown.length>rows.length?' · 未定位 '+(shown.length-rows.length):'')+(samples.length?' · '+scale+'載客人次':''));
 for(const v of samples){
  const label=(v%10000===0?v/10000+'萬':fmt(v))+(v===500000*months?'以上':'');
  $('mapnote').insertAdjacentHTML('beforeend','<span class="width-sample"><i style="height:'+lineWidth(v)+'px"></i>'+label+'</span>');
 }
 outgoing=new Set(links.map(r=>r.origin));
 const template=d3.create('svg:g');
 template.append('path').attr('class','line');
 template.append('path').attr('class','hit');
 const g=lines.selectAll('g').data(links,r=>r.id).join(enter=>enter.append(()=>template.node().cloneNode(true)));
 lines.classed('dense',links.length>350);
 pathsByRoute.clear();pathsByNode.clear();highlight(null);
 g.each(function(r){
  const line=this.firstElementChild,hit=this.lastElementChild;
  const arc=flightPath(projection,coords(r.origin),coords(r.destination));
  line.setAttribute('d',arc);hit.setAttribute('d',arc);
  line.setAttribute('stroke-width',lineWidth(routeAmount(r)));
  if(r.total.missingPassengers)line.setAttribute('stroke-dasharray','4 3');
  else line.removeAttribute('stroke-dasharray');
  const single=[line];
  pathsByRoute.set(r.id,single);
  if(r.members)for(const member of r.members)pathsByRoute.set(member.id,single);
  for(const id of [r.origin,r.destination]){
   if(!pathsByNode.has(id))pathsByNode.set(id,[]);
   pathsByNode.get(id).push(line);
  }
 });
 drawPoints();
}
function drawPoints(){
 if(!projection)return;
 const points=mapIds.map(id=>{
  const [x,y]=transform.apply(projection(coords(id)));
  return {id,name:mapNodes.get(id)?.name||airport(id).name_zh||airport(id).name_en||id,x,y,priority:selectionIds(s.origin).includes(id)||selectionIds(s.destination).includes(id)?2:0};
 }).filter(p=>p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height);
 function names(){
  const labels=placeLabels(points.map(p=>p.id===lastHover?{...p,priority:3}:p),{width,height,zoom:transform.k,top:85,bottom:70});
  textLayer.selectAll('text').data([...labels.values()],p=>p.id).join('text').attr('class','airport-label')
   .attr('x',d=>d.x).attr('y',d=>d.y).text(d=>d.text);
 }
 markers.selectAll('circle').data(points,p=>p.id).join('circle').attr('class','node')
  .attr('cx',p=>p.x).attr('cy',p=>p.y).attr('r',p=>p.priority?6:transform.k>=2?4.4:3.1).classed('active',p=>!!p.priority)
  .on('pointerenter',(e,p)=>{lastHover=p.id;names();highlight(p.id,true);nodeTrend(p);const n=mapNodes.get(p.id);tip(e,n?n.name+' · '+n.ids.size+' 個航點 · 群內 '+n.inside.length+' 條'+nodeVolume(p.id)+'，點選展開相關航線':label(p.id)+' · 展開相關航線')})
  .on('pointerleave',()=>{lastHover=null;names();highlight(null);hide();clearTrend()})
  .on('click',(e,p)=>{
   if(e.shiftKey)return nodeTrend(p,true);
   const incoming=s.directed&&!outgoing.has(p.id)&&!mapNodes.get(p.id)?.inside.length;
   const from=incoming?'':p.id,to=incoming?p.id:'';
   if(mapNodes.has(p.id))openRegion(from,to);
   else enter(from,to);
  });
 names();
}
function setupPanes(){
 for(const side of sides){
  const pane=$('pane').content.firstElementChild.cloneNode(true);
  const title=side==='origin'?'起點':'終點';
  pane.querySelector('strong').textContent=title;
  const [countries,nodes]=pane.querySelectorAll('select');
  countries.id=side+'Country';nodes.id=side;
  for(const el of [countries,nodes])el.setAttribute('aria-label',title+el.getAttribute('aria-label'));
  const note=document.createElement('div');note.className='no-coords';note.id=side+'Notice';note.hidden=true;note.textContent='此側航點無精確座標';pane.append(note);
  pane.querySelector('svg').id='flow-'+side+'-map';
  pane.querySelector('svg').setAttribute('aria-label',title+'地圖');
  pane.querySelectorAll('button').forEach(btn=>{btn.dataset.flowMap=side;btn.setAttribute('aria-label',title+'地圖 '+btn.textContent)});
  $('flow-time-pane')[side==='origin'?'before':'after'](pane);
  const multi=document.createElement('button');
  multi.textContent='多選';multi.className='multi';multi.setAttribute('aria-label','多選'+title);
  multi.onclick=()=>choose(side,title);
  nodes.after(multi);
  countries.onchange=()=>{s[side]='';Object.assign(s,setNetworkEndpoint(s,countryKey(side),countries.value));marked=null;recalc({locate:true})};
  nodes.onchange=()=>{Object.assign(s,setNetworkEndpoint(s,side,nodes.value));marked=null;recalc({locate:true})};
 }
 flow=new FlowstratesView({onOrigin:(id,m)=>expand('origin',id,m),onDestination:(id,m)=>expand('destination',id,m),onHover:ids=>flow.highlight(ids),lineWidth});
}
function details(){
 const r=routes[0];if(!r)return;
 const rows=carrierDetails(index,s,r);
 const carrier=rows.some(d=>d.carrier);
 const body=rows.map(v=>'<tr><td>'+esc(sources[v.source])+'</td><td>'+esc((code(v.from)||name(v.from))+' → '+(code(v.to)||name(v.to)))+'</td>'+(carrier?'<td>'+esc(airlines[v.carrier]||'—')+'</td>':'')+'<td>'+fmt(v.passengers)+'</td><td>'+fmt(v.flights)+'</td><td>'+(v.loadFactor==null?'—':v.loadFactor.toFixed(1)+'%')+'</td></tr>').join('');
 const current=r.months.get(s.time)?.passengers,previous=r.months.get(s.time-1)?.passengers;
 const change=!s.span&&!s.yearly&&current!=null&&previous>0?' · 較上月 '+((current/previous-1)*100).toFixed(1)+'%':'';
 $('detail').querySelector('div').innerHTML='<h2>'+esc(pair(r))+'</h2><p>'+period()+change+'</p><table><thead><tr><th>來源</th><th>方向</th>'+(carrier?'<th>航空公司</th>':'')+'<th>人次</th><th>班次</th><th>載客率</th></tr></thead><tbody>'+body+'</tbody></table>';
 $('detail').showModal();
}
function download(){
 const values=groups.map(r=>[period(),s.directed?'單向':'雙向',label(r.origin),label(r.destination),r.total.passengers,r.total.flights,r.total.seats,r.total.loadFactor?.toFixed(2),[...r.sources].map(k=>sources[k]).join('/')]);
 const csv=d3.csvFormatRows([['期間','方向','起點','終點','載客人次','飛行架次','座位數','載客率 (%)','來源'],...values]);
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));a.download='航線-'+period()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
let timeZoom=1;
function fitTimeLabels(){
 const table=$('heatmap');
 if(!s.analysis||!table.tHead)return;
 const years=[...table.querySelectorAll('th[data-year]')];
 if(!years.length)return;
 const width=years[0].getBoundingClientRect().width;
 const stride=Math.max(1,Math.ceil(29/Math.max(width,1)));
 const tail=years.at(-1).getBoundingClientRect().width;
 years.forEach((el,i)=>{
  const last=i===years.length-1;
  const text=i%stride===0&&(!last||tail>=25)?el.dataset.year+((last?tail:width)>=47?' 年':''):'';
  if(el.textContent!==text)el.textContent=text;
 });
 table.classList.toggle('sparse',width<25);
 table.classList.toggle('time-zoomed',width>=165);
}
function zoomTime(factor,clientX){
 const scroll=$('heatmap-scroll'),table=$('heatmap'),rect=scroll.getBoundingClientRect();
 const pointer=Math.max(78,Math.min(rect.width-66,(clientX??(rect.left+rect.width/2))-rect.left));
 const position=(scroll.scrollLeft+pointer-78)/Math.max(1,table.getBoundingClientRect().width-144);
 timeZoom=Math.max(1,Math.min(8,timeZoom*factor));
 table.style.setProperty('--time-width',timeZoom*100+'%');
 fitTimeLabels();
 scroll.scrollLeft=position*Math.max(1,table.getBoundingClientRect().width-144)+78-pointer;
 $('time-out').disabled=timeZoom===1;$('time-in').disabled=timeZoom===8;
 flow.schedule();
}
function events(){
 bindExtras();
 $('pins').onclick=()=>{s.onlyPins=!s.onlyPins;
  if(s.onlyPins){
   s.analysis=true;
   const visible=new Set(allRoutes.map(r=>r.id));
   if(s.pins.some(id=>!visible.has(id)))Object.assign(s,{origin:'',destination:'',leftCountry:'',rightCountry:'',search:'',airline:'',category:''});
  }recalc({locate:true})};
 for(const id of ['list','heatmap'])$(id).onchange=e=>{
  if(!e.target.matches('.pin'))return;
  const key=e.target.dataset.pin;
  s.pins=e.target.checked?[...s.pins,key]:s.pins.filter(v=>v!==key);
  pinSet=new Set(s.pins);
  if(!s.pins.length)s.onlyPins=false;
  if(s.onlyPins||(!s.pins.length&&$('pins').getAttribute('aria-pressed')==='true')){
   const el=s.analysis?$('heatmap-scroll'):$('list'),y=el.scrollTop;
   recalc({keepPage:true});el.scrollTop=y;
  }
  else{value('pins',s.pins.length?'比較 '+s.pins.length:'比較');$('pins').disabled=!s.pins.length;recordState()}
 };
 for(const id of ['top','min'])$(id).onchange=e=>{s[id]=Math.max(0,Math.floor(+e.target.value||0));e.target.value=s[id]||(id==='top'?'0':'');recordState();drawLines()};
 $('scale').onchange=e=>{s.scale=e.target.value;s.lock=null;updateTime()};
 $('lock').onclick=()=>{s.lock=s.lock==null&&maximum>0?maximum:null;updateTime()};
 $('active-only').onchange=e=>{s.activeOnly=e.target.checked;page=0;updateTime()};
 $('level').onchange=e=>{s.level=e.target.value;recordState();drawLines()};
 $('details').onclick=details;
 $('download').onclick=download;
 $('time-in').onclick=()=>zoomTime(1.4);
 $('time-out').onclick=()=>zoomTime(1/1.4);
 $('time-fit').onclick=()=>zoomTime(1/timeZoom);
 $('time-out').disabled=true;
 $('heatmap-scroll').addEventListener('wheel',e=>{
  if(!e.ctrlKey&&!e.target.closest('thead'))return;
  e.preventDefault();
  zoomTime(Math.exp(-Math.max(-100,Math.min(100,e.deltaY))*.008),e.clientX);
 },{passive:false});
 $('heatmap').title='在年份列滾輪縮放時間軸；Ctrl＋滾輪或觸控板捏合也可縮放';
 $('sort-by').onchange=e=>{if(e.target.value==='similarity'){e.target.value=s.sortBy;selectReference();return} s.sortBy=e.target.value;page=0;marked=null;updateTime()};
 $('sort-direction').onclick=()=>{s.sortDirection=s.sortDirection==='desc'?'asc':'desc';page=0;marked=null;updateTime()};
 setupPanes();bindHeat();
 for(const m of Object.values(flow.maps))m.zoom.on('zoom.history',e=>rememberView(m.side,e.transform));
 svg.call(zoom).on('dblclick.zoom',null);
 new ResizeObserver(fitTimeLabels).observe($('heatmap-scroll'));
 new ResizeObserver(resize).observe($('canvas'));
 $('trend-close').onclick=()=>clearTrend(true,true);
 $('list').onclick=e=>{const b=e.target.closest('button');if(!b)return;const r=groups[b.dataset.route];if(e.shiftKey)return lineTrend(r,true);enter(r.origin,r.destination)};
 $('list').onpointerover=e=>{
  const b=e.target.closest('button');
  if(!b){highlight(null);clearTrend();return}
  if(b.contains(e.relatedTarget))return;
  const r=groups[b.dataset.route];highlight(r.id);lineTrend(r);
 };
 $('list').onpointerleave=()=>{highlight(null);clearTrend()};
 $('collapse').onclick=()=>{const aside=document.querySelector('aside');aside.hidden=!aside.hidden;value('collapse',aside.hidden?'航線清單':'收合清單')};
 if(innerWidth<=700)$('collapse').click();
 $('world').onclick=()=>svg.call(zoom.transform,d3.zoomIdentity);
 $('asia').onclick=()=>centerOn(projection([122,25]),3);
 $('fit').onclick=fit;
 $('plus').onclick=()=>svg.call(zoom.scaleBy,1.5);
 $('minus').onclick=()=>svg.call(zoom.scaleBy,1/1.5);
 $('year').onchange=e=>{stop();s.span=null;s.time=+e.target.value*12+s.time%12;updateTime()};
 $('annual').onclick=()=>{stop();s.span=null;s.yearly=!s.yearly;updateTime()};
 $('months').onclick=e=>{const btn=e.target.closest('button');if(!btn)return;stop();s.span=null;s.time=Number(btn.dataset.time);updateTime()};
 $('play').onclick=()=>{
  if(timer)return stop();
  s.span=null;value('play','Ⅱ');
  const times=s.yearly?yearTimes():index.monthsBySource[s.source];
  timer=setInterval(()=>{s.time=times[(times.indexOf(s.time)+1)%times.length];updateTime()},1350);
 };
 $('about').onclick=()=>document.querySelector('dialog').showModal();
 $('close').onclick=()=>document.querySelector('dialog').close();
 $('source').onchange=e=>{
  const {analysis,time,yearly}=s;
  switchScope({source:e.target.value,directed:false,analysis,time,yearly});marked=null;
  configure();recalc({locate:true});if(!s.analysis)$('world').click();
 };
 $('reset').onclick=()=>{
  Object.assign(s,defaults,{analysis:s.analysis,time:defaultNetworkTime(index)});marked=null;
  configure();recalc({locate:true});if(!s.analysis)$('world').click();
 };
 $('search').oninput=e=>{s.search=e.target.value;clearTimeout(searchTimer);searchTimer=setTimeout(()=>recalc(),220)};
 for(const key of ['category','airline'])$(key).onchange=e=>{s[key]=e.target.value;recalc()};
 $('overview').onclick=$('back').onclick=()=>{if(s.analysis){s.analysis=false;recalc();resize()}};
 $('analysis').onclick=()=>{if(!s.analysis){s.analysis=true;recalc({locate:true})}};
 document.onkeydown=shortcuts;
 document.addEventListener('keydown',e=>{
  if(!s.analysis||!flow.data||e.repeat||!['Control','Meta'].includes(e.key)||document.querySelector('dialog[open]'))return;
  multiHeld=true;showCandidates();
 });
 const release=()=>{
  if(!multiHeld)return;
  multiHeld=false;
  if (!s.analysis||!flow.endpoints)return;
  for(const side of sides){
   flow.endpoints[side]=[...new Set([...routes.map(r=>r[side]),...(s.onlyPins?[]:selectionIds(s[side]))])];
   flow.renderPoints(flow.maps[side]);
  }
 };
 document.addEventListener('keyup',e=>{if(['Control','Meta'].includes(e.key))release()});
 window.addEventListener('blur',release);
 $('undo').onclick=()=>restore(-1);$('redo').onclick=()=>restore(1);
 for(const id of ['filters','scope'])$(id).onclick=e=>{
  const key=e.target.dataset.clear;if(!key)return;
  Object.assign(s,setNetworkEndpoint(s,key,Array.isArray(s[key])?toggleMember(s[key],e.target.dataset.member):''));marked=null;recalc({locate:true});
 };
 $('reverse-od').onclick=()=>{
  Object.assign(s,exchangeNetwork(s));
  if(s.directed)s.pins=s.pins.map(k=>k.split('>').reverse().join('>'));
  marked=null;recalc({locate:true});
 };
 for(const id of ['both','one'])$(id).onclick=()=>{
  if(s.directed===(id==='one'))return;
  const selected=new Set(s.pins);
  const rows=allRoutes.filter(r=>selected.has(r.id));
  s.directed=id==='one';
  const converted=new Map(rows.map(r=>[r.id,r.origin+'>'+r.destination]));
  s.pins=[...new Set(s.pins.map(id=>s.directed?(converted.get(id)||id.replace('|','>')):routeKey(...id.split('>'))))];
  if(!s.pins.length)s.onlyPins=false;
  marked=null;recalc()};
 for(const id of ['passengers','flights'])$(id).onclick=()=>{s.metric=id;s.lock=null;updateTime()};
 for(const id of ['prev','next'])$(id).onclick=()=>{page+=id==='prev'?-1:1;updateTime()};
}
async function start(){
 const [network,geo]=await Promise.all([fetch('./data/network.json.gz'),d3.json('./data/world.geojson')]);
 if(!network.ok)throw Error('找不到航線檔案');
 const bytes=await network.arrayBuffer();
 const raw=new Response(bytes);
 const data=await (new Uint8Array(bytes)[0]===31?new Response(raw.body.pipeThrough(new DecompressionStream('gzip'))):raw).json();
 airports=new Map(Object.entries(data.airports));airlines=data.airlines;world=geo;
 for(const [id,a] of airports){
  a.search=[id,a.name_zh,a.name_en,country(a.country_region),a.country_region,a.country_region==='KR'?'南韓':''].join(' ').toLowerCase();
  a.name_zh||=a.name_en?.replace(/ (International )?Airport$/i,'')||code(id);
 }
 geoIndex=geographicIndex(airports);centers=new Map();
 for(const lookup of Object.values(geoIndex)){
  for(const [id,ids] of d3.group([...lookup.keys()],k=>lookup.get(k))){
   centers.set(id,id.startsWith('near:')?coords(id.slice(5)):d3.geoCentroid({type:'MultiPoint',coordinates:ids.map(coords)}));
  }
 }
 index=networkIndex(data.data);
 for(const [k,calendar] of Object.entries(index.calendar))sourceTimes.set(k,calendar.month);
 s.time=defaultNetworkTime(index);
 options($('source'),Object.entries(sources),s.source);
 try{
  const saved=JSON.parse(sessionStorage.getItem('atlas-session-v1'));
  if(saved&&Object.hasOwn(sources,saved.source)&&Array.isArray(saved.pins))Object.assign(s,saved,{onlyPins:false,comparison:null});
 }catch{}
 events();configure();recalc({locate:true});$('loading').hidden=true;
}
start().catch(e=>{console.error(e);$('loading').hidden=false;value('loading','無法載入航線資料 · '+e.message)});

function showCandidates(){
 for(const side of sides){
  if(!s[side])continue;
  flow.endpoints[side]=[...new Set([...selectionIds(s[side]),...facets[side].keys()])];
  flow.renderPoints(flow.maps[side]);
 }
}
function choose(side,title){
 const dialog=$('choose'),selected=new Set(selectionIds(s[side]));
 const counts=facets[side];
 const ids=[...new Set([...selected,...counts.keys()])];
 value('choose-title','多選'+title);
 $('results').innerHTML=ids.map(id=>'<label><input type="checkbox" value="'+esc(id)+'" '+(selected.has(id)?'checked':'')+'>'+esc(label(id))+'<small>'+fmt(counts.get(id)||0)+' 條</small></label>').join('')||'沒有可選航點，請先放寬另一端或上方條件。';
 function summary(){
  $('chosen').innerHTML=[...selected].map(id=>'<button data-id="'+esc(id)+'">'+esc(label(id))+' ×</button>').join('');
  value('selection-count',selected.size?'已選 '+selected.size+' 個':'不限');
 }
 $('results').onchange=({target})=>{if(target.checked)selected.add(target.value);else selected.delete(target.value);summary()};
 const sync=()=>{for(const input of $('results').querySelectorAll('input'))input.checked=selected.has(input.value);summary()};
 $('chosen').onclick=e=>{if(e.target.dataset.id){selected.delete(e.target.dataset.id);sync()}};
 $('clear-items').onclick=()=>{selected.clear();sync()};
 $('discard').onclick=()=>dialog.close();
 $('apply-items').onclick=()=>{
  dialog.close();Object.assign(s,setNetworkEndpoint(s,side,selectionValue([...selected])));
  marked=null;recalc({locate:true});
 };
 summary();dialog.showModal();$('results').scrollTop=0;
}
const past=[];
let cursor=-1,restoring=false;
function recordState(){
 const json=JSON.stringify(s);
 if(!restoring&&past[cursor]?.json!==json){
  past.splice(cursor+1);past.push({json,views:{...past[cursor]?.views}});
  if(past.length>60)past.shift();
  cursor=past.length-1;
 }
 $('undo').disabled=cursor<=0;$('redo').disabled=cursor>=past.length-1;
 try{sessionStorage.setItem('atlas-session-v1',JSON.stringify({...s,onlyPins:false}))}catch{}
}
function rememberView(id,t){
 if(!restoring&&past[cursor])past[cursor].views[id]=t;
}
function restore(delta){
 const entry=past[cursor+delta];if(!entry)return;
 cursor+=delta;restoring=true;
 try{
  Object.assign(s,JSON.parse(entry.json));marked=null;configure();recalc();
  if(!s.analysis)resize();
  const maps=s.analysis?Object.values(flow.maps):[{side:'overview',svg,zoom}];
  for(const m of maps)m.svg.interrupt().call(m.zoom.transform,entry.views[m.side]||d3.zoomIdentity);
 }finally{restoring=false}
}
function shortcuts(e){
 if(!$('tour').hidden||document.querySelector('dialog[open]')||e.defaultPrevented||e.altKey)return;
 if(e.key==='Escape'&&!s.analysis&&trend){clearTrend(true,true);return}
 if(e.target.matches('input:not([type=checkbox]),textarea,[contenteditable]'))return;
 const control=e.ctrlKey||e.metaKey;
 if(control&&['z','y'].includes(e.key.toLowerCase())){
  e.preventDefault();restore(e.shiftKey||e.key.toLowerCase()==='y'?1:-1);return;
 }
 if(control||e.target.matches('select,input'))return;
 if(e.key==='Escape'&&s.analysis&&!e.target.closest('dialog'))$('back').click();
 if (s.analysis&&e.key===' ')return;
 if(e.key==='/'){e.preventDefault();$('search').focus()}
 if(e.key===' '&&!e.target.closest('button,[role=button]')){e.preventDefault();$('play').click()}
 if(['ArrowLeft','ArrowRight'].includes(e.key)&&!e.target.closest('#heatmap')){
  e.preventDefault();stop();
  const times=s.yearly?yearTimes():index.monthsBySource[s.source],step=e.shiftKey?12:1;
  const direction=e.key==='ArrowLeft'?-1:1;
  const next=s.yearly?times[times.indexOf(s.time)+direction]:s.time+direction*step;
  if(times.includes(next)){s.span=null;s.time=next;updateTime()}
 }
}

// Period selection and route comparison share the same state as the two maps.
let suppressClick=false,referenceRoute;
function setSpan(a,b){
 stop();s.yearly=false;s.time=Math.max(a,b);
 s.span=a===b?null:[Math.min(a,b),Math.max(a,b)];
 page=0;updateTime();
}
function bindBrush(){
 const table=$('heatmap');
 let drag;
 function clear(){
  table.querySelectorAll('.brush').forEach(el=>el.classList.remove('brush'));
  drag=null;hide();
 }
 table.addEventListener('pointerdown',e=>{
  const cell=e.target.closest('[data-time]');
  if(!cell||e.button!==0||!e.isPrimary)return;
  suppressClick=false;
  drag={id:e.pointerId,start:+cell.dataset.time,end:+cell.dataset.time,x:e.clientX};
 });
 table.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId||(!drag.moved&&Math.abs(e.clientX-drag.x)<4))return;
  if(!drag.moved){table.setPointerCapture(e.pointerId);drag.moved=true}
  const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-time]');
  if(!cell)return;
  const t=+cell.dataset.time;
  if(drag.end===t)return;
  drag.end=t;
  const a=Math.min(t,drag.start),b=Math.max(t,drag.start);
  for(const el of table.querySelectorAll('[data-time]')){
   const month=+el.dataset.time;
   el.classList.toggle('brush',month>=a&&month<=b);
  }
  tip(e,monthCode(a)+' – '+monthCode(b)+' · '+(b-a+1)+' 個月');
 });
 window.addEventListener('pointerup',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const {start,end,moved}=drag;clear();
  if(moved){suppressClick=true;setSpan(start,end);setTimeout(()=>suppressClick=false,0)}
 });
 table.addEventListener('pointercancel',clear);
 $('interval').onclick=()=>{
  const times=index.monthsBySource[s.source].map(t=>[t,monthCode(t)]);
  options($('from-month'),times,s.span?.[0]??s.time);
  options($('to-month'),times,s.span?.[1]??s.time);
  $('period-picker').showModal();
 };
 $('apply-span').onclick=()=>{$('period-picker').close();setSpan(+$('from-month').value,+$('to-month').value)};
 $('clear-span').onclick=()=>setSpan(s.time,s.time);
}
function selectReference(){
 const candidates=s.analysis?routes:groups;
 if(!candidates.length)return;
 const selected=new Set(s.pins);
 const first=candidates.find(r=>r.id===s.reference)||candidates.find(r=>selected.has(r.id))||candidates[0];
 options($('reference-route'),candidates.map(r=>[r.id,pair(r)]),first.id);
 $('reference').showModal();
}
function rankText(r){
 if(s.sortBy==='similarity'){
  if(r.id===s.reference)return ' · 基準';
  const score=similarity(r,referenceRoute,s.span);
  return score==null?' · 無法比較':' · r = '+score.toFixed(3);
 }
 if(s.sortBy==='variation'){
  const v=variation(r,s.span);
  return ' · 變異係數 '+(v==null?'—':(100*v).toFixed(1)+'%');
 }
 if(s.sortBy.endsWith('Growth')){
  const v=growth(r,s.time,s.sortBy==='annualGrowth'?12:1);
  return ' · '+(s.sortBy==='annualGrowth'?'年增率':'月增率')+(v==null?'—':v.toFixed(1)+'%');
 }
 return '';
}
function renderContext(){
 const empty=s.analysis?!routes.length:!groups.length;
 const ref=s.sortBy==='similarity';
 $('context').hidden=!s.span&&!ref&&!empty;
 $('clear-span').hidden=!s.span;
 value('clear-span','區間 '+period()+' ×');
 $('change-ref').hidden=!ref;
 if(ref)value('change-ref','基準 · '+(referenceRoute?pair(referenceRoute):'重新選取'));
 $('recover').hidden=!empty;
 value('message',ref&&s.span&&periodMonths()<3?'相似度至少需要 3 個共同月份。':'');
 if(!empty)return;
 const times=allRoutes.flatMap(r=>[...r.months.keys()]);
 let fix;
 if(times.length&&s.analysis&&s.activeOnly)fix=['顯示歷年航線',{activeOnly:false}];
 else if(times.length){
  const nearest=times.reduce((a,b)=>Math.abs(a-s.time)<=Math.abs(b-s.time)?a:b);
  fix=['前往 '+monthCode(nearest),{time:nearest,yearly:false,span:null}];
 }else{
  const candidates=[
   ['退出比較',{onlyPins:false},s.onlyPins],
   ['清除搜尋',{search:''},s.search],
   ['不限航空公司',{airline:''},s.airline],
   ['不限航線類別',{category:''},s.category],
   ['不限終點',{destination:'',rightCountry:''},s.destination||s.rightCountry],
   ['不限起點',{origin:'',leftCountry:''},s.origin||s.leftCountry]
  ];
  fix=candidates.find(([,patch,active])=>active&&queryNetwork(index,{...s,...patch},airports).length);
  if(!fix)fix=['解除衝突條件',{onlyPins:false,search:'',airline:'',category:'',origin:'',destination:'',leftCountry:'',rightCountry:''}];
 }
 value('recover',fix[0]);
 $('recover').onclick=()=>{
  Object.assign(s,fix[1]);recalc({locate:true});
  if(!groups.length&&allRoutes.length&&(!s.analysis||s.activeOnly)){
   const next=allRoutes.flatMap(r=>[...r.months.keys()]).reduce((a,b)=>Math.abs(a-s.time)<Math.abs(b-s.time)?a:b);
   setSpan(next,next);
  }
 };
}
function bindExtras(){
 $('max').onclick=()=>{
  value('limit-label',s.scale.endsWith('Growth')?'正負範圍（%）':s.metric==='flights'?'班次':'載客人次');
  $('limit-input').value=maximum||1;
  $('limit').showModal();
 };
 $('limit-form').onsubmit=e=>{
  e.preventDefault();
  s.lock=+$('limit-input').value;
  $('limit').close();updateTime();
 };
 bindBrush();
 $('change-ref').onclick=selectReference;
 $('apply-ref').onclick=()=>{
  s.reference=$('reference-route').value;s.sortBy='similarity';s.sortDirection='desc';
  $('reference').close();page=0;updateTime();
 };
 $('library').onclick=()=>{stop();renderLibrary(s.pins.length?'compare':'saved');$('workspace').showModal()};
 $('tabs').onclick=e=>{if(e.target.dataset.tab)renderLibrary(e.target.dataset.tab)};
 $('guide').onclick=()=>{$('about-panel').close();startTour()};
}

const libraryKey='atlas-favorites-v1';
function switchScope(next){
 const key=st=>st.source+(st.directed?':one':':both');
 const queues={...s.queues,[key(s)]:s.pins};
 Object.assign(s,defaults,{queues,pins:queues[key(next)]||[]},next);
}
let favorites=[];
try{
 const items=JSON.parse(localStorage.getItem(libraryKey));
 if(Array.isArray(items))favorites=items.filter(x=>x&&typeof x.id==='string'&&Object.hasOwn(sources,x.source));
}catch{}
function persistFavorites(){
 try{localStorage.setItem(libraryKey,JSON.stringify(favorites));return true}
 catch{value('storage-msg','瀏覽器未允許儲存，這次的收藏只保留至重新整理。');return false}
}
function pairName(id,source=s.source){
 const row=source===s.source&&byRoute.get(id);if(row)return pair(row);
 const sep=id.includes('>')?'>':'|';
 return id.split(sep).map(label).join(sep==='>'?' → ':' ↔ ');
}
function renderLibrary(tab){
 const panel=$('workspace-content');
 value('storage-msg','');
 for(const btn of $('tabs').children)btn.setAttribute('aria-pressed',btn.dataset.tab===tab);
 function action(text,key,i){return '<button data-action="'+key+'" data-index="'+i+'">'+esc(text)+'</button>'}
 if(tab==='insights'){
  panel.innerHTML=insights();
 }else if(tab==='history'){
  panel.innerHTML=past.map(({json},i)=>{
   const state=JSON.parse(json);
   const when=state.span?state.span.map(monthCode).join('–'):state.yearly?Math.floor(state.time/12)+' 全年':monthCode(state.time);
   const scope=[state.leftCountry&&country(state.leftCountry),...selectionIds(state.origin).map(name),state.rightCountry&&country(state.rightCountry),...selectionIds(state.destination).map(name),state.search,airlines[state.airline],state.pins.length?'勾選 '+state.pins.length+' 條':'',state.onlyPins?'比較':'',state.activeOnly?'當期':''].filter(Boolean).join(' · ');
   const sort=$('sort-by').querySelector('option[value="'+state.sortBy+'"]')?.textContent||'';
   const mode=$('scale').querySelector('option[value="'+state.scale+'"]')?.textContent||'';
   return '<div class="entry"><span>'+esc([when,sources[state.source],state.analysis?'時間分析':'總覽',state.directed?'單向':'雙向'].join(' · '))+'<small>'+esc([scope,sort,state.analysis?mode:''].filter(Boolean).join(' · '))+'</small></span>'+(i===cursor?'目前':action('還原','restore',i))+'</div>';
  }).reverse().join('');
 }else if(tab==='compare'){
  panel.innerHTML=s.pins.length?'<div class="library-actions">'+action('收藏全部','save',-1)+action('清空勾選','clear',0)+action(s.onlyPins?'退出比較':'開始比較','compare',0)+'</div>'+s.pins.map((id,i)=>
   '<div class="entry"><span>'+esc(pairName(id))+'</span>'+action(favorites.some(x=>x.source===s.source&&x.id===id)?'已收藏':'收藏','save',i)+action('移除','remove',i)+'</div>').join(''):
   '<p>勾選航線清單或熱圖左端的方框，就能在這裡比較及收藏。</p>';
 }else{
  panel.innerHTML=favorites.length?'<div class="library-actions">'+action('比較勾選的收藏','use',-1)+'</div>'+favorites.map(({id,source},i)=>
   '<div class="entry"><label><input type="checkbox" value="'+i+'"> '+esc(pairName(id,source))+'<small>'+esc(sources[source])+'</small></label>'+action('開啟','use',i)+action('取消收藏','forget',i)+'</div>').join(''):
   '<p>先勾選航線，再到「比較清單」按收藏。收藏儲存在這個瀏覽器的本機站點。</p>';
 }
 panel.onclick=e=>{
  const {action:key,index:pos}=e.target.dataset,i=Number(pos);
  if(!key)return;
  if(key==='focus'){
   const row=groups[i];
   $('workspace').close();
   enter(row.origin,row.destination);
   return;
  }
  if(key==='restore'){$('workspace').close();restore(i-cursor);return}
  if(key==='compare'){$('workspace').close();$('pins').click();return}
  if(key==='save'||key==='forget'){
   if(key==='forget')favorites.splice(i,1);
   else{
    const existing=new Set(favorites.filter(x=>x.source===s.source).map(x=>x.id));
    for(const id of i<0?s.pins:[s.pins[i]])if(!existing.has(id))favorites.push({id,source:s.source});
   }
   renderLibrary(tab);if(persistFavorites())value('storage-msg',key==='save'?'已儲存收藏':'已取消收藏');
   return;
  }
  if(key==='remove'||key==='clear'){
   s.pins=key==='clear'?[]:s.pins.filter((_,n)=>n!==i);
   if(!s.pins.length)s.onlyPins=false;
   recalc();renderLibrary(tab);return;
  }
  if(key==='use'){
   const items=i<0?[...panel.querySelectorAll('input:checked')].map(el=>favorites[+el.value]):[favorites[i]];
   if(!items.length){value('storage-msg','請勾選要比較的航線。');return}
   const {source,id}=items[0],directed=id.includes('>');
   if(items.some(x=>x.source!==source||x.id.includes('>')!==directed)){
    value('storage-msg','請選擇同一資料來源及相同單雙向模式的航線。');return;
   }
   $('workspace').close();
   switchScope(openFavorite(s,items,i<0));
   marked=null;
   configure();recalc({locate:true});
  }
 };
}
function startTour(){
 stop();hide();
 const steps=[
  ['source','選擇資料','切換來源可查看各地報表。機場合併會先按來源優先序去除重複航段。'],
  ['airline','連動篩選','航空公司與起終點會互相篩選。選項後的數字是符合其他條件的航線數。'],
  ...(s.analysis?[
   ['origin','選取多個航點','按選單旁的多選，或按住 Ctrl 點選地圖航點。兩側可同時多選。'],
   ['interval','框選統計月份','橫向拖曳熱圖可加總整段期間。也可以按「選期間」精確指定月份。'],
   ['scale','讀取月份變化','各列相對模式用來看旺淡季。年增率以去年同月為基準，橘色減少，藍色增加。']
  ]:[
   ['level','探索地圖','縮放會切換國家、鄰近航點和個別航點。排名與最低人次只改變地圖。'],
   ['analysis','進入時間分析','點選清單航線或時間分析後，可多選起終點並在熱圖橫向拖曳月份。']
  ]),
  ['sort-by','尋找相似航線','選趨勢相似度並指定一條基準航線，可比較各航線載客人次的起伏。'],
  ['library','保存探索結果','勾選清單或熱圖的航線後，在收藏中管理比較清單。操作歷程可回到先前的條件。']
 ].filter(([id])=>$(id).getClientRects().length);
 const tour=$('tour');
 let i=0,target;
 function finish(){
  target?.classList.remove('tour-target');tour.hidden=true;
  document.removeEventListener('keydown',keys,true);window.removeEventListener('resize',show);
  document.removeEventListener('pointerdown',outside,true);$('about').focus();
 }
 function outside(e){if(!tour.contains(e.target))finish()}
 function keys(e){
  if(e.key==='Escape'){e.stopPropagation();finish()}
  if(e.key==='Tab'){e.preventDefault();const controls=[...tour.querySelectorAll('button:enabled')];controls[(controls.indexOf(document.activeElement)+(e.shiftKey?-1:1)+controls.length)%controls.length].focus()}
 }
 function show(){
  target?.classList.remove('tour-target');
  const [id,title,copy]=steps[i];target=$(id);
  target.scrollIntoView({block:'nearest',inline:'nearest'});target.classList.add('tour-target');
  value('tour-title',(i+1)+' / '+steps.length+'　'+title);value('tour-copy',copy);
  $('prev-tour').disabled=i===0;value('next-tour',i===steps.length-1?'完成':'下一步');
  tour.hidden=false;
  const box=target.getBoundingClientRect();
  tour.style.left=Math.max(8,Math.min(innerWidth-tour.offsetWidth-8,box.left))+'px';
  tour.style.top=Math.max(8,box.bottom+tour.offsetHeight+18<innerHeight?box.bottom+10:box.top-tour.offsetHeight-10)+'px';
  $('next-tour').focus({preventScroll:true});
 }
 $('end-tour').onclick=finish;$('prev-tour').onclick=()=>{i--;show()};
 $('next-tour').onclick=()=>{if(i===steps.length-1)finish();else{i++;show()}};
 document.addEventListener('keydown',keys,true);window.addEventListener('resize',show);
 document.addEventListener('pointerdown',outside,true);show();
}

function nodeVolume(id){
 const total=networkTotal(trendRoutes(groups,geoIndex[levelNow],id).map(r=>r.total));
 return '\n相關航線合計（含未套用排名及門檻者）'+(total.missingPassengers?'已知 ':'')+fmt(total.knownPassengers)+' 人次';
}
function insights(){
 const items=groups.map((r,i)=>({r,i,count:r.total.passengers,delta:growth(r,s.time,12)}));
 const lead=items.filter(item=>item.count!=null).sort((a,b)=>b.count-a.count)[0];
 const title='<h3>'+esc(period())+' · '+fmt(items.length)+' 條有紀錄航線</h3>';
 if(!lead)return title+'<p>缺少完整載客人次，請改選其他條件。</p>';
 function entry(item,heading,metric){
  return '<div class="entry"><span>'+heading+' · '+esc(metric)+'<small>'+esc(pair(item.r))+'</small></span><button data-action="focus" data-index="'+item.i+'">查看航線</button></div>';
 }
 let html=title+entry(lead,'載客人次最多',fmt(lead.count)+' 人次');
 if(s.span||s.yearly){
  const times=index.monthsBySource[s.source].filter(t=>inPeriod(t,s));
  const peaks=times.map(t=>({t,...monthSummary(groups,t)})).filter(x=>x.value!=null&&!x.missing).sort((a,b)=>b.value-a.value);
  if(peaks.length)html+='<p>在無載客欄位缺值的月份中，'+date(peaks[0].t)+' 已記錄人次最高，共 '+fmt(peaks[0].value)+' 人次。</p>';
 }else{
  const changeText=({r,count,delta})=>{
   const base=r.months.get(s.time-12).passengers;
   return (delta>0?'+':'')+fmt(+delta.toFixed(1))+'%（'+fmt(base)+' → '+fmt(count)+' 人次）';
  };
  const comparable=items.filter(item=>item.delta!=null).sort((a,b)=>b.delta-a.delta);
  if(comparable[0]?.delta>0)html+=entry(comparable[0],'年增率最高',changeText(comparable[0]));
  const low=comparable.at(-1);
  if(low?.delta<0)html+=entry(low,'年減幅最大',changeText(low));
  html+='<p>共 '+fmt(comparable.length)+' 條航線有可比較的去年同月資料，基期為零或缺值不計。</p>';
 }
 return html+'<small>依目前篩選結果計算，地圖排名與最低人次不影響統計。</small>';
}
