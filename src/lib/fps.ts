import { useSyncExternalStore } from 'react'

// Tiny external store so the FPS counter re-renders only the HUD, not the 3D scene.
let value = 60
const subs = new Set<() => void>()
export const fps = {
  set(v: number) {
    if (v === value) return
    value = v
    subs.forEach((f) => f())
  },
}
export const useFps = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => value,
  )
