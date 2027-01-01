import spanish from './spanish.json'
const es=spanish as Record<string,string[]>
function spanishMode(){try{return new URLSearchParams(location.search).get('lang')==='ES'||JSON.parse(localStorage.getItem('presslab.training.v1')||'{}').settings?.lang==='ES'}catch{return false}}
const translated=(x:any)=>spanishMode()&&es[x.id]?es[x.id][0]:x.name
import {enableInstallation} from './pwa'
import { createRoot } from 'react-dom/client'
import { useEffect, useState, useRef } from 'react'
import {
  Search,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Cloud,
  RefreshCw,
  Download,
  SlidersHorizontal,
  Play,
  Pause,
  RotateCcw,
  Maximize,
  Minimize,
  Move3d,
  X,
  Check,
  List,
  ArrowLeft,
  Dumbbell,
  LoaderCircle,
  StickyNote,
  Bookmark,
} from 'lucide-react'
import { mountViewer } from './viewer'
import { media, picture, readModel } from './media'
import './app.css'
import './studio.css'

declare const __PAGES__: boolean
const offlineRoute=location.protocol==='file:'&&(window as any).presslabRoute
const pageSearch=offlineRoute?offlineRoute.split('#')[0]:location.search
const pageHash=()=>offlineRoute?'#'+offlineRoute.split('#')[1]:location.hash
const embedded=__PAGES__&&new URLSearchParams(pageSearch).has('embed')
if(__PAGES__&&!embedded) enableInstallation()
if(embedded) document.documentElement.classList.add('embedded')
const groups = ['All', 'Gym', 'Home', 'Yoga']
const views = ['3/4', 'Front', 'Side', 'Back', 'Top']
const format = (t: number) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
const groupName = (s: string) => s.replace(/^Yoga for /, '')
const label = (s: string) => s.replaceAll('-', ' ').replace(/^./, (s) => s.toUpperCase())
function stored(key: string, fallback: any) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
const loading = <LoaderCircle className="spin" size={18} />
function Modal({ children, close }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <article>
        <button className="icon dismiss" aria-label="Close" onClick={close}>
          <X />
        </button>
        {children}
      </article>
    </dialog>
  )
}

const nativeSend = (value: string) => {
  if (embedded) (window as any).ReactNativeWebView?.postMessage('presslab:'+value)
}
function LaunchScreen(){
  return <div className="intro" role="status" aria-label="Opening exercise"><img src="./mark.svg" alt=""/><strong>PRESSLAB</strong><i/></div>
}

