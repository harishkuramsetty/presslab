import * as T from 'three'
import {readModel} from './media'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

// Sample the whole motion once, so camera framing stays steady through the rep.
function motionEnvelope(root, mixer, duration) {
  const points = [],
    p = new T.Vector3()
  for (let n = 0; n <= 10; n++) {
    mixer.setTime((duration * n) / 10)
    root.updateMatrixWorld(true)
    root.traverseVisible((mesh) => {
      if (!mesh.isMesh || /Shadow|Floor/.test(mesh.name)) return
      const count = mesh.geometry.attributes.position.count
      const step = Math.max(1, Math.floor(count / 420))
      for (let i = 0; i < count; i += step) {
        mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld)
        if (Number.isFinite(p.lengthSq())) points.push(p.clone())
      }
    })
  }
  mixer.setTime(0)
  return points
}

function dispose(root) {
  const resources = new Set()
  root.traverse((o) => {
    if (o.isMesh) {
      resources.add(o.geometry)
      resources.add(o.material)
      if (o.skeleton) resources.add(o.skeleton)
      for (const value of Object.values(o.material)) if (value?.isTexture) resources.add(value)
    }
  })
  resources.forEach((v) => {
    v.dispose()
    v.image?.close?.()
  })
}

export function mountViewer(canvas, notify) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.setClearColor(0xffffff, 0)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(25.2, 1, 0.1, 50)
  const light = new T.DirectionalLight(0xfffaf2, 2.25)
  scene.add(new T.HemisphereLight(0xffffff, 0xafb4c0, 1.6), light, light.target)
  const aim = new T.Vector3(),
    direction = new T.Vector3(),
    origin = new T.Vector3()
  const loader = new GLTFLoader()
  let model,
    exercise,
    mixer,
    action,
    controller,
    bounds = [],
    plates = [],
    clip,
    turn = 40,
    tilt = 15,
    scale = 1
  let time = 0,
    playing = false,
    speed = 1,
    raf = 0,
    last = 0,
    sent = -Infinity,
    dirty = true,
    dead = false
  let generation = 0,
    front = 180
  function orient() {
    if (!bounds.length) return
    const az = T.MathUtils.degToRad(turn),
      el = T.MathUtils.degToRad(tilt)
    direction.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el))
    camera.position.copy(origin).addScaledVector(direction, 6)
    camera.lookAt(origin)
    const right = new T.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const up = new T.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
    const v = new T.Vector3()
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity
    for (const p of bounds) {
      v.subVectors(p, origin)
      const z = 6 - v.dot(direction)
      const x = v.dot(right) / z,
        y = v.dot(up) / z
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
    aim
      .copy(origin)
      .addScaledVector(right, 3 * (minX + maxX))
      .addScaledVector(up, 3 * (minY + maxY))
    camera.position.copy(aim).addScaledVector(direction, 6)
    camera.lookAt(aim)
    camera.zoom =
      (scale * 0.88 * 2 * Math.tan((Math.PI * camera.fov) / 360)) /
      Math.max(maxY - minY, (maxX - minX) / camera.aspect, 0.04)
    camera.updateProjectionMatrix()
    light.target.position.copy(aim)
    light.position
      .copy(direction)
      .addScaledVector(right, -0.7)
      .add(new T.Vector3(0, 1.6, 0))
      .multiplyScalar(4)
      .add(aim)
    const fade = T.MathUtils.smoothstep(Math.abs(direction.x), 0.72, 0.92)
    for (const [mat, side] of plates) {
      mat.opacity = (side === 'L') === direction.x > 0 ? 1 - 0.8 * fade : 1
      mat.depthWrite = mat.opacity > 0.98
    }
    dirty = true
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!h || !w) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    orient()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  function preset(name) {
    if (!exercise) return
    const home = exercise.home
    ;[turn, tilt] = { Side: [90, 5], Front: [front, 9], Top: [180, 89.8], Back: [180 - front, 9] }[
      name
    ] || [home.turn, home.tilt]
    scale = 1
    orient()
  }
  function select(id) {
    if (!model) return
    const anim = T.AnimationClip.findByName(model.animations, id)
    if (!anim) throw Error('Missing clip')
    mixer.stopAllAction()
    action = mixer.clipAction(anim).reset().setLoop(T.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    bounds = motionEnvelope(model.scene, mixer, anim.duration)
    origin.copy(new T.Box3().setFromPoints(bounds).getCenter(new T.Vector3()))
    action.reset().play()
    clip = id
    time = 0
    sent = -Infinity
    dirty = true
    orient()
  }
  function unload() {
    controller?.abort()
    if (model) {
      scene.remove(model.scene)
      dispose(model.scene)
    }
    model = mixer = action = null
    plates = []
    bounds = []
    renderer.clear()
  }
  async function load(ex, who, id) {
    const token = ++generation
    unload()
    controller = new AbortController()
    exercise = ex
    try {
      const bytes = await readModel(ex,who,controller.signal,progress=>{
        if(token===generation&&!dead) notify({progress})
      })
      if(token!==generation||dead)return
      const g = await loader.parseAsync(bytes, '')
      if (token !== generation || dead) {
        dispose(g.scene)
        return
      }
      model = g
      const left = g.scene.getObjectByName('upperarm_l_0'),
        right = g.scene.getObjectByName('upperarm_r_0')
      front = left && right && left.position.x < right.position.x ? 0 : 180
      model.scene.traverse((m) => {
        if (!m.isMesh) return
        m.frustumCulled = false
        if (/^(BarPath|Marker|Under)/i.test(m.name)) {
          m.visible = false
          return
        }
        if (m.name.startsWith('FloorShadow')) {
          const old = m.material
          m.material = new T.MeshBasicMaterial({ map: old.map, transparent: true, depthWrite: false })
          old.dispose()
        }
        if (m.material.map) m.material.map.anisotropy = 4
        const side = m.name.match(/Plate([LR])/)
        if (side) {
          m.material.transparent = true
          plates.push([m.material, side[1]])
        }
      })
      scene.add(model.scene)
      mixer = new T.AnimationMixer(model.scene)
      select(id)
      preset('3/4')
      resize()
      renderer.render(scene, camera)
      requestAnimationFrame(() => {
        if (token === generation && !dead && model) notify({ready: true, progress: 1, time: 0})
      })
    } catch (error) {
      if (token === generation && !dead) {
        unload()
        notify({ error: true })
        console.error(error)
      }
    }
  }
  function draw(t) {
    raf = requestAnimationFrame(draw)
    const dt = Math.min((t - last) / 1000, 0.08)
    last = t
    if (!model || !action || document.hidden || (!dirty && !playing)) return
    if (playing) time = (time + dt * speed) % exercise.repDuration
    action.paused = false
    mixer.setTime((time * action.getClip().duration) / exercise.repDuration)
    renderer.render(scene, camera)
    if (t - sent > 65 || dirty) {
      notify({ time, clip })
      sent = t
    }
    dirty = false
  }
  raf = requestAnimationFrame(draw)
  const touches = new Map()
  const span = () => {
    let [a, b] = [...touches.values()]
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    touches.set(e.pointerId, e)
  }
  canvas.onpointermove = (e) => {
    const prev = touches.get(e.pointerId)
    if (!prev || !model) return
    const old = touches.size > 1 ? span() : 0
    touches.set(e.pointerId, e)
    if (old) scale = T.MathUtils.clamp((scale * span()) / old, 0.5, 4)
    else {
      const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY
      const rotated = canvas.closest('.expanded') && window.matchMedia('(orientation: portrait)').matches
      turn += (rotated ? dy : dx) * 0.48
      tilt = T.MathUtils.clamp(tilt + (rotated ? -dx : dy) * 0.35, -12, 89.9)
    }
    notify({ manual: true })
    orient()
  }
  canvas.onlostpointercapture =
    canvas.onpointercancel =
    canvas.onpointerup =
      (e) => touches.delete(e.pointerId)
  canvas.onwheel = (e) => {
    if (!e.ctrlKey) return
    e.preventDefault()
    scale = T.MathUtils.clamp(scale * Math.exp(-e.deltaY * 0.012), 0.5, 4)
    orient()
  }
  const failed = (e) => {
    e.preventDefault()
    notify({ error: true })
  }
  canvas.addEventListener('webglcontextlost', failed)
  return {
    load,
    select,
    preset,
    seek(t) {
      time = Math.min(t, exercise.repDuration - 0.001)
      dirty = true
    },
    controls(run, rate) {
      playing = run
      speed = rate
    },
    close() {
      dead = true
      observer.disconnect()
      cancelAnimationFrame(raf)
      canvas.removeEventListener('webglcontextlost', failed)
      unload()
      renderer.dispose()
    },
  }
}
