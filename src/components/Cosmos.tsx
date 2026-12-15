import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import * as THREE from 'three'
import type { Layout } from '../lib/layout'

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const

// Spiral-armed dust disk around the black hole; inner dust orbits faster (differential rotation).
const dustVert = /* glsl */ `
  attribute float aR;
  attribute float aAngle;
  attribute float aSeed;
  uniform float uTime;
  uniform float uOrbit;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float a = aAngle + uOrbit * 2.2 / sqrt(aR);
    vec3 p = vec3(cos(a) * aR, position.y, sin(a) * aR);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float t = clamp((aR - 14.0) / 150.0, 0.0, 1.0);
    vColor = mix(vec3(1.0, 0.72, 0.38), mix(vec3(0.55, 0.42, 1.0), vec3(0.3, 0.75, 1.0), aSeed), smoothstep(0.0, 0.45, t));
    vAlpha = (0.55 - t * 0.4) * (0.6 + 0.4 * sin(uTime * 0.7 + aSeed * 50.0));
    gl_PointSize = (0.5 + aSeed * 1.1) * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`
const softFrag = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = exp(-d * d * 4.0) * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor * a, a);
  }`

export function GalaxyDust({ count = 14000, speed = 1 }: { count?: number; speed?: number }) {
  const mat = useRef<THREE.ShaderMaterial>(null)
  const geom = useMemo(() => {
    const pos = new Float32Array(count * 3), r = new Float32Array(count), ang = new Float32Array(count), seed = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const arm = i % 3
      const rr = 14 + Math.pow(Math.random(), 0.75) * 150
      r[i] = rr
      // Three logarithmic-ish arms with scatter that widens outward.
      ang[i] = (arm / 3) * Math.PI * 2 + rr * 0.032 + (Math.random() - 0.5) * (0.5 + rr / 120)
      pos[i * 3 + 1] = (Math.random() + Math.random() + Math.random() - 1.5) * (2 + rr * 0.05)
      seed[i] = Math.random()
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aR', new THREE.BufferAttribute(r, 1))
    g.setAttribute('aAngle', new THREE.BufferAttribute(ang, 1))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 200)
    return g
  }, [count])
  useFrame(({ size }, delta) => {
    const u = mat.current!.uniforms
    u.uTime.value = performance.now() / 1000
    u.uOrbit.value += delta * speed // orbit follows the speed setting; twinkle doesn't
    u.uScale.value = size.height * Math.min(window.devicePixelRatio, 1.5)
  })
  return (
    <points geometry={geom} raycast={() => null}>
      <shaderMaterial ref={mat} vertexShader={dustVert} fragmentShader={softFrag} uniforms={{ uTime: { value: 0 }, uOrbit: { value: 0 }, uScale: { value: 1 } }} {...additive} />
    </points>
  )
}

// Soft coloured nebula glow behind each cluster.
const nebulaVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const nebulaFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 p = vUv - 0.5;
    float d = length(p) * 2.0;
    float n = noise(p * 5.0 + uTime * 0.03) * 0.6 + noise(p * 11.0 - uTime * 0.02) * 0.4;
    float a = exp(-d * d * 3.2) * (0.55 + n * 0.75) * uOpacity;
    gl_FragColor = vec4(uColor * a, a);
  }`

const NEBULA = ['#8B5CF6', '#22D3EE', '#10B981', '#F5B65B', '#F472B6', '#60A5FA']

export function Nebulae({ layout, focus }: { layout: Layout; focus: string | null }) {
  const mats = useRef<(THREE.ShaderMaterial | null)[]>([])
  useFrame(() => {
    const t = performance.now() / 1000
    mats.current.forEach((m, i) => {
      if (!m) return
      m.uniforms.uTime.value = t + i * 10
      const target = focus && focus !== layout.clusters[i]?.name ? 0.06 : 0.4
      m.uniforms.uOpacity.value += (target - m.uniforms.uOpacity.value) * 0.05
    })
  })
  return (
    <>
      {layout.clusters.map((c, i) => (
        <Billboard key={c.name} position={c.center}>
          <mesh raycast={() => null}>
            <planeGeometry args={[c.radius * 5, c.radius * 5]} />
            <shaderMaterial
              ref={(m) => { mats.current[i] = m }}
              vertexShader={nebulaVert}
              fragmentShader={nebulaFrag}
              uniforms={{ uColor: { value: new THREE.Color(NEBULA[i % NEBULA.length]) }, uOpacity: { value: 0 }, uTime: { value: 0 } }}
              {...additive}
            />
          </mesh>
        </Billboard>
      ))}
    </>
  )
}

