import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Html, Line, OrbitControls, Stars } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { Vault } from '../lib/parse'
import type { Layout } from '../lib/layout'
import { BlackHole } from './BlackHole'
import { Comets, GalaxyDust, Nebulae } from './Cosmos'
import { fps } from '../lib/fps'

export interface GalaxyProps {
  vault: Vault
  layout: Layout
  focus: string | null
  hovered: number | null
  showLabels: boolean
  showOrbits: boolean
  resetKey: number
  /** note id → time (performance.now()/1000) it changed on disk */
  flashes: Record<string, number>
  fpsLimit: number
  /** A full-screen blurred overlay hides the galaxy: render just enough to keep the blur alive. */
  covered: boolean
  /** Galaxy motion speed multiplier (0 = still, 1 = default). */
  speed: number
  /** A panel covers the right side: shift the view left so the focused cluster stays visible. */
  sidePanel: boolean
  /** Move a note into another group (drag & drop). */
  onMove: (id: string, group: string) => void
  onFocus: (cluster: string) => void
  onHover: (i: number | null, x: number, y: number) => void
  onOpen: (id: string) => void
  onHome: () => void
}

export const HOME_CAM = new THREE.Vector3(0, 42, 118)
const INTRO_CAM = new THREE.Vector3(-60, 160, 380)
const Y = new THREE.Vector3(0, 1, 0)

// Current galaxy spin angle, shared by the scene, the camera rig and cluster picking.
const spin = { angle: 0, dragging: false }
const worldCenter = (c: { center: [number, number, number] }) => new THREE.Vector3(...c.center).applyAxisAngle(Y, spin.angle)

export const Galaxy = memo(function Galaxy(p: GalaxyProps) {
  const labelEls = useRef<(HTMLButtonElement | null)[]>([])
  return (
    <>
    <Canvas
      camera={{ position: INTRO_CAM.toArray(), fov: 50, near: 0.1, far: 2000 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'default' }}
      dpr={[1, 1.5]}
      raycaster={{ params: { Points: { threshold: 0.55 } } } as never}
      onPointerMissed={(e) => missed.current?.(e)}
      frameloop="never"
    >
      <FrameDriver limit={p.fpsLimit} covered={p.covered} />
      {/* Opaque black background: a transparent canvas showed additive layers as black squares */}
      <color attach="background" args={['#000']} />
      <Stars radius={260} depth={80} count={5000} factor={3.2} saturation={0} fade speed={0.3} />
      <BlackHole onHome={p.onHome} />
      <GalaxyDust speed={p.speed} />
      <Comets />
      {p.showOrbits && <Orbits />}
      <Spin speed={p.speed} paused={!!p.focus || p.hovered != null}>
      <Nebulae layout={p.layout} focus={p.focus} />
      <Constellation {...p} />
      </Spin>
      <ClusterPicker {...p} />
      <CameraRig {...p} />
      <FpsMeter />
      <OrbitControls makeDefault enableDamping dampingFactor={0.06} rotateSpeed={0.5} zoomSpeed={0.8} minDistance={6} maxDistance={400} />
      {p.showLabels && <LabelTracker layout={p.layout} els={labelEls} />}
    </Canvas>
    {p.showLabels && (
      <div className="absolute inset-0 z-10 pointer-events-none overflow-hidden">
        {p.layout.clusters.map((c, i) => (
          <button
            key={c.name}
            ref={(el) => { labelEls.current[i] = el }}
            onClick={() => p.onFocus(c.name)}
            className="absolute left-0 top-0 pointer-events-auto text-center whitespace-nowrap select-none transition-opacity duration-500 group"
            style={{ opacity: p.focus && p.focus !== c.name ? 0.18 : 1, visibility: 'hidden' }}
          >
            <div className="text-[13px] font-medium text-[#F5F5F7] group-hover:text-white tracking-wide">{c.name}</div>
            <div className="text-[11px] text-[#8E8E93]">{groupCount(p.vault, c.name)}</div>
          </button>
        ))}
      </div>
    )}
    </>
  )
})

