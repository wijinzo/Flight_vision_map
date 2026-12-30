import {comparePeriods} from './model.mjs';

const $=id=>document.getElementById(id);
const year=t=>Math.floor(t/12);
const date=t=>year(t)+'/'+String(t%12+1).padStart(2,'0');
const spanText=([a,b])=>a===b?date(a):a%12===0&&b===a+11?year(a)+' 年':date(a)+'–'+date(b);
const duration=([a,b])=>b-a+1;
const amount=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});
const percent=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:1});
function fieldText(item){
 if(item.value!=null)return amount.format(item.value);
 if(!item.count&&!item.missing)return '無紀錄';
 if(item.missing)return '有缺值';
 return item.count+'/'+item.months+' 月';
}
function cell(text,cls=''){
 const el=document.createElement('span');
 el.className=cls;el.textContent=text;
 return el;
}
export function periodComparison({state,months,rows,pair,onChange,onHover}){
 const dialog=$('compare-picker'),panel=$('period-results'),list=$('period-rows');
 const fields=['base','target'].map((id,i)=>{
  const name=i?'比較期':'基準期';
  const group=document.createElement('fieldset');
  group.innerHTML='<legend>'+name+'</legend>';
  const selectors=['整年','開始','結束'].map((text,k)=>{
   const label=document.createElement('label'),select=document.createElement('select');
   label.textContent=text;
   select.id=id+'-'+['year','start','end'][k];
   select.setAttribute('aria-label',name+text);
   label.append(select);group.append(label);
   return select;
  });
  $('period-fields').append(group);
  const [preset,start,end]=selectors;
  function get(){return [+start.value,+end.value]}
  function set([a,b]){
   start.value=a;end.value=b;
   preset.value=a%12===0&&b===a+11?year(a):'';
  }
  preset.onchange=()=>{
   if(preset.value){const a=12*Number(preset.value);set([a,a+11])}
   validate();
  };
  start.onchange=end.onchange=()=>{set(get());validate()};
  function init(times,span){
   preset.replaceChildren(new Option('自訂月份',''),...times.filter(t=>t%12===0&&t+11<=times.at(-1)).map(t=>new Option(year(t)+' 年',year(t))));
   for(const el of [start,end])el.replaceChildren(...times.map(t=>new Option(date(t),t)));
   set(span);
  }
  return {init,set,get};
 });
 const mode=$('compare-mode');
 function validate(){
  const [a,b]=fields.map(f=>duration(f.get()));
  const invalid=a<1||b<1;
  $('apply-periods').disabled=invalid;
  $('compare-note').textContent=invalid?'結束月份不能早於開始月份。':
   '基準期 '+a+' 個月，比較期 '+b+' 個月。'+(a!==b&&mode.value==='total'?'期間長度不同，建議選用月平均。':'虛線代表基準期的 100%。');
  return !invalid;
 }
 function open(){
  const times=months(),first=times[0],last=times.at(-1);
  const clamp=t=>Math.max(first,Math.min(last,t));
  const jan=year(state.time)*12;
  const target=state.comparison?.target??(state.span??(state.yearly?[jan,jan+11]:[state.time,state.time])).map(clamp);
  const lag=duration(target)<=12?12:duration(target);
  const offset=target[0]-lag>=first?-lag:target[1]+lag<=last?lag:first-target[0];
  const base=state.comparison?.base??target.map(t=>t+offset);
  fields[0].init(times,base);fields[1].init(times,target);
  mode.value=state.comparison?.average?'mean':'total';
  validate();dialog.showModal();
 }
 function apply(settings){
  state.comparison=settings;
  render();onChange();
 }
 $('period-compare').onclick=$('edit-periods').onclick=open;
 $('close-periods').onclick=()=>{apply(null);$('period-compare').focus()};
 $('cancel-periods').onclick=()=>dialog.close();
 $('swap-periods').onclick=()=>{
  const [a,b]=fields.map(f=>f.get());
  fields[0].set(b);fields[1].set(a);validate();
 };
 mode.onchange=validate;
 $('compare-form').onsubmit=e=>{
  e.preventDefault();
  if(!validate())return;
  dialog.close();
  apply({base:fields[0].get(),target:fields[1].get(),average:mode.value==='mean'});
 };
 list.onpointerover=e=>{
  const row=e.target.closest('[data-route]');
  if(row&&!row.contains(e.relatedTarget))onHover(row.dataset.route);
 };
 list.onpointerleave=()=>onHover(null);
 function render(){
  const settings=state.comparison;
  panel.hidden=!settings;
  $('period-compare').setAttribute('aria-pressed',String(!!settings));
  for(const th of document.querySelectorAll('#heatmap thead th[data-time]')){
   const time=+th.dataset.time;
   for(const side of ['base','target']){
    const span=settings?.[side];
    th.classList.toggle('period-'+side,!!span&&time>=span[0]&&time<=span[1]);
   }
  }
  if(!settings){list.replaceChildren();return}
  const unit=state.metric==='flights'?'班次':'載客人次';
  const data=rows().map(route=>({route,...comparePeriods(route,settings,state.metric)}));
  const max=Math.max(125,...data.map(r=>r.ratio??0));
  const baseWidth=10000/max+'%';
  panel.style.setProperty('--baseline',baseWidth);
  $('period-title').textContent='期間比較 · '+unit+(settings.average?'月平均':'合計');
  const column=(title,side)=>{
   const label=cell(title,side+'-label');
   label.append(cell(spanText(settings[side]),'period-date'));
   return label;
  };
  $('period-columns').replaceChildren(cell('本頁航線'),column('基準期','base'),column('比較期','target'),cell('基準 100%','ratio-caption'),cell('占比'));
  const result=data.map(({route,base,target,ratio})=>{
   const row=document.createElement('div');
   row.dataset.route=route.id;row.className='period-grid period-row';
   const title=pair(route),a=fieldText(base),b=fieldText(target);
   const track=cell('','ratio-track');
   let label=base.value===0?'基準為零':'資料不足';
   if(ratio!=null){
    const bar=cell('','ratio-bar');
    row.classList.add(ratio>100?'above':ratio<100?'below':'equal');
    bar.style.width=ratio/max*100+'%';
    track.append(bar);
    label=ratio>0&&ratio<.05?'<0.1%':percent.format(ratio)+'%';
   }
   row.title=title+'\n基準期 '+spanText(settings.base)+' · '+a+'\n比較期 '+spanText(settings.target)+' · '+b+'\n'+
    (ratio==null?label:'占基準期 '+label+'，增減 '+(ratio>100?'+':'')+percent.format(ratio-100)+'%');
   row.append(cell(title,'route-title'),cell(a),cell(b),track,cell(label,'ratio-text'));
   return row;
  });
  list.replaceChildren(...result);
  if(!data.length)list.textContent='目前沒有可比較的航線。';
  list.scrollTop=0;
 }
 return {render};
}
