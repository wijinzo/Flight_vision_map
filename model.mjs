export const ORIGINS=['TPE','KHH','TSA','RMQ','HUN','TNN'];
export const COLORS={TPE:'#287ab7',KHH:'#cf7839',TSA:'#9270b7',RMQ:'#249b89',HUN:'#c96a8e',TNN:'#818d35'};
export const measures={passengers:{label:'載客人次',unit:'人次'},flights:{label:'飛行架次',unit:'架次'},seats:{label:'座位總數',unit:'位'},loadFactor:{label:'載客率',unit:'%'}};
export function typeRoute(row){return {...row,year:+row.year,month:+row.month,flights:+row.flights,seats:+row.seats,passengers:+row.passengers};}
export function typeAirport(row){return {...row,latitude:row.latitude===''?null:+row.latitude,longitude:row.longitude===''?null:+row.longitude,is_taiwan_airport:row.is_taiwan_airport==='true'};}
export function sumRows(rows){
 const sum={passengers:0,seats:0,flights:0};
 for(const r of rows){sum.passengers+=r.passengers;sum.seats+=r.seats;sum.flights+=r.flights;}
 sum.loadFactor=sum.seats?sum.passengers/sum.seats*100:null;return sum;
}
export function applyFilters(rows,state,airports,{allMonths=false}={}){
 const q=(state.search||'').trim().toLocaleLowerCase();
 return rows.filter(r=>{
  if(state.year!=null&&r.year!==state.year)return false;
  if(!allMonths&&state.period!=='year'&&r.month!==state.month)return false;
  if(state.origin!=='all'&&r.taiwan_airport_id!==state.origin)return false;
  if(state.overseas&&state.overseas!=='all'&&r.destination_airport_id!==state.overseas)return false;
  if(state.airline!=='all'&&r.airline_id!==state.airline)return false;
  if(state.category!=='all'&&r.route_category!==state.category)return false;
  if(state.analysisOpen&&['inbound','outbound'].includes(state.flowDirection)&&r.direction!==state.flowDirection)return false;
  if(q){const a=airports.get(r.destination_airport_id);const text=[r.destination_name_raw,r.destination_airport_id,a?.name_zh,a?.name_en,a?.country_region].join(' ').toLocaleLowerCase();if(!text.includes(q))return false;}
  return true;
 });
}
// The former source must not silently restrict the new source's connections.
export function withFlowDirection(state,direction){
 if(!['total','inbound','outbound'].includes(direction))throw new RangeError('未知 OD 方向');
 const next={...state,flowDirection:direction};
 if(direction!==state.flowDirection){
  if(direction==='inbound')next.origin='all';
  if(direction==='outbound')next.overseas='all';
 }
 return next;
}

// Each map offers alternative airports without its own selection hiding them.
export function flowEndpointOptions(rows,state,airports){
 const base={...state,year:null};
 const taiwan=applyFilters(rows,{...base,origin:'all'},airports,{allMonths:true});
 const overseas=applyFilters(rows,{...base,overseas:'all'},airports,{allMonths:true});
 return {taiwan:[...new Set(taiwan.map(r=>r.taiwan_airport_id))],overseas:[...new Set(overseas.map(r=>r.destination_airport_id))]};
}
export function groupRoutes(rows,airports){
 const grouped=new Map();
 for(const r of rows){const key=r.taiwan_airport_id+':'+r.destination_airport_id;if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(r);}
 return [...grouped].map(([id,rs])=>({id,origin:rs[0].taiwan_airport_id,destination:rs[0].destination_airport_id,rawName:rs[0].destination_name_raw,airport:airports.get(rs[0].destination_airport_id),category:rs[0].route_category,rows:rs,total:sumRows(rs),inbound:sumRows(rs.filter(r=>r.direction==='inbound')),outbound:sumRows(rs.filter(r=>r.direction==='outbound'))})).sort((a,b)=>b.total.passengers-a.total.passengers);
}
export function airlineGroups(rows,direction='total'){
 const grouped=new Map();
 for(const r of rows){if(direction!=='total'&&r.direction!==direction)continue;if(!grouped.has(r.airline_id))grouped.set(r.airline_id,[]);grouped.get(r.airline_id).push(r);}
 return [...grouped].map(([id,rs])=>({id,...sumRows(rs)}));
}
export function hasLocation(airport){return Number.isFinite(airport?.latitude)&&Number.isFinite(airport?.longitude);}
export function monthlyTotals(rows){return Array.from({length:12},(_,i)=>({month:i+1,...sumRows(rows.filter(r=>r.month===i+1))}));}

