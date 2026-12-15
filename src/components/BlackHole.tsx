import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard, Html } from '@react-three/drei'
import * as THREE from 'three'

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return v;
  }
  // Blackbody-ish ramp: white-hot inside, amber, then deep red at the rim.
  vec3 heat(float t) {
    return mix(mix(vec3(1.0, 0.97, 0.92), vec3(1.0, 0.66, 0.26), smoothstep(0.0, 0.35, t)), vec3(0.55, 0.16, 0.04), smoothstep(0.35, 1.0, t));
  }`

const vert = /* glsl */ `
  varying vec2 vPos;
  varying vec3 vWorld;
  void main() {
    vPos = position.xy;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

// Accretion disk: turbulent gas on a log-spiral, inner orbits faster, Doppler-brightened on the approaching side.
const diskFrag = /* glsl */ `
  uniform float uTime;
  uniform float uInner;
  uniform float uOuter;
  varying vec2 vPos;
  varying vec3 vWorld;
  ${NOISE}
  void main() {
    float r = length(vPos);
    float t = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
    float a = atan(vPos.y, vPos.x) - uTime * 0.9 / pow(0.25 + t, 1.5) + log(r) * 2.2;
    vec2 q = vec2(cos(a), sin(a)) * r;
    float n = fbm(q * 0.85);
    float fil = fbm(q * 3.2 + n * 2.0);
    float rings = 0.85 + 0.15 * sin(r * 5.0 + n * 6.0);
    float density = (smoothstep(0.0, 0.025, t) * exp(-t * 3.0) + exp(-t * 45.0) * 0.9) * (0.3 + 0.7 * n) * (0.65 + 0.35 * fil) * rings;

    vec3 vel = normalize(vec3(vWorld.z, 0.0, -vWorld.x));
    float d = 1.0 / (1.0 - 0.14 * dot(vel, normalize(cameraPosition - vWorld)));
    float boost = pow(d, 2.5);
    vec3 col = heat(t + 0.25 * (1.0 - d));
    col = mix(col, vec3(0.85, 0.92, 1.0), clamp((d - 1.0) * 0.6, 0.0, 0.5));

    float i = density * boost;
    gl_FragColor = vec4(col * i * 1.7, min(i, 1.0));
  }`

// Lensed image of the disk's far side wrapping over and under the shadow, plus the photon ring and a soft aura.
const haloFrag = /* glsl */ `
  uniform float uTime;
  uniform float uSide;
  uniform float uEdge;
  varying vec2 vPos;
  ${NOISE}
  void main() {
    vec2 p = vPos;
    float r = length(p);
    if (r < 2.95) discard;
    float up = p.y / r;
    float ang = atan(p.y, p.x);

    float ring = exp(-pow((r - 3.12) * 24.0, 2.0)) * 2.4 + exp(-pow((r - 3.3) * 5.0, 2.0)) * 0.35;

    float w = mix(0.9, 3.4, smoothstep(-0.15, 0.95, up));
    float t = (r - 3.3) / w;
    float band = smoothstep(0.0, 0.08, t) * pow(clamp(1.0 - t, 0.0, 1.0), 2.2);
    float rot = ang - uTime * 0.9 / pow(0.3 + clamp(t, 0.0, 1.0), 1.5);
    vec2 q = vec2(cos(rot), sin(rot)) * (2.0 + t * 7.0);
    float n = fbm(q * 1.2);
    band *= (0.4 + 0.9 * n) * smoothstep(0.05, 0.5, abs(up)) * mix(0.45, 1.0, uEdge);

    float d = 1.0 / (1.0 - 0.14 * cos(ang) * uSide);
    float boost = pow(d, 2.5);
    vec3 col = heat(clamp(t, 0.0, 1.0) * 0.8 + 0.2 * (1.0 - d));

    float aura = exp(-pow((r - 3.0) * 0.32, 2.0)) * 0.09;
    vec3 c = col * band * boost * 2.4 + vec3(1.0, 0.93, 0.82) * ring * mix(0.8, 1.2, boost * 0.5) + vec3(1.0, 0.7, 0.4) * aura;
    gl_FragColor = vec4(c, 1.0); // additive: alpha 1 so brightness isn't squared
  }`

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const

export function BlackHole({ onHome }: { onHome: () => void }) {
  const disk = useRef<THREE.ShaderMaterial>(null)
  const halo = useRef<THREE.ShaderMaterial>(null)
  const right = new THREE.Vector3()
  // R3F copies uniform objects into the material, so animate through the material refs.
  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime
    disk.current!.uniforms.uTime.value = t
    const h = halo.current!.uniforms
    h.uTime.value = t
    // Which screen side of the disk moves toward the camera, and how edge-on we see it.
    right.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize().multiplyScalar(8)
    const vel = new THREE.Vector3(right.z, 0, -right.x).normalize()
    h.uSide.value = vel.dot(camera.position.clone().sub(right).normalize())
    h.uEdge.value = 1 - Math.abs(camera.position.clone().normalize().y)
  })

  return (
    <group scale={1.7}>
      {/* Event horizon */}
      <mesh renderOrder={1}>
        <sphereGeometry args={[3, 64, 64]} />
        <meshBasicMaterial color="#000000" />
      </mesh>
      {/* Accretion disk, slightly tilted */}
      <mesh rotation={[-Math.PI / 2 + 0.08, 0, 0]} renderOrder={2}>
        <ringGeometry args={[3.4, 14, 192, 8]} />
        <shaderMaterial ref={disk} vertexShader={vert} fragmentShader={diskFrag} uniforms={{ uTime: { value: 0 }, uInner: { value: 3.4 }, uOuter: { value: 14 } }} {...additive} />
      </mesh>
      <Billboard>
        <mesh renderOrder={0}>
          <planeGeometry args={[26, 26]} />
          <shaderMaterial ref={halo} vertexShader={vert} fragmentShader={haloFrag} uniforms={{ uTime: { value: 0 }, uSide: { value: 0 }, uEdge: { value: 1 } }} {...additive} />
        </mesh>
      </Billboard>
      <Html position={[0, -5.5, 0]} center zIndexRange={[10, 0]}>
        <button onClick={onHome} className="pill text-xs px-3 py-1 whitespace-nowrap">Home</button>
      </Html>
    </group>
  )
}
