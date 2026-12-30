import {MAX_MAP_ZOOM,placeLabels} from './airport-labels.mjs';
import {hasLocation} from './model.mjs';
import {worldProjection} from './map-geometry.mjs';

// Both maps share the app's filtered model; each keeps its own geographic view.
export class FlowstratesView {
 constructor({onOrigin,onDestination,onHover,lineWidth}){
  Object.assign(this,{onOrigin,onDestination,onHover,lineWidth});
  this.maps={};this.hoverIds=new Set();
  for(const side of ['origin','destination']){
   const svg=d3.select(`#flow-${side}-map`),layer=svg.append('g');
   // Zoom geography only. Airport markers, labels and focus rings use screen pixels.
   const map={side,svg,layer,land:layer.append('g'),points:svg.append('g').attr('class','flow-markers'),transform:d3.zoomIdentity};
   map.zoom=d3.zoom().scaleExtent([.7,MAX_MAP_ZOOM]).on('zoom',e=>{
    map.transform=e.transform;layer.attr('transform',e.transform);this.renderPoints(map);this.schedule();
   });
   svg.call(map.zoom).on('dblclick.zoom',null);this.maps[side]=map;
  }
  document.querySelectorAll('[data-flow-map]').forEach(b=>b.onclick=()=>{
   const map=this.maps[b.dataset.flowMap],action=b.dataset.mapAction;
   if(action==='in'||action==='out')map.svg.call(map.zoom.scaleBy,action==='in'?1.4:1/1.4);
   else if(action==='asia'){
    const p=map.projection([122,24]),k=2.7;
    map.svg.call(map.zoom.transform,d3.zoomIdentity.translate(map.width/2-k*p[0],map.height/2-k*p[1]).scale(k));
   }else map.svg.call(map.zoom.transform,d3.zoomIdentity);
  });
  this.observer=new ResizeObserver(()=>this.resize());
  this.observer.observe(document.querySelector('#flow-stage'));
  document.querySelector('#heatmap-scroll').addEventListener('scroll',()=>this.schedule());
 }
 update({data,groups,state,airports,world,endpoints}){
  for(const map of Object.values(this.maps)){
   if(!endpoints[map.side].includes(map.focusId))map.focusId=null;
   map.hoverId=null;
  }
  this.routeMap=new Map(data.routes.map(r=>[r.id,r]));
  this.related={origin:d3.group(data.routes,r=>r.origin),destination:d3.group(data.routes,r=>r.destination)};
  this.hoverIds.clear();this.data=data;this.groups=new Map(groups.map(g=>[g.id,g]));this.state=state;this.airports=airports;this.world=world;this.endpoints=endpoints;
  if(!this.maps.origin.projection)this.resize();
  else for(const map of Object.values(this.maps))this.renderPoints(map);
  this.schedule();
 }
 resize(){
  if(!this.world||document.querySelector('#analysis-panel').hidden)return;
  for(const map of Object.values(this.maps)){
   const rect=map.svg.node().getBoundingClientRect();if(rect.width<1||rect.height<1)continue;
   const old=map.projection,center=old?.invert(map.transform.invert([map.width/2,map.height/2]));
   const oldScale=old?.scale();
   map.width=rect.width;map.height=rect.height;map.svg.attr('viewBox',`0 0 ${rect.width} ${rect.height}`);
   map.projection=worldProjection([[14,80],[rect.width-14,rect.height-65]]);
   const path=d3.geoPath(map.projection);
   map.land.selectAll('path').data(this.world.features.filter(f=>f.properties.ADM0_A3!=='ATA')).join('path').attr('class','land').attr('d',path);
   if(center){
    const k=Math.max(.7,Math.min(MAX_MAP_ZOOM,map.transform.k*oldScale/map.projection.scale())),p=map.projection(center);
    map.svg.call(map.zoom.transform,d3.zoomIdentity.translate(rect.width/2-k*p[0],rect.height/2-k*p[1]).scale(k));
   }else this.renderPoints(map);
  }
  this.schedule();
 }
 locateSelection(){
  this.resize();
  for(const map of Object.values(this.maps))this.locateMap(map);
 }
 locateMap(map){
   const airport=this.airports.get(map.side==='origin'?this.state.origin:this.state.destination);
   if(!map.projection)return;
   const country=this.state[map.side==='origin'?'leftCountry':'rightCountry'];
   const opposite=this.state[map.side==='origin'?'destination':'origin'];
   const oppositeCountry=this.state[map.side==='origin'?'rightCountry':'leftCountry'];
   const nodes=hasLocation(airport)?[airport]:this.state[map.side]||country||opposite||oppositeCountry?this.endpoints[map.side].map(id=>this.airports.get(id)).filter(hasLocation):[];
   if(!nodes.length){map.svg.interrupt().call(map.zoom.transform,d3.zoomIdentity);return;}
   const points=nodes.map(a=>map.projection([a.longitude,a.latitude]));
   const [x0,x1]=d3.extent(points,p=>p[0]),[y0,y1]=d3.extent(points,p=>p[1]);
   const x=(x0+x1)/2,y=(y0+y1)/2;
   const k=nodes.length===1?6:Math.max(1,Math.min(36,(map.width-64)/Math.max(1,x1-x0),(map.height-165)/Math.max(1,y1-y0)));
   const target=d3.zoomIdentity.translate(map.width/2-k*x,map.height/2-k*y).scale(k);
   map.svg.interrupt();
   const view=matchMedia('(prefers-reduced-motion: reduce)').matches?map.svg:map.svg.transition().duration(550);
   view.call(map.zoom.transform,target);
 }
 renderPoints(map){
  if(!this.data||!map.projection)return;
  const routes=this.data.routes;
  const ids=this.endpoints[map.side];
  const nodes=ids.map(id=>this.airports.get(id)).filter(hasLocation);
  const focused=this.focusedIds(),hovered=[...focused].map(id=>this.routeMap.get(id)).filter(Boolean);
  const selection=this.state[map.side];
  const selected=new Set([selection].flat());
  const pair=this.state.origin&&this.state.destination;
  // Keep the active hit target on top without reparenting it during focus.
  if(pair)nodes.sort((a,b)=>Number(selected.has(a.airport_id))-Number(selected.has(b.airport_id)));
  const related=new Set(hovered.map(r=>r[map.side]));
  const isRelated=a=>related.has(a.airport_id);
  const relatedRoutes=a=>(this.related[map.side].get(a.airport_id)||[]).map(r=>r.id);
  const joined=map.points.selectAll('g.flow-airport').data(nodes,a=>a.airport_id).join(enter=>{
   const g=enter.append('g').attr('class','flow-airport').attr('role','button').attr('tabindex',0);
   g.append('circle').attr('class','expand-ring');g.append('circle').attr('class','flow-airport-hit');g.append('circle').attr('class','flow-airport-dot');
   g.append('text').attr('class','flow-airport-label');return g;
  },update=>update,exit=>exit.on('blur',null).on('pointerleave',null).remove());
  const positions=new Map(nodes.map(a=>[a,map.transform.apply(map.projection([a.longitude,a.latitude]))]));
  joined.attr('transform',a=>`translate(${positions.get(a)})`)
   .attr('aria-label',a=>`${a.name_zh} ${a.airport_id}，${selected.has(a.airport_id)?'已選取':map.side==='origin'?'選取起點':'選取終點'}`)
   .attr('aria-pressed',a=>selected.has(a.airport_id))
   .on('click',(e,a)=>{e.stopPropagation();this.activate(map,a,e.ctrlKey||e.metaKey);})
   .on('keydown',(e,a)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();this.activate(map,a,e.ctrlKey||e.metaKey);}})
   .on('pointerenter',(_,a)=>{map.hoverId=a.airport_id;this.onHover(relatedRoutes(a));})
   .on('pointerleave',()=>{map.hoverId=null;this.onHover(null);})
   .on('focus',(_,a)=>{map.focusId=a.airport_id;this.onHover(relatedRoutes(a));})
   .on('blur',()=>{map.focusId=null;this.onHover(null);});
  joined.classed('expandable',a=>!Array.isArray(selection)&&selected.has(a.airport_id));
  joined.filter('.expandable').attr('aria-label',a=>a.name_zh+' '+a.airport_id+'，'+(map.side==='origin'?'查看所有終點':'查看所有起點'));
  joined.select('.expand-ring').attr('r',11);
  joined.select('.flow-airport-hit').attr('r',a=>(selection===a.airport_id?24:10)).attr('fill','transparent');
  joined.select('.flow-airport-dot').attr('r',a=>{
   const active=selected.has(a.airport_id)||isRelated(a);
   return (active?6:3.5);
  }).attr('fill',a=>selected.has(a.airport_id)?'#e76c36':'#236b85')
   .attr('stroke','#fff').attr('stroke-width',1.5);
  const labels=placeLabels(nodes.map(a=>{
   const id=a.airport_id,[x,y]=positions.get(a);
   const priority=id===map.hoverId?4:selected.has(id)||id===map.focusId?3:focused.size===1&&isRelated(a)?2:0;
   return {id,name:a.name_zh,x,y,priority};
  }),{width:map.width,height:map.height,zoom:map.transform.k,top:70,bottom:58});
  joined.select('text').attr('font-size',12).attr('stroke-width',3)
   .attr('x',a=>labels.get(a.airport_id)?.dx??0).attr('y',a=>labels.get(a.airport_id)?.dy??0)
   .text(a=>labels.get(a.airport_id)?.text??'');
 }
 resetOpposite(key){
  const other=this.maps[key==='origin'?'destination':'origin'];
  this.locateMap(other);
 }
 activate(map,a,multi){
  if(map.side==='origin')this.onOrigin(a.airport_id,multi);
  else this.onDestination(a.airport_id,multi);
 }
 focusedIds(){return this.hoverIds.size?this.hoverIds:new Set(this.state?.analysisRoute?[this.state.analysisRoute]:[]);}
 highlight(ids){
  if(typeof ids==='string'&&this.hoverIds.size===1&&this.hoverIds.has(ids))return;
  this.hoverIds=new Set(Array.isArray(ids)?ids:ids?[ids]:[]);
  for(const map of Object.values(this.maps))this.renderPoints(map);
  const focus=this.focusedIds();
  document.querySelectorAll('#heatmap tbody tr').forEach(row=>{
   row.classList.toggle('flow-row-focus',focus.has(row.dataset.flowRoute));
   row.classList.toggle('flow-row-muted',focus.size>0&&!focus.has(row.dataset.flowRoute));
  });
  this.schedule();
 }
 schedule(){
  if(this.frame)cancelAnimationFrame(this.frame);
  this.frame=requestAnimationFrame(()=>{this.frame=null;this.renderConnections();});
 }
 airportPosition(map,id,stage){
  const a=this.airports.get(id);if(!hasLocation(a)||!map.projection)return null;
  const point=map.transform.apply(map.projection([a.longitude,a.latitude])),rect=map.svg.node().getBoundingClientRect();
  if(point[0]<0||point[0]>rect.width||point[1]<62||point[1]>rect.height-48)return null;
  return [rect.left-stage.left+point[0],rect.top-stage.top+point[1]];
 }
 renderConnections(){
  if(!this.data||document.querySelector('#analysis-panel').hidden)return;
  const stage=document.querySelector('#flow-stage').getBoundingClientRect(),scroll=document.querySelector('#heatmap-scroll').getBoundingClientRect();
  const pane=document.querySelector('#flow-time-pane').getBoundingClientRect(),head=document.querySelector('#heatmap thead').getBoundingClientRect();
  const focus=this.focusedIds();
  const routes=this.routeMap,links=[];
  document.querySelectorAll('#heatmap tbody tr').forEach(row=>{
   const rect=row.getBoundingClientRect(),y=rect.top+rect.height/2;
   if(y<Math.max(scroll.top,head.bottom)||y>scroll.bottom)return;
   const route=routes.get(row.dataset.flowRoute);if(!route)return;
   const value=this.groups.get(route.id)?.total.passengers;
   for(const side of ['origin','destination']){
    const point=this.airportPosition(this.maps[side],route[side],stage);if(!point)continue;
    const edge=this.maps[side].svg.node().getBoundingClientRect().left<pane.left?pane.left-stage.left:pane.right-stage.left;
    const targetY=y-stage.top,mid=(point[0]+edge)/2;
    links.push({id:route.id+side,route,current:value!=null,width:value==null?1:this.lineWidth(value),focused:focus.has(route.id),
     d:`M${point[0]},${point[1]} C${mid},${point[1]} ${mid},${targetY} ${edge},${targetY}`});
   }
  });
  links.sort((a,b)=>Number(a.focused)-Number(b.focused));
  d3.select('#flow-connectors').attr('viewBox',`0 0 ${stage.width} ${stage.height}`).selectAll('path').data(links,d=>d.id).join('path')
   .attr('data-route',d=>d.route.id).attr('d',d=>d.d).attr('fill','none').attr('stroke',d=>d.focused?'#d75b29':'#227398')
   .attr('stroke-width',d=>d.width).attr('stroke-dasharray',d=>d.current?null:'4 3')
   .attr('stroke-opacity',d=>focus.size?(d.focused?.9:.035):.2);
 }
}