// Cluster labels as plain DOM over the canvas, moved only when they shift by a whole pixel.
// (drei <Html> rewrote every label's sub-pixel transform each frame: ~28% of a CPU core at 165 fps.)
function LabelTracker({ layout, els }: { layout: Layout; els: React.RefObject<(HTMLButtonElement | null)[]> }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const last = useRef<string[]>([])
  const v = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => { last.current = [] }, [layout]) // new vault → new buttons, place them all again
  useFrame(() => {
    camera.updateMatrixWorld() // controls/rig moved it this frame; project with the pose about to be rendered
    layout.clusters.forEach((c, i) => {
      const el = els.current[i]
      if (!el) return
      v.set(c.center[0], c.center[1] + c.radius * 0.6, c.center[2]).applyAxisAngle(Y, spin.angle).project(camera)
      const t = v.z > 1 ? '' : `translate(${Math.round(((v.x + 1) / 2) * size.width)}px,${Math.round(((1 - v.y) / 2) * size.height)}px) translate(-50%,-50%)`
      if (t === last.current[i]) return
      last.current[i] = t
      el.style.visibility = t ? 'visible' : 'hidden'
      if (t) el.style.transform = t
    })
  })
  return null
}

function groupCount(v: Vault, name: string) {
  const notes = v.groups.find((g) => g.name === name)?.notes ?? []
  const ideas = notes.filter((n) => n.kind === 'idea').length
  return `${notes.length - ideas} notes${ideas ? ` · ${ideas} ideas` : ''}`
}

// Slowly turns the constellation around the black hole; pauses while focused or hovering.
function Spin({ speed, paused, children }: { speed: number; paused: boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    if (!paused && !spin.dragging) spin.angle += dt * 0.012 * speed
    ref.current!.rotation.y = spin.angle
  })
  return <group ref={ref}>{children}</group>
}

// A click that misses every star but lands on a cluster's screen footprint zooms into that cluster.
function ClusterPicker({ layout, focus, onFocus }: GalaxyProps) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    const onMissed = (e: MouseEvent) => {
      const rect = gl.domElement.getBoundingClientRect()
      const px = (v: THREE.Vector3) => {
        const p = v.clone().project(camera)
        return [(p.x + 1) / 2 * rect.width, (1 - p.y) / 2 * rect.height, p.z] as const
      }
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
      let best: string | null = null
      let bestScore = Infinity
      for (const c of layout.clusters) {
        const w = worldCenter(c)
        const [x, y, z] = px(w)
        if (z > 1) continue // behind the camera
        const [ex] = px(w.clone().addScaledVector(right, c.radius))
        const r = Math.max(Math.abs(ex - x) * 1.15, 24) // generous footprint, at least 24 px
        const score = Math.hypot(e.clientX - rect.left - x, e.clientY - rect.top - y) / r
        if (score < 1 && score < bestScore) { best = c.name; bestScore = score }
      }
      if (best && best !== focus) onFocus(best)
    }
    missed.current = onMissed
  }, [camera, gl, layout, focus, onFocus])
  return null
}
export const missed: { current: ((e: MouseEvent) => void) | null } = { current: null }

// Renders at the chosen frame cap, synced to the display (rAF), skipping frames to stay under the cap.
// Power saving: half the cap (min 30) after a few seconds without input, 30 fps while the window isn't focused,
// 15 fps under a full-screen overlay, nothing at all while it's hidden or minimised.
let lastInput = 0
const IDLE_MS = 4000
function FrameDriver({ limit, covered }: { limit: number; covered: boolean }) {
  const advance = useThree((s) => s.advance)
  useEffect(() => {
    const poke = () => (lastInput = performance.now())
    const evs = ['pointermove', 'pointerdown', 'wheel', 'keydown'] as const
    evs.forEach((e) => window.addEventListener(e, poke, { passive: true }))
    poke()
    let next = 0, raf = 0
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const cap = covered ? Math.min(limit, 15)
        : !document.hasFocus() ? Math.min(limit, 30)
        : now - lastInput > IDLE_MS ? Math.min(limit, Math.max(30, limit / 2))
        : limit
      if (now < next - 1) return
      next = Math.max(next + 1000 / cap, now) // keep the ideal timeline, but never queue up a burst
      advance(now / 1000) // R3F wants seconds in "never" mode
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); evs.forEach((e) => window.removeEventListener(e, poke)) }
  }, [advance, limit, covered])
  return null
}