// The reference stays fixed across airport/company filters and all twelve months.
// Annual totals have their own explicitly labelled reference; no per-view rescaling.
export function widthReference(rows,period='month'){
 const totals=new Map();
 for(const r of rows){const key=[r.year,period==='year'?'year':r.month,r.taiwan_airport_id,r.destination_airport_id].join(':');totals.set(key,(totals.get(key)||0)+r.passengers);}
 return Math.max(1,...totals.values());
}
// Round examples down within the visible range without changing the width scale.
export function passengerLegend(maximum,months=1){
 if(!(maximum>0))return [];
 const cap=500000*months;
 if(maximum>=cap)return [10000*months,100000*months,cap];
 const step=10**Math.floor(Math.log10(maximum));
 const high=Math.floor(maximum/step)*step;
 const low=Math.max(1,Math.min(10**Math.floor(Math.log10(10000*months)),high<=2*step?step/10:step));
 const middle=Math.round(high/2/low)*low;
 return [...new Set([low,middle,high])].filter(n=>n>0);
}
export function passengerWidth(passengers,reference){
 return passengers>0 ? .8+11.2*Math.sqrt(Math.min(passengers/reference,1)) : 0;
}
export function previousMonthChange(rows,month){
 if(month===1)return null;
 const current=rows.filter(r=>r.month===month),previous=rows.filter(r=>r.month===month-1);
 // An absent record is not assumed to mean zero traffic.
 if(!current.length||!previous.length)return null;
 const before=sumRows(previous).passengers,after=sumRows(current).passengers;
 return {difference:after-before,percent:before?(after-before)/before*100:null};
}

// Analysis spans the complete dataset, independent of the map's year/month.
// An absent route-month is null; an explicit source zero remains zero.
export function routeHeatmap(rows,state,airports,metric='passengers'){
 if(!['passengers','flights'].includes(metric))throw new RangeError('未知熱圖指標');
 let first=Infinity,last=-Infinity;
 for(const r of rows){const n=r.year*12+r.month-1;first=Math.min(first,n);last=Math.max(last,n);}
 if(!rows.length){first=0;last=-1;}
 const months=Array.from({length:last-first+1},(_,i)=>{const n=first+i,year=Math.floor(n/12),month=n%12+1;return {year,month,key:`${year}-${month}`};});
 const filtered=applyFilters(rows,{...state,year:null},airports,{allMonths:true});
 const routes=groupRoutes(filtered,airports).sort((a,b)=>b.total[metric]-a.total[metric]||a.id.localeCompare(b.id));
 let max=0;
 for(const route of routes){
  const monthly=new Map();
  for(const r of route.rows){const key=`${r.year}-${r.month}`;monthly.set(key,(monthly.get(key)??0)+r[metric]);}
  route.cells=months.map(m=>{const value=monthly.get(m.key)??null;if(value!==null)max=Math.max(max,value);return {...m,value};});
 }
 return {months,routes,max,metric};
}

export function swapEndpoints(state){
 return {...state,flowDirection:state.flowDirection==='inbound'?'outbound':'inbound'};
}
export function expandEndpoint(state,key,id=state[key]){
 return {...state,[key]:id,[key==='origin'?'overseas':'origin']:'all',...(state.search?{search:''}:{})};
}

