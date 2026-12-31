declare const __PAGES__: boolean
export const media = (ex, file) => './media/' + ex.id + '/' + ex.id + file + '?v=' + ex.revision
export const picture = (ex, who, check, side) =>
  media(ex, '-' + who + '-' + check.id + '-' + side + '.jpg')

async function part(key: string, signal?: AbortSignal) {
  const result = await fetch('./models/'+key+'.bin',{signal})
  if(!result.ok || !result.body) throw Error('This part of the model is unavailable')
  const decoded = result.body.pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(decoded).arrayBuffer())
}
export async function readModel(ex,who,signal?:AbortSignal,progress?:(fraction:number)=>void){
  if(!__PAGES__){
    const r=await fetch(media(ex,'-'+who+'.glb'),{signal})
    if(!r.ok)throw Error('Unavailable model')
    return r.arrayBuffer()
  }
  const {key,parts}=ex.models[who]
  const keys=[key,...parts.map(([,id])=>id)]
  // Count decoded parts, not elapsed time. The last step renders the first frame.
  let complete=0
  const data:Uint8Array[] = new Array(keys.length)
  let cursor=0
  async function worker(){
    while(cursor<keys.length && !signal?.aborted){
      const i=cursor++
      try{data[i]=await part(keys[i],signal)}
      catch(error){
        if(signal?.aborted)throw error
        await new Promise(r=>setTimeout(r,300))
        data[i]=await part(keys[i],signal)
      }
      if(!signal?.aborted)progress?.(++complete/(keys.length+1))
    }
  }
  await Promise.all(Array.from({length:Math.min(5,keys.length)},worker))
  if(signal?.aborted)throw new DOMException('Canceled','AbortError')
  const [body,...chunks]=data
  parts.forEach(([offset,,size],i)=>{
    if(chunks[i].byteLength!==size)throw Error('Incomplete model')
    body.set(chunks[i],offset)
  })
  return body.buffer
}
