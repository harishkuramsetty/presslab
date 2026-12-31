import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
import {readFile,writeFile,copyFile,mkdir,readdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const pages=process.argv.includes('--pages')
const outdir=pages?'.presslab/web-ui':'.presslab/ui'
await mkdir(outdir,{recursive:true})
await build({
 entryPoints:pages?['library/app.tsx','library/directory.ts']:['library/app.tsx'],outdir,bundle:true,minify:true,
 target:['safari16.4','chrome110'],jsx:'automatic',external:['./type.woff2','./condensed.woff2'],
 legalComments:'eof',define:{'process.env.NODE_ENV':'"production"',__PAGES__:String(pages)}
})
if(pages){
 for(const file of ['.nojekyll','mark.svg','type.woff2','condensed.woff2','three-LICENSE.txt','inter-license.txt','barlow-license.txt']){
   await copyFile('public/'+file,outdir+'/'+file)
 }
 for(const file of await readdir('library/pwa')){
   if(file!=='sw.js') await copyFile('library/pwa/'+file,outdir+'/'+file)
 }
 const meta='<link rel="manifest" href="./manifest.webmanifest"><link rel="apple-touch-icon" href="./presslab-180.png"><meta name="apple-mobile-web-app-title" content="PressLab"><meta name="mobile-web-app-capable" content="yes">'
 let html=(await readFile('library/index.html','utf8')).replaceAll('="/','="./')
 for(const file of ['app.js','app.css']){
   const v=createHash('sha256').update(await readFile(outdir+'/'+file)).digest('hex').slice(0,12)
   html=html.replace('./'+file,'./'+file+'?v='+v)
 }
 html=html.replace('</head>',meta+'</head>')
 await writeFile(outdir+'/exercise.html',html)
 let directory=await readFile('library/directory.html','utf8')
 for(const file of ['directory.js','directory.css']){
   const v=createHash('sha256').update(await readFile(outdir+'/'+file)).digest('hex').slice(0,12)
   directory=directory.replace('./'+file,'./'+file+'?v='+v)
 }
 directory=directory.replace('</head>',meta+'</head>')
 await writeFile(outdir+'/index.html',directory)
 const training=await readFile('library/train.html','utf8')
 await writeFile(outdir+'/train.html',training)
 const shell=['./','./library.json','./train.html','./plate.webp','./mark.svg','./condensed.woff2',...Array.from(directory.matchAll(/"(\.\/directory\.(?:css|js)\?v=[a-f0-9]+)"/g),match=>match[1])]
 const revision=createHash('sha256').update(directory+html+training).digest('hex').slice(0,16)
 const sw=(await readFile('library/pwa/sw.js','utf8')).replace('__DIRECTORY__',JSON.stringify(shell)).replace('__REVISION__',revision)
 await writeFile(outdir+'/sw.js',sw)
}
