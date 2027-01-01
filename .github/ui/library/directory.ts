import spanish from './spanish.json'
const es=spanish as Record<string,string[]>
const inSpanish=()=>{try{return JSON.parse(localStorage.getItem('presslab.training.v1')||'{}').settings?.lang==='ES'}catch{return false}}
import {anatomy} from './anatomy'
import {enableInstallation} from './pwa'
import './directory.css'
const $ = (id:string)=>document.getElementById(id)!
const query=$('q') as HTMLInputElement, area=$('area') as HTMLSelectElement
const groups=['All','Gym','Home','Yoga']
function read(store: Storage,key:string,fallback:any){
  try{return JSON.parse(store.getItem(key)||'null')??fallback}catch{return fallback}
}
const initial=read(sessionStorage,'presslab.filters',{})
let group=initial.group||'All', savedOnly=!!initial.only, category=initial.area||''
query.value=initial.q||''
let catalog=read(localStorage,'presslab.directory',null), busy=false
function icon(group:string){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('viewBox','0 0 24 24')
 const path=document.createElementNS(svg.namespaceURI,'path')
 path.setAttribute('d',group==='Gym'?'M6 3 3 6l5 5 3-3zm12 18 3-3-5-5-3 3zM2 3l1 1m18 16 1 1M9.5 9.5l5 5':group==='Home'?'m3 10 9-7 9 7v10H3ZM10 20v-6h4v6':'M12 20C6 20 3 16 2 10q7 0 10 10Zm0 0q3-10 10-10-1 10-10 10Zm-5-9q1-5 5-8 4 3 5 8')
 svg.append(path)
 return svg
}
const art=new Map<string,HTMLElement>()
function muscle(part:string,group:string){
  if(!art.has(part)){
    const node=document.createElement('span')
    node.setAttribute('aria-hidden','true')
    node.className=group==='Yoga'?'Yoga':'muscle'
    if(group==='Yoga')node.append(icon(group))
    else node.innerHTML=anatomy(part)
    art.set(part,node)
  }
  return art.get(part)!.cloneNode(true)
}
function trainingButton(){
 const draft=read(localStorage,'presslab.training.v1',null)?.active
 $('workouts').textContent=draft?'Resume workout →':'Workouts →'
}
window.addEventListener('pageshow',trainingButton)
window.addEventListener('storage',trainingButton)
trainingButton()
function render(){
 if(!catalog)return
 const {items}=catalog, saved=read(localStorage,'presslab.saved',[])
 $('saved').setAttribute('aria-pressed',String(savedOnly))
 $('groups').replaceChildren(...groups.map(g=>{
   const button=document.createElement('button'), n=document.createElement('span')
   n.textContent=String(items.filter(x=>g==='All'||x.group===g).length)
   button.append(g,n);button.setAttribute('aria-pressed',String(group===g))
   button.setAttribute('aria-label',g)
   button.onclick=()=>{group=g;category='';render()}
   return button
 }))
 const filtered=items.filter(x=>group==='All'||x.group===group)
 const areas=[...new Set<string>(filtered.map(x=>x.bodyPart))].sort()
 if(!areas.includes(category))category=''
 area.replaceChildren(new Option('All categories',''),...areas.map(n=>new Option(n.replace(/^Yoga for /,''),n)))
 area.value=category
 const terms=query.value.toLowerCase().trim().split(/\s+/)
 const results=filtered.filter(x=>(!category||x.bodyPart===category)&&(!savedOnly||saved.includes(x.id))&&
   terms.every(t=>[x.name,es[x.id]?.[0],x.group,x.bodyPart,x.id,x.level,...x.equipment].join(' ').toLowerCase().includes(t)))
 $('count').textContent=results.length+' exercise'+(results.length===1?'':'s')
 $('list').replaceChildren(...results.map(x=>{
   const row=document.createElement('div'),a=document.createElement('a'), text=document.createElement('div'), sub=document.createElement('small')
   a.href='./exercise.html#'+x.id
   row.className='card'
   sub.textContent=[x.group,x.bodyPart.replace(/^Yoga for /,''),x.level].filter(Boolean).join('  ·  ')
   text.append(inSpanish()&&es[x.id]?es[x.id][0]:x.name,sub)
   a.append(muscle(x.bodyPart,x.group),text)
   const mark=document.createElement('button')
   mark.className='mark'
   mark.append($('saved').querySelector('svg')!.cloneNode(true))
   mark.setAttribute('aria-pressed',String(saved.includes(x.id)))
   mark.setAttribute('aria-label',(saved.includes(x.id)?'Remove from saved: ':'Save ')+x.name)
   mark.onclick=()=>{
     const next=saved.includes(x.id)?saved.filter(id=>id!==x.id):[...saved,x.id]
     try {localStorage.setItem('presslab.saved',JSON.stringify(next))}catch{$('message').textContent='Storage unavailable';return}
     render()
     const replacement=document.querySelector('a[href="'+a.getAttribute('href')+'"] + button') as HTMLElement
     if(replacement)replacement.focus({preventScroll:true})
     else $('saved').focus({preventScroll:true})
   }
   row.append(a,mark)
   return row
 }))
 if(!results.length)$('list').textContent=savedOnly&&!saved.length?'Use the bookmark next to any exercise to save it.':'No matching exercises. Try a different search or category.' 
 $('clear').hidden=!!results.length
 try{sessionStorage.setItem('presslab.filters',JSON.stringify({group,area:category,q:query.value,only:savedOnly}))}catch{}
}
async function json(path:string){
 const r=await fetch('./'+path,{cache:'no-store'})
 if(!r.ok)throw Error()
 return r.json()
}
async function update(manual=false){
 if(busy||document.hidden)return
 busy=true
 $('message').textContent=manual?'Checking…':''
 try{
   const stamp=catalog?await json('latest.json?t='+Date.now()):null
   if(!stamp||catalog.status.version!==stamp.version){
     const data=await json('library.json?v='+(stamp?.version||Date.now()))
     if(!data.items?.length||(stamp&&data.status.version!==stamp.version)||(catalog&&data.status.updated<catalog.status.updated))throw Error()
     catalog=data;render()
     try{localStorage.setItem('presslab.directory',JSON.stringify(data))}catch{}
   }
   $('message').textContent=manual?'Up to date':''
 }catch{
   $('message').textContent=catalog?'Offline · Retry':'Retry'
   if(!catalog)$('count').textContent='List unavailable'
 }finally{busy=false}
}
function deepLink(){
 if(/^#[a-z0-9-]+$/.test(location.hash)){location.replace('./exercise.html'+location.hash);return true}
 return false
}
$('saved').onclick=()=>{savedOnly=!savedOnly;render()}
$('clear').onclick=()=>{savedOnly=false;query.value='';category='';group='All';render()}
$('refresh').onclick=()=>update(true)
query.oninput=render
area.onchange=()=>{category=area.value;render()}
if(!deepLink()){
 render();update()
 enableInstallation()
 window.addEventListener('online',()=>update())
 window.addEventListener('hashchange',deepLink)
 document.addEventListener('visibilitychange',()=>update())
 window.addEventListener('pageshow',e=>{if(e.persisted){render();update()}})
 setInterval(()=>update(),60000)
}
