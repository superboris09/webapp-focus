import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { browserSupportsWebGL, runClock } from './gridClockGuard'

const CLAY = new THREE.Color('#8c3b22')
const MOSS = new THREE.Color('#2c4638')
const INK = new THREE.Color('#221c16')
const SAND = new THREE.Color('#c9846a')

function startClock(host: HTMLDivElement, reduced: boolean) {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  } catch (error) {
    console.error(error)
    return () => {}
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40)
  camera.position.set(0, 0.05, 11)

  const light = new THREE.DirectionalLight('#fff6ec', 2.2)
  light.position.set(2.4, 3.2, 4)
  scene.add(light)
  scene.add(new THREE.AmbientLight('#efe6d6', 0.55))

  const rings = [0.95, 1.45, 1.95, 2.45]
  const counts = rings.map((radius) => Math.max(18, Math.round(radius * 22)))
  const total = counts.reduce((sum, count) => sum + count, 0)
  const geometry = new THREE.BoxGeometry(0.16, 0.16, 0.42)
  const material = new THREE.MeshStandardMaterial({
    color: '#c9846a',
    roughness: 0.72,
    metalness: 0.04,
  })
  const mesh = new THREE.InstancedMesh(geometry, material, total)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  scene.add(mesh)

  const rest = new Float32Array(total * 3)
  const phase = new Float32Array(total)
  const color = new THREE.Color()
  const dummy = new THREE.Object3D()
  let index = 0
  rings.forEach((radius, ring) => {
    const count = counts[ring]
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2
      rest[index * 3] = Math.cos(angle) * radius
      rest[index * 3 + 1] = Math.sin(angle) * radius
      rest[index * 3 + 2] = (ring - 1.5) * 0.08
      phase[index] = Math.random() * Math.PI * 2
      const mix = ring / (rings.length - 1)
      color.copy(mix > 0.66 ? INK : mix > 0.33 ? MOSS : CLAY).lerp(SAND, 0.35)
      mesh.setColorAt(index, color)
      index += 1
    }
  })
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true

  const hands = new THREE.Group()
  const handMat = new THREE.MeshStandardMaterial({ color: '#221c16', roughness: 0.4 })
  const hour = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 0.08), handMat)
  hour.position.y = 0.45
  const minute = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.7, 0.05), handMat)
  minute.position.y = 0.75
  const hourPivot = new THREE.Group()
  const minutePivot = new THREE.Group()
  hourPivot.add(hour)
  minutePivot.add(minute)
  hands.add(hourPivot, minutePivot)
  scene.add(hands)

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 0.2, 16),
    new THREE.MeshStandardMaterial({ color: '#8c3b22', roughness: 0.5 }),
  )
  hub.rotation.x = Math.PI / 2
  scene.add(hub)

  const pointer = { x: 0, y: 0 }

  const updateHands = () => {
    const now = new Date()
    const hours = now.getHours() % 12
    const minutes = now.getMinutes()
    const seconds = now.getSeconds()
    hourPivot.rotation.z = -((hours + minutes / 60) / 12) * Math.PI * 2
    minutePivot.rotation.z = -((minutes + seconds / 60) / 60) * Math.PI * 2
  }

  const placeBlocks = (time: number) => {
    for (let i = 0; i < total; i += 1) {
      const x = rest[i * 3]
      const y = rest[i * 3 + 1]
      const z = rest[i * 3 + 2]
      const wobble = reduced ? 0 : Math.sin(time * 1.4 + phase[i]) * 0.11
      const drift = reduced ? 0 : Math.cos(time * 0.9 + phase[i] * 1.7) * 0.07
      const dx = x - pointer.x * 2.2
      const dy = y + pointer.y * 2.2
      const dist = Math.hypot(dx, dy)
      const shove = reduced ? 0 : Math.max(0, 1.1 - dist) * 0.35
      dummy.position.set(x + dx * shove * 0.15 + wobble, y + dy * shove * 0.15 + drift, z + wobble * 1.6)
      dummy.rotation.set(wobble * 0.8, drift * 1.2, Math.atan2(y, x))
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }

  const resize = () => {
    const width = host.clientWidth || 320
    const height = host.clientHeight || 480
    renderer.setSize(width, height, false)
    camera.aspect = width / Math.max(height, 1)
    const radius = 2.85
    const vFov = (camera.fov * Math.PI) / 180
    const distForHeight = radius / Math.tan(vFov / 2)
    const distForWidth = radius / Math.tan(Math.atan(Math.tan(vFov / 2) * camera.aspect))
    camera.position.z = Math.min(distForHeight, distForWidth) * 0.86
    camera.updateProjectionMatrix()
  }

  const dispose = () => {
    geometry.dispose()
    material.dispose()
    handMat.dispose()
    ;(hub.material as THREE.Material).dispose()
    hub.geometry.dispose()
    hour.geometry.dispose()
    minute.geometry.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }

  resize()
  placeBlocks(0)
  updateHands()
  camera.lookAt(0, 0, 0)
  renderer.render(scene, camera)

  if (reduced) {
    let interval = 0
    const draw = () => {
      if (document.hidden) return
      updateHands()
      camera.lookAt(0, 0, 0)
      renderer.render(scene, camera)
    }
    const arm = () => {
      window.clearInterval(interval)
      interval = 0
      if (document.hidden) return
      draw()
      interval = window.setInterval(draw, 1000)
    }
    const onResize = () => {
      resize()
      draw()
    }
    arm()
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', arm)
    const observer = new ResizeObserver(onResize)
    observer.observe(host)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', arm)
      observer.disconnect()
      dispose()
    }
  }

  const onPointer = (event: PointerEvent) => {
    const rect = host.getBoundingClientRect()
    pointer.x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1
    pointer.y = ((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1
  }

  let frame = 0
  let stopped = false
  const started = performance.now()
  const tick = () => {
    if (stopped) return
    frame = requestAnimationFrame(tick)
    const time = (performance.now() - started) / 1000
    placeBlocks(time)
    updateHands()
    camera.position.x += (pointer.x * 0.35 - camera.position.x) * 0.05
    camera.position.y += (0.05 + -pointer.y * 0.2 - camera.position.y) * 0.05
    camera.lookAt(0, 0, 0)
    renderer.render(scene, camera)
  }
  tick()
  window.addEventListener('pointermove', onPointer)
  window.addEventListener('resize', resize)
  const observer = new ResizeObserver(resize)
  observer.observe(host)

  return () => {
    stopped = true
    cancelAnimationFrame(frame)
    window.removeEventListener('pointermove', onPointer)
    window.removeEventListener('resize', resize)
    observer.disconnect()
    dispose()
  }
}

export default function GridClock({ reduced }: { reduced: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    return runClock(reduced, {
      supported: browserSupportsWebGL,
      start: (isReduced) => startClock(host, isReduced),
    })
  }, [reduced])

  return <div className="grid-clock" ref={hostRef} aria-hidden="true" />
}
