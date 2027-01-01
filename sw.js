// Scope all storage to this GitHub Pages project. Never prefetch an exercise or the 3D viewer.
const shell='presslab-ui-182ef35b651d5b98'
const assets='presslab-visited-v1'
const base=self.registration.scope
const directory=["./","./library.json","./train.html","./plate.webp","./mark.svg","./condensed.woff2","./directory.css?v=4bc31399e139","./directory.js?v=2266526de46a"]
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(shell)
    await cache.addAll(directory.map(path=>new Request(new URL(path,base),{cache:'reload'})))
    await self.skipWaiting()
  })())
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith('presslab-ui-') && key!==shell) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
async function store(cache,key,response,limit){
  try{
    await cache.put(key,response)
    if(limit){
      const keys=await cache.keys()
      await Promise.all(keys.slice(0,Math.max(0,keys.length-limit)).map(k=>cache.delete(k)))
    }
  }catch{} // Low storage should never prevent a network response.
}
self.addEventListener('fetch', event=>{
  const req=event.request
  if(req.method!=='GET'||!req.url.startsWith(base)||req.headers.has('range'))return
  const path=req.url.slice(base.length).split(/[?#]/)[0]
  if(path==='latest.json')return
  const content=/^(models\/[0-9a-f]{24}\.bin|media\/[a-z0-9-]+\/[a-z0-9.-]+\.(json|jpg))$/.test(path)
  const directoryPage=path===''||path==='index.html'
  const dynamic=directoryPage||path==='train.html'||path==='exercise.html'||path==='library.json'
  // Small, versioned library stills are separate from full viewer media.
  const preview=/^previews\/[a-z0-9-]+\.jpg$/.test(path)
  if(!dynamic&&!content&&!preview&&!/^(directory|app)\.(js|css)$|^(plate\.webp|mark\.svg|type\.woff2|condensed\.woff2|manifest\.webmanifest|presslab-\d+\.png)$/.test(path))return
  const key=dynamic?base+(directoryPage?'':path):req.url
  let save=Promise.resolve()
  const task=(async()=>{
    let cache
    try{
      cache=await caches.open(content?assets:shell)
      if(!dynamic){
        const hit=await cache.match(key)
        if(hit)return hit
      }
    }catch{}
    try{
      const result=await fetch(req)
      if(result.ok && result.type==='basic' && cache)
        save=store(cache,key,result.clone(),content?78:0)
      return result
    }catch(error){
      if(path==='exercise.html'||content||/^(app\.(js|css)|type\.woff2)$/.test(path)){
        for(const name of await caches.keys()){
          if(!name.startsWith('presslab-pinned-'))continue
          const pinned=await (await caches.open(name)).match(key)
          if(pinned)return pinned
        }
      }
      const hit=cache && await cache.match(key)
      if(hit)return hit
      if(req.mode==='navigate')return new Response('<meta name="viewport" content="width=device-width"><main style="font:17px system-ui;padding:24px"><h2>PressLab</h2><p>Connect to the internet to open this exercise.</p><a href="./">Back to the library</a></main>',{headers:{'Content-Type':'text/html'}})
      throw error
    }
  })()
  event.respondWith(task)
  event.waitUntil(task.then(()=>save,()=>{}))
})
self.addEventListener('message',event=>{
 if(event.data?.op==='trained')event.waitUntil(caches.open('presslab-reminders').then(c=>c.put(base+'trained',new Response(event.data.date))))
})
self.addEventListener('push',event=>{
 event.waitUntil((async()=>{
 const last=await (await caches.open('presslab-reminders')).match(base+'trained')
 if(last&&await last.text()===event.data?.json().day)return
 await self.registration.showNotification('PressLab',{body:'Your training plan is ready.',tag:'presslab-reminder',icon:base+'presslab-192.png'})
 })())
})
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.openWindow(base+'train.html'))})
