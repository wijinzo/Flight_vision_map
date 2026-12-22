// All coordinates and spacing are in screen pixels, independent of map zoom.
export const LABEL_ZOOM=2;
const widths=new Map();
let context;
function measure(text){
 if(!context){
  context=document.createElement('canvas').getContext('2d');
  context.font='12px '+getComputedStyle(document.documentElement).fontFamily;
 }
 if(!widths.has(text))widths.set(text,Math.ceil(context.measureText(text).width));
 return widths.get(text);
}

export function placeLabels(points,{width,height,zoom,top=0,bottom=0},textWidth=measure){
 const visible=points.filter(p=>p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height);
 const occupied=visible.map(({x,y})=>[x-6,y-6,x+6,y+6]);
 const labels=new Map();
 const candidates=visible.filter(p=>p.priority||zoom>=LABEL_ZOOM)
  .sort((a,b)=>b.priority-a.priority);
 for(const {id,name,x,y,priority} of candidates){
  const full=name&&name!==id?name+' '+id:id;
  const choices=priority||zoom>=4?[full,name,id]:[name||id,id];
  search:for(const text of new Set(choices)){
   if(!text)continue;
   const w=textWidth(text),gap=priority?13:10;
   for(const [left,mid] of [[x+gap,y],[x-gap-w,y],[x-w/2,y-gap-9],[x-w/2,y+gap+9],
    [x+gap,y-17],[x-gap-w,y-17],[x+gap,y+17],[x-gap-w,y+17]]){
    const l=left-4,r=left+w+4,t=mid-10,b=mid+10;
    if(l<3||r>width-3||t<top||b>height-bottom)continue;
    if(occupied.some(([x0,y0,x1,y1])=>l<x1&&r>x0&&t<y1&&b>y0))continue;
    occupied.push([l,t,r,b]);
    labels.set(id,{id,text,x:left,y:mid+4,dx:left-x,dy:mid+4-y});
    break search;
   }
  }
 }
 return labels;
}
export const MAX_MAP_ZOOM=160;