// Network records: reporting source, calendar month index, reporting airport,
// counterpart, inbound flag, source-qualified carrier, passengers, flights, seats, category.
export const sources={combined:'機場合併',TW:'台灣',KR:'韓國・仁川',US:'美國',DE:'德國',CO:'哥倫比亞',BR:'巴西',EU:'歐盟・26個申報國',AU:'澳洲・城市對'};
export function defaultNetworkTime(index){
 const coverage=Object.entries(index.tables).filter(([s,items])=>s!=='combined'&&s!=='AU'&&items.length)
  .map(([source,items])=>index.calendar?.[source].month??new Set(items.map(({row})=>row[1])));
 return index.months.findLast(t=>coverage.every(months=>months.has(t)))??index.months.at(-1);
}
export function networkIndex(data){
 const tables={combined:[]},owner=new Map(),pairs=new Map();
 const months=new Set();
 // Priority is explicit, independent of input order. Keep every carrier from the winning source.
 const priority=['TW','KR','US','DE','CO','BR','EU','AU'];
 const bySource=new Map(priority.map(source=>[source,[]]));
 for(const row of data)bySource.get(row[0])?.push(row);
 for(const source of priority){
  tables[source]=[];
  for(const row of bySource.get(source)){
   const [s,time,a,b,inbound]=row;
   months.add(time);
   const key=a<b?a+'|'+b:b+'|'+a;
   if(!pairs.has(key))pairs.set(key,[a,b]);
   const from=inbound?b:a, to=inbound?a:b;
   const item={row,key,from,to,ends:pairs.get(key)};
   tables[source].push(item);
   if(s==='AU')continue;
   const slot=time+'|'+from+'|'+to;
   if(s==='EU'&&(row[10]||[]).some(alias=>owner.has(alias)))continue;
   if(!owner.has(slot))owner.set(slot,s);
   if(owner.get(slot)===s)tables.combined.push(item);
  }
  bySource.delete(source);
 }
 const first=Math.min(...months),last=Math.max(...months);
 const timeline=Array.from({length:last-first+1},(_,i)=>first+i);
 const monthsBySource={combined:timeline},calendar={};
 for(const [source,items] of Object.entries(tables)){
  // Year buckets reference the same monthly lists, not copies of the records.
  const month=new Map(),year=new Map();
  calendar[source]={month,year};
  for(const item of items){
   const t=item.row[1];
   if(!month.has(t))month.set(t,[]);
   month.get(t).push(item);
  }
  const actual=timeline.filter(t=>month.has(t));
  for(const t of actual){
   const y=Math.floor(t/12);
   if(!year.has(y))year.set(y,[]);
   year.get(y).push(month.get(t));
  }
  if(source!=='combined'&&items.length)monthsBySource[source]=timeline.filter(t=>t>=actual[0]&&t<=actual.at(-1));
 }
 return {tables,months:timeline,monthsBySource,calendar};
}
function periodBuckets(index,state){
 const {source,time,span,yearly}=state;
 const calendar=index.calendar?.[source];
 if(!calendar)return [index.tables[source].filter(({row})=>inPeriod(row[1],state))];
 if(span)return index.monthsBySource[source].filter(t=>inPeriod(t,state)).map(t=>calendar.month.get(t)).filter(Boolean);
 if(yearly)return calendar.year.get(Math.floor(time/12))??[];
 return [calendar.month.get(time)??[]];
}
export function filterKey(s){
 return JSON.stringify([s.source,s.origin,s.destination,s.leftCountry,s.rightCountry,s.airline,s.category,s.directed,s.reversed,s.search,s.onlyPins?s.pins:null]);
}
export function periodKey(s){
 return s.span?'span:'+s.span.join(','):s.yearly?'year:'+Math.floor(s.time/12):'month:'+s.time;
}
export function cached(map,key,limit,compute){
 if(map.has(key))return map.get(key);
 const result=compute();
 if(map.size>=limit)map.delete(map.keys().next().value);
 map.set(key,result);
 return result;
}
export function networkTotal(items){
 if(!items.length)return {passengers:null,flights:null,seats:null,loadFactor:null};
 let passengers=0,knownPassengers=0,missingPassengers=0,flights=0,seats=0;
 for(const v of items){
  knownPassengers+=v.knownPassengers??v.passengers??0;
  missingPassengers+=v.missingPassengers??Number(v.passengers==null);
  passengers=passengers==null||v.passengers==null?null:passengers+v.passengers;
  flights=flights==null||v.flights==null?null:flights+v.flights;
  seats=seats==null||v.seats==null?null:seats+v.seats;
 }
 return {passengers,knownPassengers,missingPassengers,flights,seats,loadFactor:seats&&passengers!=null?100*passengers/seats:null};
}
export function annualSummaries(routes){
 const years=new Map();
 for(const route of routes)for(const [time,item] of route.months){
  const year=Math.floor(time/12);
  if(!years.has(year))years.set(year,{value:null,missing:0,months:new Set()});
  const total=years.get(year);
  total.months.add(time);
  if(item.passengers!=null||item.hasCount)total.value=(total.value??0)+(item.knownPassengers??item.passengers);
  total.missing+=item.missingPassengers??Number(item.passengers==null);
 }
 return years;
}
export function monthSummary(routes,time){
 const items=routes.map(r=>r.months.get(time)).filter(Boolean);
 const total=networkTotal(items);
 const known=items.some(v=>v.passengers!=null||v.hasCount);
 return {value:known?total.knownPassengers:null,missing:total.missingPassengers||0};
}
export function selectionIds(value){return Array.isArray(value)?value:value?[value]:[]}
export function selectionValue(ids){return ids.length>1?ids:ids[0]||''}
export function toggleMember(value,id){
 const ids=selectionIds(value);
 return selectionValue(ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]);
}
export function queryNetwork(index,state,airports){
 const {source,origin,destination,leftCountry,rightCountry,directed,search,airline,category}=state;
 const selected=value=>Array.isArray(value)?new Set(value):value;
 const left=selected(origin),right=selected(destination);
 const matches=(id,airport,country)=>(!airport||(airport instanceof Set?airport.has(id):id===airport))&&(!country||airports.get(id)?.country_region===country);
 const fits=(a,b)=>matches(a,left,leftCountry)&&matches(b,right,rightCountry);
 const q=search?.trim().toLowerCase(),found=new Set();
 if(q)for(const [id,a] of airports)if(a.search.includes(q))found.add(id);
 const routes=new Map(),pins=state.onlyPins?new Set(state.pins):null;
 for(const {row,key,from,to,ends} of index.tables[source]){
  const [s,time,,, ,carrier,p,f,seats,cross]=row;
  if(pins&&!pins.has(directed?from+'>'+to:key))continue;
  if(airline&&carrier!==airline||category&&Number(category)!==cross)continue;
  if(q&&!found.has(from)&&!found.has(to))continue;
  let [a,b]=source==='combined'?ends:[row[2],row[3]];
  if(directed){a=from;b=to}
  else if(state.reversed)[a,b]=[b,a];
  if(!fits(a,b)){
   if(directed||!fits(b,a))continue;
   [a,b]=[b,a];
  }
  const id=directed?from+'>'+to:key;
  let r=routes.get(id);
  if(!r){
   r={id,origin:a,destination:b,months:new Map(),sources:new Set()};
   routes.set(id,r);
  }
  r.sources.add(s);
  let v=r.months.get(time);
  if(!v){v={passengers:0,knownPassengers:0,missingPassengers:0,flights:0,seats:0,sources:new Set()};r.months.set(time,v)}
  v.sources.add(s);
  if(p!=null)v.hasCount=true;v.knownPassengers+=p??0;v.missingPassengers+=Number(p==null);
  v.passengers=v.passengers==null||p==null?null:v.passengers+p;
  v.flights=v.flights===null||f===null?null:v.flights+f;
  v.seats=v.seats===null||seats===null?null:v.seats+seats;
 }
 const result=[...routes.values()];
 for(const r of result)r.total=networkTotal([...r.months.values()]);
 return result.sort((a,b)=>b.total.passengers-a.total.passengers);
}
export function networkPeriod(routes,time,yearly=false,span=null){
 const groups=[];
 for(const r of routes){
  const periods=periodItems(r,{time,yearly,span});
  if(!periods.length)continue;
  const total=networkTotal(periods);
  groups.push({...r,total,sources:new Set(periods.flatMap(v=>[...v.sources]))});
 }
 return groups.sort((a,b)=>b.total.passengers-a.total.passengers);
}
function meanMonthly(r){
 const items=[...r.months.values()].filter(v=>v.passengers!=null);
 return items.length?items.reduce((n,v)=>n+v.passengers,0)/items.length:null;
}
export function sortNetworkRoutes(routes,state,airports,currentTotals){
 const {sortBy='flow',sortDirection='desc',time,yearly=false}=state;
 const direction=sortDirection==='asc'?1:-1;
 const collator=new Intl.Collator('zh-Hant',{numeric:true,sensitivity:'base'});
 const name=id=>airports.get(id)?.name_zh||airports.get(id)?.name_en||id;
 const reference=sortBy==='similarity'?routes.find(r=>r.id===state.reference):null;
 const values=new Map(routes.map(r=>[r,sortBy==='similarity'?similarity(r,reference,state.span):
  sortBy==='variation'?variation(r,state.span):sortBy==='annualGrowth'||sortBy==='monthlyGrowth'?growth(r,time,sortBy==='annualGrowth'?12:1):
  sortBy==='average'?meanMonthly(r):sortBy==='origin'||sortBy==='destination'?name(r[sortBy]):
  currentTotals?currentTotals.get(r.id)?.passengers:networkTotal(periodItems(r,state)).passengers]));
 return [...routes].sort((a,b)=>{
  if(reference&&a!==b&&(a===reference||b===reference))return a===reference?-1:1;
  const x=values.get(a),y=values.get(b);
  // Missing values remain last in either direction; explicit zero is sortable.
  if(x==null||y==null){if(x!==y)return x==null?1:-1}
  else {const order=typeof x==='string'?collator.compare(x,y):x-y;if(order)return direction*order}
  return collator.compare(name(a.origin),name(b.origin))||collator.compare(name(a.destination),name(b.destination))||a.id.localeCompare(b.id);
 });
}
export function exchangeNetwork(s){
 return {...s,origin:s.destination,destination:s.origin,leftCountry:s.rightCountry,rightCountry:s.leftCountry,reversed:!s.reversed};
}
export function selectNetworkAirport(s,side,id){
 return {...s,origin:'',destination:'',leftCountry:'',rightCountry:'',search:'',[side]:id};
}
export function setNetworkEndpoint(s,key,value){
 const next={...s,[key]:value};
 if(!next.origin&&!next.destination&&!next.leftCountry&&!next.rightCountry)next.reversed=false;
 return next;
}
export function toggleNetworkAirport(s,side,id){
 if(s[side]!==id)return setNetworkEndpoint(s,side,id);
 const other=side==='origin'?'destination':'origin';
 return {...s,[other]:'',[other==='origin'?'leftCountry':'rightCountry']:'',search:''};
}

