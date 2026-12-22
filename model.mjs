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
  .map(([,items])=>new Set(items.map(({row})=>row[1])));
 return index.months.findLast(t=>coverage.every(months=>months.has(t)))??index.months.at(-1);
}
export function networkIndex(data){
 const tables={combined:[]},owner=new Map(),pairs=new Map();
 const months=new Set();
 // Priority is explicit, independent of input order. Keep every carrier from the winning source.
 for(const source of ['TW','KR','US','DE','CO','BR','EU','AU']){
  tables[source]=[];
  for(const row of data){
   const [s,time,a,b,inbound]=row;
   if(s!==source)continue;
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
 }
 const first=Math.min(...months),last=Math.max(...months);
 const timeline=Array.from({length:last-first+1},(_,i)=>first+i);
 const monthsBySource={combined:timeline};
 for(const [source,items] of Object.entries(tables)){
  if(source==='combined'||!items.length)continue;
  let start=Infinity,end=-Infinity;
  for(const {row} of items){start=Math.min(start,row[1]);end=Math.max(end,row[1])}
  monthsBySource[source]=timeline.filter(t=>t>=start&&t<=end);
 }
 return {tables,months:timeline,monthsBySource};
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
export function queryNetwork(index,state,airports){
 const {source,origin,destination,leftCountry,rightCountry,directed,search,airline,category}=state;
 const matches=(id,airport,country)=>(!airport||id===airport)&&(!country||airports.get(id)?.country_region===country);
 const fits=(a,b)=>matches(a,origin,leftCountry)&&matches(b,destination,rightCountry);
 const q=search?.trim().toLowerCase(),found=new Set();
 if(q)for(const [id,a] of airports)if(a.search.includes(q))found.add(id);
 const routes=new Map();
 for(const {row,key,from,to,ends} of index.tables[source]){
  const [s,time,,, ,carrier,p,f,seats,cross]=row;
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
  v.knownPassengers+=p??0;v.missingPassengers+=Number(p==null);
  v.passengers=v.passengers==null||p==null?null:v.passengers+p;
  v.flights=v.flights===null||f===null?null:v.flights+f;
  v.seats=v.seats===null||seats===null?null:v.seats+seats;
 }
 const result=[...routes.values()];
 for(const r of result)r.total=networkTotal([...r.months.values()]);
 return result.sort((a,b)=>b.total.passengers-a.total.passengers);
}
export function networkPeriod(routes,time,yearly=false){
 const groups=[];
 for(const r of routes){
  const periods=yearly?[...r.months].filter(([t])=>Math.floor(t/12)===Math.floor(time/12)).map(([,v])=>v):[r.months.get(time)].filter(Boolean);
  if(!periods.length)continue;
  const total=networkTotal(periods);
  groups.push({...r,total,sources:new Set(periods.flatMap(v=>[...v.sources]))});
 }
 return groups.sort((a,b)=>b.total.passengers-a.total.passengers);
}
export function sortNetworkRoutes(routes,state,airports){
 const {sortBy='flow',sortDirection='desc',time,yearly=false}=state;
 const direction=sortDirection==='asc'?1:-1;
 const collator=new Intl.Collator('zh-Hant',{numeric:true,sensitivity:'base'});
 const name=id=>airports.get(id)?.name_zh||airports.get(id)?.name_en||id;
 const values=new Map(routes.map(r=>[r,sortBy==='origin'||sortBy==='destination'?name(r[sortBy]):
  networkTotal(yearly?[...r.months].filter(([t])=>Math.floor(t/12)===Math.floor(time/12)).map(([,v])=>v):[r.months.get(time)].filter(Boolean)).passengers]));
 return [...routes].sort((a,b)=>{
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
 for(const {row,from,to} of index.tables[s.source]){
  const [source,time,,,,carrier,passengers,flights,seats,cross]=row;
  if(s.yearly?Math.floor(time/12)!==Math.floor(s.time/12):time!==s.time)continue;
  if(s.airline&&s.airline!==carrier||s.category&&Number(s.category)!==cross)continue;
  const forward=route.origin===from&&route.destination===to;
  if(!forward&&(route.origin!==to||route.destination!==from||s.directed))continue;
  const key=source+'|'+carrier+'|'+from;
  if(!carriers.has(key))carriers.set(key,{carrier,source,from,to,items:[]});
  carriers.get(key).items.push({passengers,flights,seats});
 }
 return [...carriers.values()].map(c=>({...c,...networkTotal(c.items)})).sort((a,b)=>b.passengers-a.passengers);
}
