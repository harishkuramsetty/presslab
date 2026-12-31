// Static vector illustrations for the catalog. They don't request exercise media.
export function anatomy(part:string) {
  const back=part==='Back'||part==='Glutes'
  const lower=part==='Legs'||part==='Glutes'
  const neutral='#8a939e', bright='#ff502d'
  const fill=(region:string)=>part===region||part.startsWith('Full')?bright:neutral
  const half=[
    [neutral,'M29 11L31 10V20L21 18L27 15Z'],
    [fill('Shoulders'),'M21 18Q13 17 12 29L19 26L23 19Z'],
    [fill('Arms'),'M12 30L19 27L18 35L13 40L9 39ZM9 40L13 41L6 53L3 52Z'],
    [neutral,'M3 53L6 54L5 60L1 61L1 57Z'],
    [fill(back?'Back':'Chest'),back?'M22 19L31 21L30 33L24 36L19 26Z':'M24 19L31 21L31 30L23 31L19 27Z'],
    [fill(back?'Back':'Core'),back?'M20 31L24 37L31 34V48L25 44Z':'M20 31L24 33L26 45L23 42Z'],
    [fill('Legs'),'M23 50L31 53L30 67L28 75L23 76Q19 62 23 50Z'],
    [fill('Legs'),'M23 78L28 77L27 94L24 94L21 84Z'],
    [neutral,'M24 95H27L28 99L19 100L20 98Z'],
    [fill(back?'Glutes':'Hips'),back?'M24 45L31 49V57L24 58L21 54Z':'M24 45L31 50V55L23 49Z']
  ]
  if(!back) for(const y of [32,37,42]) half.push([fill('Core'),'M26 '+y+'h5v4h-4Z'])
  const body=half.map(([color,d])=>'<path d="'+d+'" fill="'+color+'"/>').join('')
  const box=lower?'6 35 52 68':part.startsWith('Full')?'0 0 64 102':'0 0 64 62'
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box+'"><path d="M26 5Q27 0 32 0Q37 0 38 5L36 13L32 16L28 13Z" fill="'+neutral+'"/>'+body+'<g transform="translate(64 0) scale(-1 1)">'+body+'</g></svg>'
}