export function carrierDetails(index,s,route){
 const carriers=new Map();
 for(const items of periodBuckets(index,s))for(const {row,from,to} of items){
  const [source,time,,,,carrier,passengers,flights,seats,cross]=row;
  if(s.airline&&s.airline!==carrier||s.category&&Number(s.category)!==cross)continue;
  const forward=route.origin===from&&route.destination===to;
  if(!forward&&(route.origin!==to||route.destination!==from||s.directed))continue;
  const key=source+'|'+carrier+'|'+from;
  if(!carriers.has(key))carriers.set(key,{carrier,source,from,to,items:[]});
  carriers.get(key).items.push({passengers,flights,seats});
 }
 return [...carriers.values()].map(c=>({...c,...networkTotal(c.items)})).sort((a,b)=>b.passengers-a.passengers);
}

// Count only complete months. Missing observations are not zero traffic.
export function comparePeriods(route,{base,target,average},metric='passengers'){
 function measure([start,end]){
  const months=end-start+1;
  let sum=0,count=0,missing=0;
  for(let t=start;t<=end;t++){
   const item=route.months.get(t);
   if(!item)continue;
   if(item[metric]==null){missing++;continue}
   sum+=item[metric];count++;
  }
  const value=count===months?(average?sum/months:sum):null;
  return {value,months,count,missing};
 }
 const a=measure(base),b=measure(target);
 const ratio=a.value>0&&b.value!=null?100*b.value/a.value:null;
 return {base:a,target:b,ratio};
}
export function growth(route,time,lag,metric='passengers'){
 const now=route.months.get(time)?.[metric],then=route.months.get(time-lag)?.[metric];
 return now!=null&&then>0?100*(now/then-1):null;
}
export function routeKey(a,b){return a<b?a+'|'+b:b+'|'+a}
// Map drill-down uses ordinary endpoint filters. Only the comparison controls own pins.
export function exploreEndpoints(origin='',destination='',leftCountry='',rightCountry=''){
 return {analysis:true,onlyPins:false,origin,destination,leftCountry,rightCountry,search:''};
}
export function exploreRegion(from,to,lookup,locations,airports){
 const result=exploreEndpoints();
 for(const [key,side,country] of [[from,'origin','leftCountry'],[to,'destination','rightCountry']]){
  if(!key)continue;
  const ids=locations.filter(id=>lookup.get(id)===key);
  const region=airports.get(ids[0])?.country_region;
  if(key.startsWith('country:')&&region)result[country]=region;
  else result[side]=selectionValue(ids);
 }
 return result;
}
export function openFavorite(state,items,compare){
 const {source,id}=items[0],directed=id.includes('>');
 const common={source,directed,time:state.time,span:source===state.source?state.span:null,yearly:state.yearly};
 if(compare)return {...common,analysis:true,pins:items.map(x=>x.id),onlyPins:true};
 const [a,b]=id.split(directed?'>':'|');
 return {...common,...exploreEndpoints(a,b)};
}
export function mapRoutes(groups,{top,min}){
 const rows=groups.filter(r=>!min||r.total.passengers>=min);
 return top?rows.filter(r=>r.total.passengers!=null).sort((a,b)=>b.total.passengers-a.total.passengers).slice(0,top):rows;
}
// Representatives stay fixed when the month or filters change.
export function geographicIndex(airports){
 const countries=new Map(),near=new Map(),anchors=new Map();
 for(const [id,a] of [...airports].sort(([a],[b])=>a.localeCompare(b))){
  if(!hasLocation(a))continue;
  const c=a.country_region||id;
  countries.set(id,'country:'+c);
  if(!anchors.has(c))anchors.set(c,[]);
  const list=anchors.get(c);
  const anchor=list.find(b=>{
   const rad=Math.PI/180;
   const h=Math.sin((a.latitude-b.latitude)*rad/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((a.longitude-b.longitude)*rad/2)**2;
   return h<=Math.sin(60/12742)**2;
  });
  if(!anchor)list.push({...a,id});
  near.set(id,'near:'+(anchor?.id??id));
 }
 return {country:countries,near};
}
// Use the full history, including routes absent in the selected month.
export function trendRoutes(routes,lookup,from,to,directed){
 const group=id=>lookup?lookup.get(id):id;
 return routes.filter(r=>{
  const a=group(r.origin),b=group(r.destination);
  if(!to)return a===from||b===from;
  return (a===from&&b===to)||(!directed&&b===from&&a===to);
 });
}
export function aggregateMap(rows,lookup,directed){
 const nodes=new Map(),links=new Map();
 for(const row of rows){
  let a=lookup.get(row.origin),b=lookup.get(row.destination);
  if(!a||!b)continue;
  for(const [id,end] of [[a,row.origin],[b,row.destination]]){
   if(!nodes.has(id))nodes.set(id,{ids:new Set(),inside:[]});
   nodes.get(id).ids.add(end);
  }
  if(a===b){nodes.get(a).inside.push(row);continue}
  if(!directed&&a>b)[a,b]=[b,a];
  const id=JSON.stringify([a,b]);
  if(!links.has(id))links.set(id,{id,origin:a,destination:b,members:[]});
  links.get(id).members.push(row);
 }
 for(const link of links.values())link.total=networkTotal(link.members.map(r=>r.total));
 return {nodes,links:[...links.values()]};
}

export function inPeriod(t,{time,yearly,span}){
 return span?t>=span[0]&&t<=span[1]:yearly?Math.floor(t/12)===Math.floor(time/12):t===time;
}
function periodItems(r,state){
 if(!state.yearly&&!state.span)return [r.months.get(state.time)].filter(Boolean);
 const first=Math.floor(state.time/12)*12;
 const [start,end]=state.span??[first,first+11];
 const items=[];
 if(end-start+1>r.months.size){
  for(const [t,v] of r.months)if(t>=start&&t<=end)items.push(v);
 }else{
  for(let t=start;t<=end;t++)if(r.months.has(t))items.push(r.months.get(t));
 }
 return items;
}
// Pearson correlation on shared observed months. Missing months never become zero.
export function similarity(a,b,span=null){
 if(!a||!b)return null;
 let n=0,x=0,y=0,xx=0,yy=0,xy=0;
 for(const [t,v] of a.months){
  if(span&&!inPeriod(t,{span}))continue;
  const p=v.passengers,q=b.months.get(t)?.passengers;
  if(p==null||q==null)continue;
  n++;x+=p;y+=q;xx+=p*p;yy+=q*q;xy+=p*q;
 }
 const vx=n*xx-x*x,vy=n*yy-y*y;
 if(n<3||vx<=0||vy<=0)return null;
 return Math.max(-1,Math.min(1,(n*xy-x*y)/Math.sqrt(vx*vy)));
}
export function variation(r,span){
 const values=[...r.months].filter(([t,v])=>v.passengers!=null&&(!span||inPeriod(t,{span}))).map(([,v])=>v.passengers);
 if(values.length<2)return null;
 const mean=values.reduce((sum,p)=>sum+p,0)/values.length;
 return mean>0?Math.sqrt(values.reduce((sum,p)=>sum+(p-mean)**2,0)/values.length)/mean:null;
}
// Each menu ignores its own selection and honors the other filters.
export function linkedOptions(index,state,airports){
 const {source,category,airline,leftCountry,rightCountry,directed,onlyPins}=state;
 const pins=new Set(state.pins),left=new Set(selectionIds(state.origin)),right=new Set(selectionIds(state.destination));
 const origin=new Map(),destination=new Map(),carriers=new Map(),categories=new Set();
 const countries={origin:new Set(),destination:new Set()};
 const q=state.search?.trim().toLowerCase(),found=new Set();
 if(q)for(const [id,a] of airports)if(a.search.includes(q))found.add(id);
 function add(map,id,key){
  if(!map.has(id))map.set(id,new Set());
  map.get(id).add(key);
 }
 function sideOptions(a,b,id,cross,carrier){
  const ac=airports.get(a)?.country_region,bc=airports.get(b)?.country_region;
  const l=(!leftCountry||ac===leftCountry)&&(!left.size||left.has(a));
  const r=(!rightCountry||bc===rightCountry)&&(!right.size||right.has(b));
  const categoryOK=!category||Number(category)===cross;
  const airlineOK=!airline||carrier===airline;
  if(l&&r){
   if(categoryOK&&carrier)add(carriers,carrier,id);
   if(airlineOK)categories.add(cross);
  }
  if(!categoryOK||!airlineOK)return;
  if(r){countries.origin.add(ac);if(!leftCountry||leftCountry===ac)add(origin,a,id)}
  if(l){countries.destination.add(bc);if(!rightCountry||rightCountry===bc)add(destination,b,id)}
 }
 const buckets=state.analysis&&!state.activeOnly?[index.tables[source]]:periodBuckets(index,state);
 for(const items of buckets)for(const {row,key,from,to} of items){
  if(q&&!found.has(from)&&!found.has(to))continue;
  const id=directed?from+'>'+to:key;
  if(onlyPins&&!pins.has(id))continue;
  sideOptions(from,to,id,row[9],row[5]);
  if(!directed)sideOptions(to,from,id,row[9],row[5]);
 }
 for(const map of [origin,destination,carriers])for(const [id,set] of map)map.set(id,set.size);
 return {origin,destination,carriers,countries,categories};
}