function FpsMeter() {
  const acc = useRef({ t: 0, n: 0 })
  useFrame((_, dt) => {
    acc.current.t += dt
    acc.current.n++
    if (acc.current.t >= 0.5) {
      fps.set(Math.round(acc.current.n / acc.current.t))
      acc.current = { t: 0, n: 0 }
    }
  })
  return null
}

function Orbits() {
  const rings = useMemo(
    () =>
      [
        [52, 0.9, 0.18, 0.1],
        [74, 0.75, -0.12, 0.9],
        [96, 0.6, 0.3, 2.1],
        [124, 0.82, -0.22, 3.0],
      ].map(([r, squash, tilt, rot]) => {
        const pts: THREE.Vector3[] = []
        for (let i = 0; i <= 256; i++) {
          const a = (i / 256) * Math.PI * 2
          pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r * squash).applyEuler(new THREE.Euler(tilt, rot, 0)))
        }
        return pts
      }),
    [],
  )
  return (
    <>
      {rings.map((pts, i) => (
        <Line key={i} points={pts} color={i % 2 ? '#c9a46a' : '#ffffff'} lineWidth={0.6} transparent opacity={0.09} depthWrite={false} />
      ))}
    </>
  )
}

const starVert = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aPhase;
  attribute float aFlash;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uScale;
  uniform float uTime;
  uniform float uIntro;
  void main() {
    vColor = aColor;
    // Each star twinkles on its own rhythm; stars fade in one by one at startup.
    float tw = 0.82 + 0.18 * sin(uTime * (0.8 + aPhase * 1.7) + aPhase * 40.0);
    vAlpha = aAlpha * tw * smoothstep(aPhase * 0.7, aPhase * 0.7 + 0.3, uIntro);
    // A note that just changed on disk flares amber and pulses, fading over ~10 s.
    float age = uTime - aFlash;
    float fl = aFlash > 0.0 && age >= 0.0 ? exp(-age * 0.3) * (0.65 + 0.35 * sin(age * 5.0)) : 0.0;
    vColor = mix(vColor, vec3(1.0, 0.72, 0.3), fl);
    vAlpha = max(vAlpha, fl);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale * (0.9 + 0.1 * tw) * (1.0 + fl * 3.0) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`
const starFrag = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float core = smoothstep(0.28, 0.0, d);
    float glow = exp(-d * 4.0) * 0.6;
    float a = (core + glow) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * a, a);
  }`

function Constellation({ vault, layout, focus, hovered, flashes, onHover, onOpen, onMove }: GalaxyProps) {
  const n = vault.notes.length
  const size = useThree((s) => s.size)

  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(layout.positions, 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1))
    g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n), 1))
    g.setAttribute('aPhase', new THREE.BufferAttribute(Float32Array.from({ length: n }, () => Math.random()), 1))
    g.setAttribute('aFlash', new THREE.BufferAttribute(new Float32Array(n), 1))
    g.computeBoundingSphere()
    return g
  }, [layout, n])

  const edgeGeom = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(layout.positions, 3))
    g.setIndex(new THREE.BufferAttribute(layout.edges, 1))
    return g
  }, [layout])

  // Neighbours of the hovered star, for highlighting.
  const neighbours = useMemo(() => {
    if (hovered == null) return null
    const note = vault.notes[hovered]
    return new Set([...note.links, ...note.backlinks].map((id) => layout.index.get(id)!))
  }, [hovered, vault, layout])

  const hoverEdges = useMemo(() => {
    const out: number[] = []
    if (hovered == null) return null
    for (let i = 0; i < layout.edges.length; i += 2)
      if (layout.edges[i] === hovered || layout.edges[i + 1] === hovered) out.push(layout.edges[i], layout.edges[i + 1])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(layout.positions, 3))
    g.setIndex(out)
    return g
  }, [hovered, layout])

  const focusEdges = useMemo(() => {
    if (!focus) return null
    const out: number[] = []
    for (let i = 0; i < layout.edges.length; i += 2) {
      const a = vault.notes[layout.edges[i]].group, b = vault.notes[layout.edges[i + 1]].group
      if (a === focus || b === focus) out.push(layout.edges[i], layout.edges[i + 1])
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(layout.positions, 3))
    g.setIndex(out)
    return g
  }, [focus, vault, layout])

  useEffect(() => {
    const fl = geom.getAttribute('aFlash') as THREE.BufferAttribute
    vault.notes.forEach((note, i) => fl.setX(i, flashes[note.id] ?? 0))
    fl.needsUpdate = true
  }, [geom, vault, flashes])

  useEffect(() => {
    const col = geom.getAttribute('aColor') as THREE.BufferAttribute
    const sz = geom.getAttribute('aSize') as THREE.BufferAttribute
    const al = geom.getAttribute('aAlpha') as THREE.BufferAttribute
    vault.notes.forEach((note, i) => {
      const degree = note.links.length + note.backlinks.length
      const dim = focus && note.group !== focus
      const idea = note.kind === 'idea'
      let c: [number, number, number] = idea ? [0.78, 0.62, 1] : degree > 6 ? [1, 0.97, 0.9] : [0.86, 0.89, 0.95]
      let s = idea ? 0.9 : 1.1 + Math.sqrt(degree) * 0.55
      let a = dim ? 0.08 : 0.95
      if (hovered != null) {
        if (i === hovered) { c = [1, 1, 1]; s *= 2.2; a = 1 }
        else if (neighbours?.has(i)) { c = [0.55, 0.92, 1]; s *= 1.5; a = 1 }
        else a *= 0.45
      }
      col.setXYZ(i, ...c)
      sz.setX(i, s)
      al.setX(i, a)
    })
    col.needsUpdate = sz.needsUpdate = al.needsUpdate = true
  }, [geom, vault, focus, hovered, neighbours])

  const uniforms = useMemo(() => ({ uScale: { value: 1 }, uTime: { value: 0 }, uIntro: { value: 0 } }), [])
  const hoverMat = useRef<THREE.LineBasicMaterial>(null)
  const starMat = useRef<THREE.ShaderMaterial>(null)
  // R3F copies the uniforms object into the material, so per-frame values go through the material itself.
  useFrame((_, dt) => {
    const u = starMat.current!.uniforms
    u.uTime.value = performance.now() / 1000
    u.uIntro.value = Math.min(1, u.uIntro.value + dt / 2.5)
    u.uScale.value = size.height * 0.9 * Math.min(window.devicePixelRatio, 1.5)
    // Highlighted links breathe while hovering.
    if (hoverMat.current) hoverMat.current.opacity = 0.55 + 0.3 * Math.sin(u.uTime.value * 4)
  })

  // Drag a star onto another cluster to move the note there.
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null
  const { camera, gl, raycaster } = useThree()
  const drag = useRef<{ i: number; x: number; y: number; orig: number[]; moved: boolean } | null>(null)
  const justDragged = useRef(false)
  const [dropTarget, setDropTarget] = useState<{ name: string; pos: [number, number, number] } | null>(null)
  const geoms = [geom, edgeGeom, hoverEdges, focusEdges]

  const setPos = (i: number, p: ArrayLike<number>) => {
    layout.positions.set(p, i * 3)
    for (const g of geoms) if (g) g.getAttribute('position').needsUpdate = true
  }
  const nearestCluster = (local: THREE.Vector3) => {
    let best: (typeof layout.clusters)[number] | null = null, bestD = Infinity
    for (const c of layout.clusters) {
      const d = local.distanceTo(new THREE.Vector3(...c.center)) / (c.radius * 1.6 + 3)
      if (d < 1 && d < bestD) { best = c; bestD = d }
    }
    return best
  }

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current
      if (!d) return
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return
      d.moved = spin.dragging = true
      onHover(null, 0, 0)
      const rect = gl.domElement.getBoundingClientRect()
      raycaster.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camera)
      const world = new THREE.Vector3(...d.orig).applyAxisAngle(Y, spin.angle)
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), world)
      const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3())
      if (!hit) return
      const local = hit.applyAxisAngle(Y, -spin.angle)
      setPos(d.i, local.toArray())
      const target = nearestCluster(local)
      setDropTarget(target && target.name !== vault.notes[d.i].group ? { name: target.name, pos: target.center } : null)
    }
    const up = () => {
      const d = drag.current
      drag.current = null
      if (controls) controls.enabled = true
      if (!d?.moved) return
      spin.dragging = false
      justDragged.current = true
      setTimeout(() => (justDragged.current = false), 50)
      const local = new THREE.Vector3().fromArray(layout.positions, d.i * 3)
      const target = nearestCluster(local)
      setDropTarget(null)
      const note = vault.notes[d.i]
      setPos(d.i, d.orig) // the reload after the move puts it in its new home
      if (target && target.name !== note.group) onMove(note.id, target.name)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  })

  const pick = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    const i = e.index!
    if (focus && vault.notes[i].group !== focus) return
    onHover(i, e.nativeEvent.clientX, e.nativeEvent.clientY)
  }

  return (
    <>
      <lineSegments geometry={edgeGeom}>
        <lineBasicMaterial color="#cfd8ff" transparent opacity={focus ? 0.02 : 0.045} depthWrite={false} blending={THREE.AdditiveBlending} />
      </lineSegments>
      {focusEdges && (
        <lineSegments geometry={focusEdges}>
          <lineBasicMaterial color="#d9e2ff" transparent opacity={0.16} depthWrite={false} blending={THREE.AdditiveBlending} />
        </lineSegments>
      )}
      {hoverEdges && (
        <lineSegments geometry={hoverEdges}>
          <lineBasicMaterial ref={hoverMat} color="#7fe7ff" transparent opacity={0.75} depthWrite={false} blending={THREE.AdditiveBlending} />
        </lineSegments>
      )}
      <points
        geometry={geom}
        onPointerMove={pick}
        onPointerOut={() => !drag.current && onHover(null, 0, 0)}
        onPointerDown={(e) => {
          const i = e.index!
          if (e.button !== 0 || (focus && vault.notes[i].group !== focus)) return
          e.stopPropagation()
          if (controls) controls.enabled = false
          drag.current = { i, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, orig: Array.from(layout.positions.subarray(i * 3, i * 3 + 3)), moved: false }
        }}
        onClick={(e) => {
          e.stopPropagation()
          if (justDragged.current) return
          const i = e.index!
          if (focus && vault.notes[i].group !== focus) return
          onOpen(vault.notes[i].id)
        }}
      >
        <shaderMaterial ref={starMat} vertexShader={starVert} fragmentShader={starFrag} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </points>
      {dropTarget && (
        <Html position={dropTarget.pos} center zIndexRange={[30, 0]}>
          <div className="pill px-3 py-1 text-[12px] whitespace-nowrap border-violet! anim-fade">Move to {dropTarget.name}</div>
        </Html>
      )}
    </>
  )
}

