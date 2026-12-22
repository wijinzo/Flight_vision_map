import {defaultNetworkTime,carrierDetails,sources,networkIndex,networkPeriod,networkTotal,queryNetwork,sortNetworkRoutes,toggleNetworkAirport,setNetworkEndpoint,exchangeNetwork,hasLocation,passengerWidth} from './model.mjs';
import {FlowstratesView} from './flowstrates.mjs';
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
const defaults={source:'combined',origin:'',destination:'',leftCountry:'',rightCountry:'',search:'',airline:'',category:'',directed:false,reversed:false,analysis:false,metric:'passengers',yearly:false,analysisRoute:null,sortBy:'flow',sortDirection:'desc'};
const s={...defaults};
let airports,airlines,index,world,routes=[],groups=[],flow,page=0,timer,searchTimer,maximum,marked,locations;
const size=60;
const sides=['origin','destination'];
const airport=id=>airports.get(id);
const code=id=>/^[A-Z0-9]{3}$/.test(id)?id:'';
const name=id=>airport(id)?.name_zh||airport(id)?.name_en||id;
const label=id=>name(id)+(code(id)&&name(id)!==id?' '+id:'');
const pair=r=>label(r.origin)+(s.directed?' → ':' ↔ ')+label(r.destination);
const period=()=>s.yearly?Math.floor(s.time/12)+' 全年':date(s.time);
const lineWidth=n=>passengerWidth(n,s.yearly?6000000:500000);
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
 const years=[...new Set(table.map(({row})=>Math.floor(row[1]/12)))].sort((a,b)=>a-b);
 if(!years.includes(Math.floor(s.time/12)))s.time=years[0]*12+s.time%12;
 options($('year'),years.map(y=>[y,y+' 年']),Math.floor(s.time/12));
 const carriers=new Set(),ids=new Set();
 for(const {row,from,to} of table){ids.add(from);ids.add(to);if(row[5])carriers.add(row[5])}
 locations=[...ids].sort((a,b)=>name(a).localeCompare(name(b),'zh-Hant'));
 const names=[...carriers].map(k=>[k,airlines[k]+(s.source==='combined'?' · '+sources[k.split(':')[0]]:'')]).sort((a,b)=>a[1].localeCompare(b[1],'zh-Hant'));
 options($('airline'),[['','全部航空公司'],...names],s.airline);
 $('airline').hidden=!names.length;
 $('category').hidden=!['combined','TW'].includes(s.source);
 const countries=[...new Set(locations.map(id=>airport(id).country_region).filter(Boolean))].map(c=>[c,country(c)]).sort((a,b)=>a[1].localeCompare(b[1],'zh-Hant'));
 for(const side of sides)options($(side+'Country'),[['','全部地區'],...countries],'');
}
const countryKey=side=>side==='origin'?'leftCountry':'rightCountry';
function pickers(){
 for(const side of sides){
  const c=s[countryKey(side)];
  $(side+'Country').value=c;
  options($(side),[['',s.source==='AU'?'全航點':'全機場'],...locations.filter(id=>!c||airport(id).country_region===c).map(id=>[id,label(id)])],s[side]);
 }
}
function chips(){
 const html=['leftCountry','origin','rightCountry','destination'].filter(k=>s[k]).map(k=>{
  const left=k==='leftCountry'||k==='origin';
  return '<button data-clear="'+k+'">'+(left?'起點':'終點')+' · '+esc(k.endsWith('Country')?country(s[k]):label(s[k]))+' ×</button>';
 }).join('');
 $('filters').innerHTML=s.analysis?html:'';
 $('scope').innerHTML=s.analysis?'':html||'點機場展開相關航線，點航線查看月份變化';
}
function recalc({locate=false,keepPage=false}={}){
 stop();hide();clearTimeout(searchTimer);
 if(!keepPage)page=0;
 $('search').value=s.search;
 $('source').value=s.source;$('category').value=s.category;$('airline').value=s.airline;
 routes=queryNetwork(index,s,airports);
 if(s.metric==='flights'&&!routes.some(r=>[...r.months.values()].some(v=>v.flights!=null)))s.metric='passengers';
 if(marked){const n=routes.findIndex(r=>r.id===marked);if(n>=0)page=Math.floor(n/size);else marked=null}
 $('analysis-panel').hidden=!s.analysis;$('explore').hidden=$('timeline').hidden=s.analysis;
 pressed('overview',!s.analysis);pressed('analysis',s.analysis);pressed('both',!s.directed);pressed('one',s.directed);
 chips();
 if(s.analysis)pickers();
 updateTime();
 if(s.analysis&&locate)flow.locateSelection();
}
function updateTime(){
 hide();
 routes=sortNetworkRoutes(routes,s,airports);
 groups=sortNetworkRoutes(networkPeriod(routes,s.time,s.yearly),s,airports);
 $('sort-by').value=s.sortBy;
 value('sort-direction',s.sortDirection==='asc'?'由小到大 ↑':'由大到小 ↓');
 $('sort-direction').title=s.sortBy==='flow'?'依當月或全年載客人次排序；缺資料置於最後':'依機場顯示名稱排序';
 $('details').hidden=!s.analysis||routes.length!==1||!groups.length;
 const totals=networkTotal(groups.map(g=>g.total));
 const stats=[['載客人次',totals.missingPassengers?fmt(totals.knownPassengers)+'（已知；'+totals.missingPassengers+' 筆缺值）':fmt(totals.passengers)],['航線',fmt(groups.length)],['飛行架次',totals.flights==null?'缺資料':fmt(totals.flights)],['載客率',totals.loadFactor==null?'缺資料':totals.loadFactor.toFixed(1)+'%']];
 $('stats').innerHTML='<strong>'+period()+' · '+(s.directed?'單向':'雙向')+'</strong>'+stats.map(([k,v])=>'<span>'+k+'<b>'+v+'</b></span>').join('');
 if(s.analysis){
  heat();
  value('date',period());
  $('heatmap').classList.toggle('year-selected',s.yearly);
  for(const el of $('heatmap').querySelectorAll('[data-time]')){
   const on=s.yearly?Math.floor(+el.dataset.time/12)===Math.floor(s.time/12):+el.dataset.time===s.time;
   el.classList.toggle('current',on);
   el.classList.remove('year-start','year-end');
   el.querySelector('button')?.setAttribute('aria-current',String(on));
  }
  if(s.yearly)for(const row of $('heatmap').querySelectorAll('tbody tr')){
   const cells=row.querySelectorAll('td.current');
   cells[0]?.classList.add('year-start');
   cells[cells.length-1]?.classList.add('year-end');
  }
  const endpoints={};
  for(const side of sides){
   endpoints[side]=[...new Set([...routes.map(r=>r[side]),s[side]].filter(Boolean))];
   const locatedPoints=endpoints[side].some(id=>hasLocation(airport(id)));
   $(side+'Notice').hidden=locatedPoints||!endpoints[side].length;
  }
  flow.update({data:{routes},groups,state:s,airports,world,endpoints});
  flow.highlight(null);
  hint();
 }else{drawOverview();timeline()}
}
function hint(){
 value('status','點選起點與終點可查看單一航線，再點同一機場可取消該端選取。滑過格子查看數值，點選切換月份。');
 if(s.source==='AU')value('status','澳洲目的地為城市合計，未指定機場。請用選單或熱圖挑選城市。');
 if(s.source==='EU')value('status','歐盟 2016–2024 · 含國內線 · 部分流量為來源採選值 · 斜線為缺資料');
}
function enter(origin='',destination=''){
 marked=null;
 Object.assign(s,{analysis:true,origin,destination,leftCountry:'',rightCountry:'',search:'',directed:!!destination||s.directed});
 recalc({locate:true});
 $('reverse-od').focus({preventScroll:true});
}
function expand(side,id){
 const cancel=s[side]===id;
 marked=null;
 Object.assign(s,toggleNetworkAirport(s,side,id));
 if(cancel){recalc({locate:true});return;}
 recalc();
 flow.resetOpposite(side);
 if(marked)$('heatmap').querySelector('.marked')?.scrollIntoView({block:'nearest',inline:'nearest'});
 value('status',label(id)+' · 共 '+routes.length+' 條相關航線');
}
function timeline(){
 const year=Math.floor(s.time/12);
 $('year').value=year;pressed('annual',s.yearly);
 const values=Array.from({length:12},(_,m)=>networkTotal(routes.map(r=>r.months.get(year*12+m)).filter(Boolean)).passengers);
 const max=Math.max(1,...values);
 $('months').innerHTML=values.map((v,i)=>'<button data-month="'+i+'" aria-pressed="'+(!s.yearly&&s.time%12===i)+'" title="'+fmt(v)+' 人次"><i style="height:'+Math.round((v||0)*28/max)+'px"></i>'+(i+1)+'月</button>').join('');
}
function heat(){
 const times=index.monthsBySource[s.source],metric=s.metric;
 let available=false;maximum=0;
 for(const r of routes)for(const v of r.months.values()){
  if(v.flights!=null)available=true;
  maximum=Math.max(maximum,v[metric]||0);
 }
 $('flights').hidden=!available;
 for(const id of ['passengers','flights'])pressed(id,metric===id);
 const pages=Math.max(1,Math.ceil(routes.length/size));
 page=Math.min(page,pages-1);
 value('pages',(page+1)+' / '+pages);$('prev').disabled=!page;$('next').disabled=page>=pages-1;
 value('range',Math.floor(times[0]/12)+'–'+Math.floor(times.at(-1)/12)+' · '+times.length+' 個月 · '+fmt(routes.length)+' 條航線');
 value('max',fmt(maximum));$('empty').hidden=!!routes.length;
 const yearGroups=d3.groups(times,t=>Math.floor(t/12));
 const head='<thead><tr><th rowspan="2">起點</th>'+yearGroups.map(([y,ms])=>'<th colspan="'+ms.length+'">'+y+' 年</th>').join('')+'<th class="end" rowspan="2">終點</th></tr><tr>'+times.map(t=>'<th class="'+(t%6===0?'half-year':'')+'" style="position:static;min-width:var(--month-width,13px);width:auto;text-align:center;padding:4px 0" data-time="'+t+'">'+(t%12+1)+'</th>').join('')+'</tr></thead>';
 const cell=(id,side)=>'<th class="'+side+'" title="'+esc(label(id))+'"><button data-end="'+side+'" aria-pressed="'+(s[side==='start'?'origin':'destination']===id)+'">'+esc(code(id)&&name(id).length>7?code(id):name(id))+'</button></th>';
 const color=d3.interpolateRgb('#edf6fa','#096795');
 const rows=routes.slice(page*size,(page+1)*size).map((r,i)=>{
  const cells=times.map((t,j)=>{
   const v=r.months.get(t)?.[metric],desc=describe(r,t);
   const attr=v==null?'class="missing"':'style="background:'+color(v/Math.max(1,maximum))+'"';
   return '<td data-time="'+t+'" class="'+(t%12===0?'jan':'')+'"><button aria-label="'+esc(desc)+'" tabindex="'+(!i&&!j?0:-1)+'" '+attr+'>'+(v===0?'0':'')+'</button></td>';
  }).join('');
  return '<tr data-flow-route="'+esc(r.id)+'" class="'+(marked===r.id?'marked':'')+'">'+cell(r.origin,'start')+cells+cell(r.destination,'end')+'</tr>';
 }).join('');
 $('heatmap').innerHTML=head+'<tbody>'+rows+'</tbody>';
 $('heatmap-scroll').scrollTop=0;
 const month=$('heatmap').querySelector('thead [data-time="'+s.time+'"]');
 if(month)$('heatmap-scroll').scrollLeft=Math.max(0,month.offsetLeft-$('heatmap-scroll').clientWidth/2);
}
function describe(r,t){
 const v=r.months.get(t)?.[s.metric];
 return pair(r)+' · '+date(t)+' · '+(v==null?'缺資料':fmt(v)+(s.metric==='flights'?' 架次':' 人次'));
}
function rowFor(el){return routes[page*size+el.closest('tr').sectionRowIndex]}
function bindHeat(){
 const table=$('heatmap');
 function show(e){
  const td=e.target.closest('td');if(!td)return;
  const r=rowFor(td),text=describe(r,+td.dataset.time);
  value('status',text);flow.highlight(r.id);
  if(e.type==='pointerover')tip(e,text);
 }
 table.onpointerover=table.onfocusin=show;
 table.onpointerleave=table.onfocusout=()=>{hide();hint();flow.highlight(null)};
 table.onclick=e=>{
  const td=e.target.closest('td'),end=e.target.closest('[data-end]');
  if(end){const side=end.dataset.end==='start'?'origin':'destination';expand(side,rowFor(end)[side]);return}
  if(!td)return;
  s.time=+td.dataset.time;s.yearly=false;updateTime();
 };
 table.onkeydown=e=>{
  const td=e.target.closest('td');if(!td)return;
  const moves={ArrowRight:[0,1],ArrowLeft:[0,-1],ArrowDown:[1,0],ArrowUp:[-1,0]};
  if(!moves[e.key])return;e.preventDefault();
  const [dy,dx]=moves[e.key],btn=table.rows[td.parentElement.rowIndex+dy]?.cells[td.cellIndex+dx]?.querySelector('button:not([data-end])');
  if(btn){e.target.tabIndex=-1;btn.tabIndex=0;btn.focus()}
 };
}