// Comets: simulated on the CPU (a handful of bodies) so the black hole's gravity bends their paths;
// some slingshot around it, some fall in. The tail is the comet's own recent path.
const cometVert = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`

const COMET_COLORS: [number, number, number][] = [
  [0.55, 0.85, 1.0], // ice blue
  [0.45, 1.0, 0.72], // emerald
  [1.0, 0.5, 0.72], // rose
  [1.0, 0.74, 0.35], // amber
  [0.72, 0.52, 1.0], // violet
  [1.0, 0.94, 0.8], // pale gold
  [0.4, 0.95, 1.0], // cyan
]
const GM = 18000 // pull of the black hole
const HORIZON = 5.5 // matches the scaled event horizon
const TRAIL = 80 // max tail samples per comet
const SAMPLE = 1 / 45 // seconds between tail samples

interface Comet {
  p: THREE.Vector3
  v: THREE.Vector3
  hist: Float32Array
  head: number // ring-buffer index of the newest sample
  filled: number
  acc: number
  age: number
  wait: number
  len: number // tail samples used
  size: number
  color: [number, number, number]
}

function spawn(c: Comet) {
  const th = Math.random() * Math.PI * 2, z = (Math.random() * 2 - 1) * 0.4
  c.p.set(Math.cos(th), z, Math.sin(th)).normalize().multiplyScalar(260 + Math.random() * 60)
  // Aim somewhere near the centre: small misses swing hard around the hole, large ones just curve.
  const aim = new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 2).multiplyScalar(10 + Math.random() * 70)
  c.v.copy(aim.sub(c.p).normalize().multiplyScalar(30 + Math.random() * 35))
  c.filled = 0
  c.acc = 0
  c.age = 0
  c.len = 25 + Math.floor(Math.random() * (TRAIL - 25))
  c.size = 2.2 + Math.random() * 2.2
  c.color = COMET_COLORS[Math.floor(Math.random() * COMET_COLORS.length)]
}

export function Comets({ count = 9 }: { count?: number }) {
  const mat = useRef<THREE.ShaderMaterial>(null)
  const comets = useMemo<Comet[]>(
    () => Array.from({ length: count }, () => ({
      p: new THREE.Vector3(), v: new THREE.Vector3(), hist: new Float32Array(TRAIL * 3), head: 0, filled: 0, acc: 0, age: 0,
      wait: Math.random() * 10, len: TRAIL, size: 3, color: COMET_COLORS[0],
    })),
    [count],
  )
  const geom = useMemo(() => {
    const n = count * TRAIL
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n), 1))
    g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(n), 1))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 500)
    return g
  }, [count])

  const acc = new THREE.Vector3()
  useFrame(({ size }, delta) => {
    mat.current!.uniforms.uScale.value = size.height * Math.min(window.devicePixelRatio, 1.5)
    const dt = Math.min(delta, 0.05)
    const pos = geom.getAttribute('position').array as Float32Array
    const col = geom.getAttribute('aColor').array as Float32Array
    const siz = geom.getAttribute('aSize').array as Float32Array
    const alp = geom.getAttribute('aAlpha').array as Float32Array

    comets.forEach((c, ci) => {
      const base = ci * TRAIL
      if (c.wait > 0) {
        c.wait -= dt
        if (c.wait <= 0) spawn(c)
        else { alp.fill(0, base, base + TRAIL); return }
      }
      // Integrate gravity in small steps so close passes stay stable.
      const steps = 6, h = dt / steps
      for (let s = 0; s < steps; s++) {
        const r2 = c.p.lengthSq() + 4
        acc.copy(c.p).multiplyScalar(-GM / (r2 * Math.sqrt(r2)))
        c.v.addScaledVector(acc, h)
        c.p.addScaledVector(c.v, h)
      }
      c.age += dt
      const r = c.p.length()
      if (r < HORIZON || c.age > 45 || (r > 360 && c.p.dot(c.v) > 0)) {
        c.wait = 2 + Math.random() * 8 // swallowed or gone: come back later on a new path
        alp.fill(0, base, base + TRAIL)
        return
      }
      for (c.acc += dt; c.acc >= SAMPLE; c.acc -= SAMPLE) {
        c.head = (c.head + 1) % TRAIL
        c.hist.set([c.p.x, c.p.y, c.p.z], c.head * 3)
        c.filled = Math.min(c.filled + 1, TRAIL)
      }
      const fade = Math.min(1, c.age / 1.2) * Math.min(1, (r - HORIZON) / 6)
      for (let k = 0; k < TRAIL; k++) {
        const i = base + k
        if (k === 0) pos.set([c.p.x, c.p.y, c.p.z], i * 3)
        else {
          const j = ((c.head - (k - 1)) % TRAIL + TRAIL) % TRAIL
          pos.set(c.hist.subarray(j * 3, j * 3 + 3), i * 3)
        }
        const f = k / c.len
        const on = k === 0 || (k < c.len && k <= c.filled)
        alp[i] = on ? fade * (k === 0 ? 1 : 0.75 * Math.pow(1 - f, 1.6)) : 0
        siz[i] = k === 0 ? c.size : 0.5 + c.size * 0.45 * (1 - f)
        // White-hot head, tail in the comet's colour.
        const w = k === 0 ? 0.45 : Math.min(1, k / 3)
        col[i * 3] = 1 + (c.color[0] - 1) * w
        col[i * 3 + 1] = 1 + (c.color[1] - 1) * w
        col[i * 3 + 2] = 1 + (c.color[2] - 1) * w
      }
    })
    for (const name of ['position', 'aColor', 'aSize', 'aAlpha']) geom.getAttribute(name).needsUpdate = true
  })

  return (
    <points geometry={geom} raycast={() => null}>
      <shaderMaterial ref={mat} vertexShader={cometVert} fragmentShader={softFrag} uniforms={{ uScale: { value: 1 } }} {...additive} />
    </points>
  )
}