// Glides the camera to the focused cluster (or home); any user drag cancels the glide.
function CameraRig({ layout, focus, resetKey, sidePanel }: GalaxyProps) {
  const size = useThree((s) => s.size)
  const offset = useRef(0)
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null
  const camera = useThree((s) => s.camera)
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null)

  useEffect(() => {
    const c = layout.clusters.find((x) => x.name === focus)
    if (c) {
      const center = worldCenter(c)
      // View from the side and slightly above so the black hole isn't right behind the cluster.
      const out = center.clone().setY(0).normalize()
      const side = new THREE.Vector3(-out.z, 0, out.x)
      const dir = out.multiplyScalar(0.55).add(side.multiplyScalar(0.8)).add(new THREE.Vector3(0, 0.45, 0)).normalize()
      goal.current = { pos: center.clone().addScaledVector(dir, c.radius * 3.4 + 8), target: center }
    } else {
      goal.current = { pos: HOME_CAM.clone(), target: new THREE.Vector3() }
    }
  }, [focus, layout, resetKey])

  useEffect(() => {
    if (!controls) return
    const stop = () => (goal.current = null)
    controls.addEventListener('start', stop)
    return () => controls.removeEventListener('start', stop)
  }, [controls])

  useFrame((_, dt) => {
    const want = sidePanel ? Math.min(230, size.width * 0.16) : 0
    const cam = camera as THREE.PerspectiveCamera
    offset.current += (want - offset.current) * (1 - Math.exp(-dt * 5))
    if (!want && Math.abs(offset.current) < 0.5) {
      offset.current = 0
      if (cam.view?.enabled) cam.clearViewOffset()
    } else cam.setViewOffset(size.width, size.height, offset.current, 0, size.width, size.height) // re-applied each frame so resizes stay correct
    const g = goal.current
    if (!g || !controls) return
    const k = 1 - Math.exp(-dt * 3.2)
    camera.position.lerp(g.pos, k)
    controls.target.lerp(g.target, k)
    controls.update()
    if (camera.position.distanceTo(g.pos) < 0.05 && controls.target.distanceTo(g.target) < 0.05) goal.current = null
  })
  return null
}