function Player({ ex, who, setWho, clip, pair, setPair }) {
  const [playing, run] = useState(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [speed, rate] = useState(1),
    [large, expand] = useState(false),
    [time, tick] = useState(0)
  const [view, setView] = useState('3/4'),
    [phase, status] = useState('loading'),
    [attempt, retry] = useState(0)
  const [fraction, setFraction] = useState(0)
  const expandButton = useRef<HTMLButtonElement>(null)
  const canvas = useRef(null),
    scene = useRef<any>(null),
    latest = useRef(clip.id)
  latest.current = clip.id
  useEffect(() => {
    try {
      scene.current = mountViewer(canvas.current, (e) => {
        if(e.progress!==undefined) setFraction(e.progress)
        if (e.error) status('error')
        if (e.ready) {
          status('ready')
          if (latest.current !== initial.current) scene.current.select(latest.current)
        }
        if (e.manual) setView('')
        if (typeof e.time === 'number') tick(e.time)
      })
    } catch {
      status('error')
    }
    return () => {
      scene.current?.close()
      scene.current = null
    }
  }, [attempt])
  const initial = useRef(clip.id)
  useEffect(() => {
    if (!scene.current) return
    initial.current = clip.id
    tick(0)
    setFraction(0)
    status('loading')
    setView('3/4')
    scene.current.load(ex,who,clip.id)
  }, [ex.id, ex.revision, who, attempt])
  useEffect(() => {
    if (phase === 'ready' && scene.current) {
      scene.current.select(clip.id)
      tick(0)
    }
  }, [clip.id])
  useEffect(() => scene.current?.controls(playing && !pair, speed), [playing, pair, speed, attempt])
  useEffect(()=>{
    nativeSend('ready')
  },[])
  useEffect(()=>{
    if(phase!=='loading')return
    const timer=window.setTimeout(()=>{scene.current?.close();scene.current=null;status('error')},60000)
    return ()=>clearTimeout(timer)
  },[phase,attempt,who,ex.revision])
  function enter() {
    expand(true)
    if(embedded){nativeSend('landscape');return}
    // Request fullscreen during the tap. CSS supplies a landscape viewport on mobile Safari.
    try{
      const el=document.documentElement
      el?.requestFullscreen?.({navigationUI:'hide'})?.then(()=>{
        if (document.fullscreenElement===el && matchMedia('(pointer:coarse)').matches)
          (screen.orientation as any)?.lock?.('landscape')?.catch(()=>{})
      }).catch(()=>{})
    }catch{}
  }
  useEffect(()=>{
    if(!large)return
    const el=document.documentElement
    const exit=()=>expand(false)
    const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')exit()}
    const changed=()=>{if(document.fullscreenElement!==el) exit()}
    window.addEventListener('presslab-exit',exit)
    window.addEventListener('keydown',esc)
    document.addEventListener('fullscreenchange',changed)
    return ()=>{
      window.removeEventListener('presslab-exit',exit)
      window.removeEventListener('keydown',esc)
      document.removeEventListener('fullscreenchange',changed)
      if(embedded)nativeSend('portrait')
      else {
        try{ screen.orientation?.unlock?.() }catch{}
        if(document.fullscreenElement===el) document.exitFullscreen().catch(()=>{})
      }
      expandButton.current?.focus({preventScroll:true})
    }
  },[large])
  const preset = (v) => {
    setView(v)
    scene.current?.preset(v)
  }
  const cue = clip.phases.filter((p) => p.at <= time).at(-1) || clip.phases[0]
  const [voice,speak]=useState(false)
  useEffect(()=>{
    if(!voice||!playing||phase!=='ready'||pair||document.hidden)return
    const phrase=spanishMode()&&es[ex.id]?es[ex.id][cue===clip.phases[0]&&clip.phases.length>1?2:1]:cue.title+'. '+(cue.note||clip.note)
    if(embedded)nativeSend('cue:'+phrase)
    else if(window.speechSynthesis){
      speechSynthesis.cancel()
      const utterance=new SpeechSynthesisUtterance(phrase)
      if(spanishMode())utterance.lang='es-ES'
      speechSynthesis.speak(utterance)
    }
  },[voice,cue,phase,playing,pair])
  useEffect(()=>()=>{if(!embedded)window.speechSynthesis?.cancel()},[])
  const failed = phase === 'error'
  return (
    <div className={'player' + (large ? ' expanded' : '') + (pair ? ' comparing' : '')}>
      <div className="toolbar">
        {large && <strong className="wideTitle">{translated(ex)}</strong>}
        <div className="switch">
          {['man', 'woman'].map((w) => (
            <button key={w} aria-pressed={who === w} onClick={() => setWho(w)}>
              {label(w)}
            </button>
          ))}
        </div>
        <div className="inline">
          {!pair && (
            <button
              className="icon light"
              aria-label="Reset camera"
              title="Reset camera"
              onClick={() => preset('3/4')}
            >
              <RotateCcw />
            </button>
          )}
          <button
            className="icon light"
            ref={expandButton}
            aria-label={large ? 'Exit fullscreen' : 'Fullscreen landscape'}
            title={large ? 'Exit fullscreen' : 'Fullscreen landscape'}
            aria-pressed={large}
            onClick={() => large ? expand(false) : enter()}
          >
            {large ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      <div className={"stage "+phase} aria-busy={phase==="loading"}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={ex.name + ' · ' + clip.title + ' · ' + who + ' 3D model'}
        />
        {pair ? (
          <div className="pair">
            {['wrong', 'right'].map((side) => (
              <figure key={side}>
                <img alt={pair[side]} src={picture(ex, who, pair, side)} />
                <figcaption>
                  {side === 'right' ? <Check /> : <X />} {pair[side]}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          phase !== 'ready' && (
            <div className="fallback">
              {failed ? (
                <>
                  <img alt={translated(ex)} src={media(ex, '-thumb.jpg')} />
                  <span>3D view unavailable</span>
                  <button className="outline" onClick={() => retry(attempt + 1)}>
                    Retry 3D
                  </button>
                </>
              ) : (
                <div className="preview" role="status" aria-label="Preparing 3D exercise">
                  <img src={media(ex,'-thumb.jpg')} alt="" onError={e=>e.currentTarget.hidden=true}/>
                  <div className="progress">
                    <div><img src="./mark.svg" alt=""/><b>{fraction>.9?'Finishing touches':'Preparing 3D view'}</b>
                    <span>{fraction>0?Math.round(fraction*100)+'%':''}</span></div>
                    <div className="meter" role="progressbar" aria-label="Preparing 3D view" aria-valuenow={Math.round(fraction*100)}>
                      <i style={{width:100*fraction+'%'}}/></div>
                  </div>
                </div>
              )}
            </div>
          )
        )}
      </div>
      {pair ? (
        <div className="compareFooter">
          <button onClick={() => setPair(null)}>
            <ArrowLeft />
            Back to 3D
          </button>
          <span>{pair.title}</span>
        </div>
      ) : (
        <>
          <div className="angles">
            <span>
              <Move3d />
              Drag to rotate
            </span>
            <div>
              {views.map((v) => (
                <button key={v} aria-pressed={view === v} onClick={() => preset(v)}>
                  {v}
                </button>
              ))}
            </div>
          </div>
          <div className="controls">
            <button
              className="play"
              disabled={phase!=='ready'}
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={() => run(!playing)}
            >
              {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <div className="track">
              <div>
                <strong>{cue.title}</strong>
                <span>
                  {format(time)} / {format(Math.ceil(ex.repDuration))}
                </span>
              </div>
              <input
                type="range"
                min="0"
                max={ex.repDuration}
                step=".001"
                value={time}
                disabled={phase!=='ready'} aria-label="Playback position"
                onChange={(e) => {
                  const t = +e.target.value
                  run(false)
                  scene.current?.seek(t)
                  tick(t)
                }}
                style={{ '--progress': (100 * time) / ex.repDuration + '%' } as any}
              />
            </div>
            <button
              className="rate"
              aria-label="Playback speed"
              onClick={() => rate(speed === 1 ? 0.5 : 1)}
            >
              {speed}×
            </button>
          </div>
          <div className="cue">
            <span>{spanishMode()?'Indicaciones':'Coach cue'}</span>
            {spanishMode()&&es[ex.id]?es[ex.id][1]:cue.note || clip.note}
            {(!embedded&&!!window.speechSynthesis||embedded&&new URLSearchParams(pageSearch).has('speech'))&&<button className="speakCue" aria-pressed={voice} onClick={()=>{if(voice){if(embedded)nativeSend('stopCue');else window.speechSynthesis?.cancel()}speak(!voice)}}>{voice?'Voice on':'Voice off'}</button>}
          </div>
        </>
      )}
    </div>
  )
}

function Details({ ex, who, clip, choose, pair, setPair, tab, setTab }) {
  const switchTab = (name) => {
    setTab(name)
    setPair(null)
  }
  const change = (v) => {
    choose(v)
    setPair(null)
  }
  return (
    <section className="details">
      <nav>
        {['Setup', 'Form checks', 'Variations'].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => switchTab(t)}>
            {spanishMode()?({'Setup':'Preparación','Form checks':'Técnica','Variations':'Variaciones'}[t]||t):t}
          </button>
        ))}
      </nav>
      {tab === 'Setup' ? (
        <div className="guide">
          <h2>{spanishMode()?'Instrucciones':'Step by step'}</h2>
          {spanishMode()&&es[ex.id]&&<>
            <ol lang="es"><li><b>1</b><span>{es[ex.id][2]}</span></li><li><b>2</b><span>{es[ex.id][1]}</span></li></ol>
            <h3>Guía completa en inglés</h3>
          </>}
          <ol>
            {ex.steps.map((s, i) => (
              <li key={i}>
                <b>{i + 1}</b>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          {ex.breath && (
            <details>
              <summary>Breathing</summary>
              <p>{ex.breath}</p>
              <p>{ex.hold}</p>
            </details>
          )}
          {ex.guide?.length > 0 && (
            <details>
              <summary>Guided sequence</summary>
              {ex.guide.map((g, i) => (
                <p key={i}>
                  <b>{format(g.at)} </b>
                  {g.say}
                </p>
              ))}
            </details>
          )}
          <details>
            <summary>{spanishMode()?'Seguridad y adaptaciones (inglés)':'Safety & modifications'}</summary>
            <p>{ex.safety}</p>
            <p>{ex.easier}</p>
            <p>{ex.soreJoints}</p>
            {ex.avoidIf?.map((s) => (
              <p key={s}>{s}</p>
            ))}
          </details>
        </div>
      ) : tab === 'Form checks' ? (
        <div className="checks">
          <div className="legend">
            <b>
              <X /> Wrong
            </b>
            <b>
              <Check /> Right
            </b>
          </div>
          {ex.problems.map((p) => (
            <div className="check" key={p.id}>
              <button aria-expanded={pair === p} onClick={() => setPair(pair === p ? null : p)}>
                {['wrong', 'right'].map((s) => (
                  <img src={picture(ex, who, p, s)} key={s} alt={p[s]} loading="lazy" />
                ))}
                <strong>{p.title}</strong>
                {pair === p ? <X /> : <ChevronRight />}
              </button>
              {pair === p && (
                <div className="explain">
                  <p>{p.why}</p>
                  <p>
                    <Check />
                    {p.fix}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="variants">
          {ex.clips.map((c) => (
            <button key={c.id} aria-pressed={clip === c} onClick={() => change(c)}>
              <strong>
                {c.title}
                {c === clip ? <Check /> : <Play />}
              </strong>
              <span>{c.note}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

function PublicFiles({ex}){
 const [busy,setBusy]=useState(''),[error,setError]=useState(false)
 async function save(who){
   setBusy(who);setError(false)
   try{
    const {models,revision,usdz,...detail}=ex
    const model=who!=='json'
    const file=model?new Blob([await readModel(ex,who)],{type:'model/gltf-binary'}):new Blob([JSON.stringify(detail,null,2)],{type:'application/json'})
    const a=document.createElement('a')
    a.download=ex.id+(model?'-'+who+'.glb':'.json')
    a.href=URL.createObjectURL(file);document.body.append(a);a.click();a.remove()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
   }catch{setError(true)}finally{setBusy('')}
 }
 return <>{['man','woman','json'].map(w=><button key={w} className="file" disabled={!!busy} onClick={()=>save(w)}>{w==='json'?'Exercise details · JSON':label(w)+' · GLB'}{busy===w?loading:<Download/>}</button>)}
 {error&&<p role="alert">Download unavailable. Please try again.</p>}</>
}
function Content({ items, pending, status, onSync, detail=null }) {
  const fromHash = () =>
    items.find((x) => x.id === pageHash().slice(1)) ||
    items.find((x) => x.id === 'barbell-bench-press') ||
    items[0]
  const [ex, pick] = useState(()=>detail||fromHash()),
    [group, setGroup] = useState('All'),
    [body, filter] = useState('All'),
    [query, search] = useState('')
  const [who, setWho] = useState('man'),
    [clip, choose] = useState(ex.clips[0]),
    [pair, setPair] = useState(null),
    [tab, setTab] = useState('Setup')
  const [dialog, open] = useState(''),
    [drawer, toggle] = useState(false)
  const [saved, bookmark] = useState<string[]>(() => stored('presslab.saved', [])),
    [only, setOnly] = useState(false)
  const [notes, write] = useState(''),
    [error, err] = useState('')
  const savedHere = saved.includes(ex.id)
  const noteKey = 'presslab.note.' + ex.id
  const area = items.filter((x) => group === 'All' || x.group === group)
  const categories = Array.from(new Set(area.map((x) => x.bodyPart))).sort()
  const list = area.filter(
    (x) =>
      (body === 'All' || x.bodyPart === body) &&
      (!only || saved.includes(x.id)) &&
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((t) =>
          [x.name, es[x.id]?.[0], x.id, x.group, x.level, x.bodyPart, x.sanskrit, ...x.equipment, ...(x.muscles||[])]
            .join(' ')
            .toLowerCase()
            .includes(t),
        ),
  )
  function select(x) {
    pick(x)
    choose(x.clips[0])
    setTab('Setup')
    setPair(null)
    toggle(false)
    window.scrollTo(0, 0)
    document.title = x.name + ' · PressLab'
  }
  function jump(x) {
    if(__PAGES__){
      if(x.id!==ex.id)location.hash=x.id
      toggle(false)
      return
    }
    if (x.id !== ex.id) history.pushState(null, '', '#' + x.id)
    select(x)
    requestAnimationFrame(() =>
      document.querySelector('.entry.current')?.scrollIntoView({ block: 'nearest' }),
    )
  }
  useEffect(() => {
    const pop = () => {if(!__PAGES__)select(fromHash())},
      esc = (e) => {
        if (e.key === 'Escape') toggle(false)
      }
    window.addEventListener('popstate', pop)
    window.addEventListener('keydown', esc)
    document.title = ex.name + ' · PressLab'
    const entry = document.querySelector<HTMLElement>('.entry.current')
    if (entry?.parentElement) {
      const first = entry.previousElementSibling?.previousElementSibling || entry.parentElement.firstElementChild
      if (first) entry.parentElement.scrollTop = first.getBoundingClientRect().top - entry.parentElement.getBoundingClientRect().top
    }
    return () => {
      window.removeEventListener('popstate', pop)
      window.removeEventListener('keydown', esc)
    }
  }, [])
  function store(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value))
      return true
    } catch {
      err('Unable to save in this browser.')
      return false
    }
  }
  function save() {
    const next = savedHere ? saved.filter((id) => id !== ex.id) : [...saved, ex.id]
    if (store('presslab.saved', next)) bookmark(next)
  }
  function clear() {
    setGroup('All')
    filter('All')
    search('')
    setOnly(false)
  }
  const scrollToPlayer = () => {
    if (innerWidth < 1100)
      requestAnimationFrame(() => document.querySelector('.player')?.scrollIntoView({ block: 'start' }))
  }
  const pos = list.findIndex(x=>x.id===ex.id)
  const syncDate = status.updated
    ? new Date(status.updated * 1000).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : ''
  return (
    <>
      <header>
        <a className="brand" href="./">
          <img src="./mark.svg" alt="" />
          <strong>PRESSLAB</strong>
        </a>
        <div className="title">Exercise library</div>
        <button className="connection" aria-label="Library updates" onClick={() => open('sync')}>
          {status.busy ? loading : <Cloud />}
          <span>{status.busy ? 'Updating…' : __PAGES__ ? items.length + ' exercises' : 'Local preview'}</span>
          <ChevronDown />
        </button>
        <button
          className="primary notes"
          onClick={() => {
            write(stored(noteKey, ''))
            err('')
            open('notes')
          }}
        >
          <StickyNote /> <span>My notes</span>
        </button>
      </header>
      <div className="shell">
        {drawer && (
          <button className="dimmer" aria-label="Close library" onClick={() => toggle(false)} />
        )}
        {!embedded&&<aside className={drawer ? 'open' : ''}>
          <div className="filters">
            <div className="row">
              <h2>
                Exercises <sup>{list.length}</sup>
              </h2>
              <button
                className="icon"
                aria-label="Saved exercises"
                title="Saved exercises"
                aria-pressed={only}
                onClick={() => setOnly(!only)}
              >
                <Bookmark fill={only ? 'currentColor' : 'none'} />
              </button>
              <button className="icon hideDesk" aria-label="Close panel" onClick={() => toggle(false)}>
                <X />
              </button>
            </div>
            <div className="search">
              <Search />
              <input
                type="search"
                placeholder="Search exercises"
                aria-label="Search exercises"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </div>
            <div className="filtersGroup">
              {groups.map((g) => (
                <button
                  key={g}
                  aria-pressed={g === group}
                  onClick={() => {
                    setGroup(g)
                    filter('All')
                  }}
                >
                  {g}
                </button>
              ))}
            </div>
            <div className="select">
              <SlidersHorizontal />
              <select
                aria-label="Filter by category"
                value={body}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="All">All categories</option>
                {categories.map((s: string) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </div>
          </div>
          <div className="entries" key={group + body + query + only}>
            {list.map((x) => (
              <button
                key={x.id}
                className={'entry' + (x.id === ex.id ? ' current' : '')}
                aria-current={x.id === ex.id}
                onClick={() => jump(x)}
              >
                {!__PAGES__&&<img src={media(x, '-thumb.jpg')} alt="" loading="lazy" />}
                <div>
                  <strong>{translated(x)}</strong>
                  <small>
                    {x.group} · {groupName(x.bodyPart)}
                  </small>
                </div>
                {saved.includes(x.id) ? (
                  <Bookmark fill="currentColor" />
                ) : x.id === ex.id ? (
                  <ChevronRight />
                ) : null}
              </button>
            ))}
            {!list.length && (
              <div className="empty">
                <p>{only ? 'No saved exercises match.' : 'No matching exercises.'}</p>
                <button className="outline" onClick={clear}>
                  Clear filters
                </button>
              </div>
            )}
          </div>
        </aside>}
        <main>
          <div className="heading">
            <div>
              <div className="crumb">
                <button className="hideDesk" onClick={() => __PAGES__?location.assign('./'):toggle(true)}>
                  {__PAGES__?<ArrowLeft/>:<List/>}
                  {items.length} exercises
                </button>
                <span>{ex.group}</span>
                <ChevronRight />
                {groupName(ex.bodyPart)}
              </div>
              <h1>{translated(ex)}</h1>
              <div className="info">
                <strong>{ex.level}</strong>
                <span>{ex.equipment.join(' · ')}</span>
              </div>
            </div>
            <div className="inline actions">
              <button
                className="icon outline"
                onClick={save}
                aria-pressed={savedHere}
                title="Save exercise"
                aria-label="Save exercise"
              >
                <Bookmark fill={savedHere ? 'currentColor' : 'none'} />
              </button>
              <button
                className="icon outline"
                aria-label="Files"
                title="Exercise files"
                onClick={() => open('files')}
              >
                <Download />
              </button>
              <div className="arrows">
                <button
                  className="icon outline"
                  aria-label="Previous exercise"
                  disabled={pos < 1}
                  onClick={() => jump(list[pos - 1])}
                >
                  <ChevronLeft />
                </button>
                <button
                  className="icon outline"
                  aria-label="Next exercise"
                  disabled={pos < 0 || pos === list.length - 1}
                  onClick={() => jump(list[pos + 1])}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
          </div>
          <div className="workspace">
            <section className="left">
              <Player {...{ ex, who, setWho, clip, pair, setPair }} />
              {__PAGES__&&!embedded&&<div className="trainBar">
              {stored('presslab.training.v1',null)?.active&&<a href="./train.html">Resume workout</a>}
              <a className="trainAdd" href={'./train.html?add='+encodeURIComponent(ex.id)}>+ Add to workout</a>
              </div>}
              <div className="metric">
                {[
                  [ex.plan.setsLabel || 'Sets', ex.plan.sets],
                  [ex.plan.repsLabel || 'Reps', ex.plan.reps],
                  ['Rest', ex.plan.rest],
                ]
                  .filter((a) => a[1] != null)
                  .map(([k, v]) => (
                    <div key={k}>
                      <span>{k}</span>
                      <strong>{v}</strong>
                    </div>
                  ))}
              </div>
              <div className="targets">
                <Dumbbell />
                <div>
                  <h3>Muscles worked</h3>
                  <p>{ex.muscles.join(' · ')}</p>
                </div>
              </div>
              {ex.why && <p className="extra">{ex.why}</p>}
              {ex.feel && <p className="extra">{ex.feel}</p>}
              {ex.props?.length > 0 && (
                <details>
                  <summary>Props &amp; alternatives</summary>
                  {ex.props.map((p, i) => (
                    <p key={i}>
                      <b>{p.name}</b> · {p.home}
                    </p>
                  ))}
                </details>
              )}
            </section>
            <Details
              {...{ ex, who, clip, pair, tab, setTab }}
              choose={(c) => {
                choose(c)
                scrollToPlayer()
              }}
              setPair={(p) => {
                setPair(p)
                if (p) scrollToPlayer()
              }}
            />
          </div>
        </main>
      </div>
      {dialog && (
        <Modal close={() => open('')}>
          {dialog === 'notes' ? (
            <>
              <h2>My notes</h2>
              <p>{translated(ex)}</p>
              <textarea
                rows={7}
                value={notes}
                placeholder="Add a reminder for this exercise…"
                onChange={(e) => write(e.target.value)}
              />
              <p>Saved in this browser only.</p>
              {error && <p role="alert">{error}</p>}
              <button
                className="primary"
                onClick={() => {
                  if (store(noteKey, notes)) open('')
                }}
              >
                Save notes
              </button>
            </>
          ) : dialog === 'files' ? (
            <>
              <h2>Exercise files</h2>
              <p>
                {translated(ex)} · Version {ex.version}
              </p>
              {__PAGES__?<PublicFiles ex={ex}/>:<>{['man', 'woman'].flatMap((w) =>
                (ex.usdz ? ['glb', 'usdz'] : ['glb']).map((ext) => (
                  <a className="file" download href={media(ex, '-' + w + '.' + ext)} key={w + ext}>
                    {label(w)} · {ext.toUpperCase()}
                    <Download />
                  </a>
                )),
              )}
              <a className="file" download href={media(ex, '.json')}>
                Exercise data · JSON
                <Download />
              </a></>}
            </>
          ) : (
            <>
              <h2>Library updates</h2>
              <p>{__PAGES__?'Published':'Loaded'} {syncDate}{__PAGES__?'':' from Gym Exercise 3D'}.</p>
              <div className="totals">
                {groups.slice(1).map((g) => (
                  <span key={g}>
                    {g} <b>{items.filter((e) => e.group === g).length}</b>
                  </span>
                ))}
              </div>
              {status.message && <p role="status">{status.message}</p>}
              {__PAGES__?<><p>PressLab checks for published exercises when you return to this page and every minute while it’s open.</p>
              <button className="primary" onClick={onSync}><RefreshCw/>Check for updates</button></>:<>
              <p>This preview uses local archives. GitHub Actions publishes the shared exercise library independently.</p>
              <button className="primary" onClick={onSync}>Open live library</button>
              </>}
              {pending.length > 0 && (
                <details>
                  <summary>Incomplete folders ({pending.length})</summary>
                  {pending.map((p) => (
                    <p key={p.group + p.id}>
                      {p.group} · {label(p.id)}
                    </p>
                  ))}
                </details>
              )}
            </>
          )}
        </Modal>
      )}
    </>
  )
}

function App() {
  const [data, set] = useState<any>(null),
    [failure, fail] = useState(false)
  const [slug,change]=useState(pageHash().slice(1))
  const [detail,show]=useState<any>(null)
  function refresh() {
    fail(false)
    fetch(__PAGES__?'./library.json?rev='+Date.now():'/api/library',{cache:'no-store'})
      .then((r) => r.json())
      .then((d) => {
        if (!d.items?.length) throw Error()
        set(d)
        fail(false)
      })
      .catch(() => {
        const saved = __PAGES__ && stored('presslab.directory',null)
        if(saved?.items?.length){set(saved);fail(false)}
        else fail(true)
      })
  }
  useEffect(()=>{
    if(!__PAGES__){refresh();return}
    const route=()=>{change(pageHash().slice(1));fail(false);window.scrollTo(0,0)}
    window.addEventListener('hashchange',route)
    if(!embedded)refresh()
    return ()=>window.removeEventListener('hashchange',route)
  },[])
  const current=data?.items.find(x=>x.id===slug)
  useEffect(()=>{
    if(!__PAGES__||(!data&&!embedded))return
    if(!/^[a-z0-9-]+$/.test(slug)||(!embedded&&!current)){
      if(embedded)fail(true)
      else location.replace('./')
      return
    }
    const controller=new AbortController()
    const revision=embedded?new URLSearchParams(pageSearch).get('v'):current.revision
    fetch('./media/'+slug+'/detail.json?v='+encodeURIComponent(revision||Date.now()),{signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error();return r.json()})
      .then(ex=>{
        if(controller.signal.aborted)return
        if(ex.id!==slug||!ex.models||!ex.clips?.length)throw Error()
        if(embedded)set({items:[ex],pending:[],status:{version:ex.revision}})
        show(ex);fail(false)
      }).catch(()=>{if(!controller.signal.aborted)fail(true)})
    return ()=>controller.abort()
  },[slug,embedded?null:current?.revision])
  async function checkUpdates(manual=false){
    if(!data||document.hidden||(!manual&&document.querySelector('dialog[open]')))return
    try{
      const r=await fetch('./latest.json?t='+Date.now(),{cache:'no-store'})
      if(!r.ok)throw Error()
      const next=await r.json()
      if(next.version&&next.version!==data.status.version){
        const res=await fetch('./library.json?rev='+next.version,{cache:'no-store'})
        const incoming=await res.json()
        if(!incoming.items?.length||incoming.status.version!==next.version||incoming.status.updated<data.status.updated)throw Error()
        if(!manual&&document.querySelector('dialog[open]'))return
        set(incoming)
      }else if(manual)set(d=>({...d,status:{...d.status,message:'You have the latest published exercises.'}}))
    }catch{
      if(manual)set(d=>({...d,status:{...d.status,message:'Couldn’t check for updates. Please try again.'}}))
    }
  }
  useEffect(()=>{
    if(!__PAGES__||embedded||!data)return
    const check=()=>checkUpdates()
    const timer=setInterval(check,60000)
    document.addEventListener('visibilitychange',check)
    window.addEventListener('pageshow',check);window.addEventListener('online',check)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',check);window.removeEventListener('pageshow',check);window.removeEventListener('online',check)}
  },[data])
  function onSync() {
    if(__PAGES__)return checkUpdates(true)
    window.open("https://harishkuramsetty.github.io/presslab/","_blank","noopener")
  }
  useEffect(()=>{if(failure) nativeSend('ready')},[failure])
  if (failure)
    return (
      <div className="empty">
        <h2>Library unavailable</h2>
        <p>{__PAGES__?'Check your internet connection and try again.':'Check that the PressLab server is running and the files have been imported.'}</p>
        <button className="outline" onClick={__PAGES__?()=>location.reload():refresh}>
          Retry
        </button>
      </div>
    )
  return data && (!__PAGES__||detail?.id===slug) ? (
    <Content key={__PAGES__?detail.id+detail.revision:data.status.updated} detail={detail} {...data} {...{ onSync }} />
  ) : (
    <LaunchScreen/>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