const svg=d3.select('#map'),layer=svg.append('g'),land=layer.append('g'),lines=layer.append('g'),markers=svg.append('g'),textLayer=svg.append('g');
let projection,path,width,height,transform=d3.zoomIdentity,mapIds=[],lastHover;
const zoom=d3.zoom().scaleExtent([1,MAX_MAP_ZOOM]).on('zoom',e=>{
 transform=e.transform;layer.attr('transform',transform);hide();drawPoints();
});
function resize(){
 if(s.analysis||!world)return;
 const rect=$('canvas').getBoundingClientRect();if(!rect.width||!rect.height)return;
 const center=projection?.invert(transform.invert([width/2,height/2])),old=projection?.scale();
 width=rect.width;height=rect.height;
 svg.attr('viewBox','0 0 '+width+' '+height);
 projection=worldProjection([[8,32],[width-8,height-32]]);
 path=d3.geoPath(projection);
 land.selectAll('path').data(world.features.filter(f=>f.properties.ADM0_A3!=='ATA')).join('path').attr('class','land').attr('d',path);
 if(center)centerOn(projection(center),Math.max(1,Math.min(MAX_MAP_ZOOM,transform.k*old/projection.scale())));
 drawLines();
}
function centerOn([x,y],k){svg.call(zoom.transform,d3.zoomIdentity.translate(width/2-k*x,height/2-k*y).scale(k))}
function coords(id){const a=airport(id);return [a.longitude,a.latitude]}
function fit(){
 if(!mapIds.length)return svg.call(zoom.transform,d3.zoomIdentity);
 const points=mapIds.map(id=>projection(coords(id)));
 const [x,x1]=d3.extent(points,p=>p[0]),[y,y1]=d3.extent(points,p=>p[1]);
 centerOn([(x+x1)/2,(y+y1)/2],Math.max(1,Math.min(12,(width-120)/Math.max(1,x1-x),(height-150)/Math.max(1,y1-y))));
}
function highlight(id,node){
 lines.selectAll('.line').classed('dim',r=>!!id&&(node?r.origin!==id&&r.destination!==id:r.id!==id))
  .classed('hot',r=>node?r.origin===id||r.destination===id:r.id===id);
}
function drawOverview(){
 value('count',fmt(groups.length)+' 條');
 const max=Math.max(1,...groups.map(r=>r.total.passengers||0));
 $('list').innerHTML=groups.map((r,i)=>'<button data-route="'+i+'" title="'+esc(pair(r))+'">'+esc(pair(r))+'<small>'+fmt(r.total.passengers)+' 人次 · '+[...r.sources].map(k=>sources[k]).join(' / ')+(located(r)?'':' · 未定位')+'</small><i style="width:'+100*r.total.passengers/max+'%"></i></button>').join('')||'<div id="emptylist">當期沒有符合的航線</div>';
 $('list').scrollTop=0;
 mapIds=[...new Set(groups.flatMap(r=>[r.origin,r.destination]))].filter(id=>hasLocation(airport(id)));
 const count=groups.filter(r=>!located(r)).length;
 value('mapnote',!groups.length?'當期無資料，請調整月份或篩選':(count?fmt(count)+' 條未定位，已計入清單與統計 · ':'')+'線寬代表'+(s.yearly?'全年':'當月')+'載客人次');
 lastHover=null;
 if(!projection)resize();else drawLines();
}
const located=r=>hasLocation(airport(r.origin))&&hasLocation(airport(r.destination));
function drawLines(){
 const links=groups.filter(located).map(r=>({...r,arc:flightPath(projection,coords(r.origin),coords(r.destination))}));
 const g=lines.selectAll('g').data(links,r=>r.id).join(enter=>{
  const item=enter.append('g');item.append('path').attr('class','line');item.append('path').attr('class','hit');return item;
 });
 lines.classed('dense',links.length>350);
 g.select('.line').attr('d',r=>r.arc).attr('stroke-width',r=>lineWidth(r.total.passengers)).attr('class','line');
 g.select('.hit').attr('d',r=>r.arc)
  .on('pointerenter',(_,r)=>highlight(r.id)).on('pointermove',(e,r)=>tip(e,pair(r)+'\n'+period()+' · '+fmt(r.total.passengers)+' 人次'))
  .on('pointerleave',()=>{hide();highlight(null)}).on('click',(e,r)=>enter(r.origin,r.destination));
 drawPoints();
}
function drawPoints(){
 if(!projection)return;
 const points=mapIds.map(id=>{
  const [x,y]=transform.apply(projection(coords(id)));
  return {id,name:airport(id).name_zh||airport(id).name_en||id,x,y,priority:id===s.origin||id===s.destination?2:0};
 }).filter(p=>p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height);
 function names(){
  const labels=placeLabels(points.map(p=>p.id===lastHover?{...p,priority:3}:p),{width,height,zoom:transform.k,top:85,bottom:70});
  textLayer.selectAll('text').data([...labels.values()],p=>p.id).join('text').attr('class','airport-label')
   .attr('x',d=>d.x).attr('y',d=>d.y).text(d=>d.text);
 }
 markers.selectAll('circle').data(points,p=>p.id).join('circle').attr('class','node')
  .attr('cx',p=>p.x).attr('cy',p=>p.y).attr('r',p=>p.priority?6:transform.k>=2?4.4:3.1).classed('active',p=>!!p.priority)
  .on('pointerenter',(e,p)=>{lastHover=p.id;names();highlight(p.id,true);tip(e,label(p.id)+' · 展開相關航線')})
  .on('pointerleave',()=>{lastHover=null;names();highlight(null);hide()})
  .on('click',(_,p)=>{s.directed=false;enter(p.id)});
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
  countries.onchange=()=>{s[side]='';Object.assign(s,setNetworkEndpoint(s,countryKey(side),countries.value));marked=null;recalc({locate:true})};
  nodes.onchange=()=>{Object.assign(s,setNetworkEndpoint(s,side,nodes.value));marked=null;recalc({locate:true})};
 }
 flow=new FlowstratesView({onOrigin:id=>expand('origin',id),onDestination:id=>expand('destination',id),onHover:ids=>flow.highlight(ids),lineWidth});
}
function details(){
 const r=routes[0];if(!r)return;
 const rows=carrierDetails(index,s,r);
 const carrier=rows.some(d=>d.carrier);
 const body=rows.map(v=>'<tr><td>'+esc(sources[v.source])+'</td><td>'+esc((code(v.from)||name(v.from))+' → '+(code(v.to)||name(v.to)))+'</td>'+(carrier?'<td>'+esc(airlines[v.carrier]||'—')+'</td>':'')+'<td>'+fmt(v.passengers)+'</td><td>'+fmt(v.flights)+'</td><td>'+(v.loadFactor==null?'—':v.loadFactor.toFixed(1)+'%')+'</td></tr>').join('');
 const current=r.months.get(s.time)?.passengers,previous=r.months.get(s.time-1)?.passengers;
 const change=!s.yearly&&current!=null&&previous>0?' · 較上月 '+((current/previous-1)*100).toFixed(1)+'%':'';
 $('detail').querySelector('div').innerHTML='<h2>'+esc(pair(r))+'</h2><p>'+period()+change+'</p><table><thead><tr><th>來源</th><th>方向</th>'+(carrier?'<th>航空公司</th>':'')+'<th>人次</th><th>班次</th><th>載客率</th></tr></thead><tbody>'+body+'</tbody></table>';
 $('detail').showModal();
}
function download(){
 const values=groups.map(r=>[period(),s.directed?'單向':'雙向',label(r.origin),label(r.destination),r.total.passengers,r.total.flights,r.total.seats,r.total.loadFactor?.toFixed(2),[...r.sources].map(k=>sources[k]).join('/')]);
 const csv=d3.csvFormatRows([['期間','方向','起點','終點','載客人次','飛行架次','座位數','載客率 (%)','來源'],...values]);
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));a.download='航線-'+period()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
let timeZoom=1;
function zoomTime(factor,clientX){
 const scroll=$('heatmap-scroll'),table=$('heatmap'),rect=scroll.getBoundingClientRect();
 const pointer=Math.max(66,Math.min(rect.width-66,(clientX??(rect.left+rect.width/2))-rect.left));
 const position=(scroll.scrollLeft+pointer-66)/Math.max(1,table.getBoundingClientRect().width-132);
 timeZoom=Math.max(1,Math.min(8,timeZoom*factor));
 table.style.setProperty('--time-width',timeZoom*100+'%');
 table.classList.toggle('time-zoomed',timeZoom>=3);
 scroll.scrollLeft=position*Math.max(1,table.getBoundingClientRect().width-132)+66-pointer;
 $('time-out').disabled=timeZoom===1;$('time-in').disabled=timeZoom===8;
 flow.schedule();
}
function events(){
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
 $('sort-by').onchange=e=>{s.sortBy=e.target.value;page=0;marked=null;updateTime()};
 $('sort-direction').onclick=()=>{s.sortDirection=s.sortDirection==='desc'?'asc':'desc';page=0;marked=null;updateTime()};
 setupPanes();bindHeat();
 svg.call(zoom).on('dblclick.zoom',null);
 new ResizeObserver(resize).observe($('canvas'));
 $('list').onclick=e=>{const b=e.target.closest('button');if(!b)return;const r=groups[b.dataset.route];enter(r.origin,r.destination)};
 $('list').onpointerover=e=>{const b=e.target.closest('button');if(b)highlight(groups[b.dataset.route].id)};
 $('list').onpointerleave=()=>highlight(null);
 $('collapse').onclick=()=>{const aside=document.querySelector('aside');aside.hidden=!aside.hidden;value('collapse',aside.hidden?'航線清單':'收合清單')};
 if(innerWidth<=700)$('collapse').click();
 $('world').onclick=()=>svg.call(zoom.transform,d3.zoomIdentity);
 $('asia').onclick=()=>centerOn(projection([122,25]),3);
 $('fit').onclick=fit;
 $('plus').onclick=()=>svg.call(zoom.scaleBy,1.5);
 $('minus').onclick=()=>svg.call(zoom.scaleBy,1/1.5);
 $('year').onchange=e=>{stop();s.time=+e.target.value*12+s.time%12;updateTime()};
 $('annual').onclick=()=>{stop();s.yearly=!s.yearly;updateTime()};
 $('months').onclick=e=>{const btn=e.target.closest('button');if(!btn)return;stop();s.yearly=false;s.time=Math.floor(s.time/12)*12+Number(btn.dataset.month);updateTime()};
 $('play').onclick=()=>{
  if(timer)return stop();
  s.yearly=false;value('play','Ⅱ');
  const times=index.monthsBySource[s.source];
  timer=setInterval(()=>{s.time=s.time>=times.at(-1)?times[0]:s.time+1;updateTime()},1350);
 };
 $('about').onclick=()=>document.querySelector('dialog').showModal();
 $('close').onclick=()=>document.querySelector('dialog').close();
 $('source').onchange=e=>{
  const {analysis,time,yearly}=s;
  Object.assign(s,defaults,{source:e.target.value,analysis,time,yearly});marked=null;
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
 document.onkeydown=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&s.analysis)$('back').click()};
 for(const id of ['filters','scope'])$(id).onclick=e=>{
  const key=e.target.dataset.clear;if(!key)return;
  Object.assign(s,setNetworkEndpoint(s,key,''));marked=null;recalc({locate:true});
 };
 $('reverse-od').onclick=()=>{
  Object.assign(s,exchangeNetwork(s));marked=null;recalc({locate:true});
 };
 for(const id of ['both','one'])$(id).onclick=()=>{s.directed=id==='one';marked=null;recalc()};
 for(const id of ['passengers','flights'])$(id).onclick=()=>{s.metric=id;updateTime()};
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
 index=networkIndex(data.data);s.time=defaultNetworkTime(index);
 options($('source'),Object.entries(sources),s.source);
 events();configure();recalc();$('loading').hidden=true;
}
start().catch(e=>{console.error(e);$('loading').hidden=false;value('loading','無法載入航線資料 · '+e.message)});
