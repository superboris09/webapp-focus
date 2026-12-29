import { useEffect, useRef, type RefObject } from 'react'
import * as THREE from 'three'

import { FLUID_FRAG, PASS_VERT, POINT_FRAG, POINT_VERT, POS_FRAG } from './particleFieldShaders'

const DESKTOP = 512
const MOBILE = 256

function smoothstep(t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

function makeMatcap(night: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return new THREE.Texture()
  const shade = ctx.createRadialGradient(24, 20, 2, 32, 34, 36)
  if (night) {
    shade.addColorStop(0, '#fcf6e4')
    shade.addColorStop(0.42, '#69dbb2')
    shade.addColorStop(1, '#f2cc5a')
  } else {
    shade.addColorStop(0, '#fffdf7')
    shade.addColorStop(0.42, '#b7e4cf')
    shade.addColorStop(1, '#1e5f4a')
  }
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

function paintPearls(material: THREE.RawShaderMaterial, night: boolean) {
  material.uniforms.uNight.value = night ? 1 : 0
  const previous = material.uniforms.uMatcap.value as THREE.Texture | null
  material.uniforms.uMatcap.value = makeMatcap(night)
  previous?.dispose()
}

function makeTarget(size: number, type: THREE.TextureDataType) {
  const target = new THREE.WebGLRenderTarget(size, size, {
    type,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: false,
    stencilBuffer: false,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  })
  target.texture.generateMipmaps = false
  return target
}

function startField(
  host: HTMLDivElement,
  openingRef: RefObject<HTMLElement | null>,
  shadeRef: RefObject<HTMLDivElement | null>,
  night: boolean,
) {
  const mobile = window.matchMedia('(max-width: 760px)').matches
  const side = mobile ? MOBILE : DESKTOP
  const count = side * side
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: false,
    powerPreference: 'high-performance',
  })
  renderer.setClearColor(0x000000, 0)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace
  renderer.domElement.setAttribute('aria-hidden', 'true')
  host.appendChild(renderer.domElement)

  const floatType = renderer.capabilities.isWebGL2 ? THREE.FloatType : THREE.HalfFloatType
  const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.1, 1000)
  camera.position.set(-1.17, 0, 6)
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  const place = () => {
    const narrow = window.innerWidth <= 760
    group.position.set(narrow ? 0.05 : 0.15, narrow ? 0.35 : 0.42, -1)
  }
  place()
  group.rotation.set(
    THREE.MathUtils.degToRad(-28.4),
    THREE.MathUtils.degToRad(390),
    THREE.MathUtils.degToRad(4.92),
  )
  group.scale.set(5.2, 5.6, 5.4)
  scene.add(group)

  const originData = new Float32Array(count * 4)
  const positions = new Float32Array(count * 3)
  const randoms = new Float32Array(count * 4)
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const i = y * side + x
      originData[i * 4] = Math.random() * 2 - 1
      originData[i * 4 + 1] = Math.random() * 2 - 1
      originData[i * 4 + 2] = Math.random() * 2 - 1
      originData[i * 4 + 3] = 1
      positions[i * 3] = (x + 0.5) / side
      positions[i * 3 + 1] = (y + 0.5) / side
      randoms[i * 4] = Math.random()
      randoms[i * 4 + 1] = Math.random()
      randoms[i * 4 + 2] = Math.random()
      randoms[i * 4 + 3] = Math.random()
    }
  }
  const originTex = new THREE.DataTexture(originData, side, side, THREE.RGBAFormat, THREE.FloatType)
  originTex.magFilter = THREE.NearestFilter
  originTex.minFilter = THREE.NearestFilter
  originTex.wrapS = THREE.ClampToEdgeWrapping
  originTex.wrapT = THREE.ClampToEdgeWrapping
  originTex.needsUpdate = true

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 4))
  const pointsMat = new THREE.RawShaderMaterial({
    uniforms: {
      uPos: { value: originTex },
      uMatcap: { value: null },
      uTime: { value: 0 },
      uDPR: { value: renderer.getPixelRatio() },
      uNight: { value: night ? 1 : 0 },
    },
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    toneMapped: false,
  })
  paintPearls(pointsMat, night)
  let pearlsNight = night
  const points = new THREE.Points(geometry, pointsMat)
  points.frustumCulled = false
  group.add(points)

  const passGeo = new THREE.PlaneGeometry(2, 2)
  const passCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const passScene = new THREE.Scene()
  const posMat = new THREE.RawShaderMaterial({
    uniforms: {
      uPos: { value: originTex },
      uOrigin: { value: originTex },
      uVel: { value: originTex },
      uDye: { value: originTex },
      uTime: { value: 0 },
      uHZ: { value: 1 },
      uForm: { value: 2.4 },
      uModel: { value: new THREE.Matrix4() },
      uVP: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix3() },
      uModelInv: { value: new THREE.Matrix3() },
    },
    vertexShader: PASS_VERT,
    fragmentShader: POS_FRAG,
    depthTest: false,
    depthWrite: false,
  })
  const fluidMat = new THREE.RawShaderMaterial({
    uniforms: {
      uState: { value: originTex },
      uCurr: { value: new THREE.Vector2(0.5, 0.5) },
      uPrev: { value: new THREE.Vector2(0.5, 0.5) },
      uDir: { value: new THREE.Vector2() },
      uRadius: { value: 0.02 },
      uAspect: { value: 1 },
      uActive: { value: 0 },
      uDissipate: { value: 0.98 },
      uDye: { value: 0 },
    },
    vertexShader: PASS_VERT,
    fragmentShader: FLUID_FRAG,
    depthTest: false,
    depthWrite: false,
  })
  const passMesh = new THREE.Mesh(passGeo, posMat)
  passScene.add(passMesh)

  const posA = makeTarget(side, floatType)
  const posB = makeTarget(side, floatType)
  const velA = makeTarget(256, THREE.HalfFloatType)
  const velB = makeTarget(256, THREE.HalfFloatType)
  const dyeA = makeTarget(256, THREE.HalfFloatType)
  const dyeB = makeTarget(256, THREE.HalfFloatType)
  let readPos = posA
  let writePos = posB
  let readVel = velA
  let writeVel = velB
  let readDye = dyeA
  let writeDye = dyeB

  const pointer = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 }
  let prevU = 0.5
  let prevV = 0.5
  let lastX = pointer.x
  let lastY = pointer.y
  let lastSplat = performance.now()
  let lastTime = performance.now()
  const started = lastTime
  const goal = new THREE.Vector3()
  const camWorld = new THREE.Matrix3()
  const modelInv = new THREE.Matrix3()
  const vp = new THREE.Matrix4()
  let frame = 0
  let stopped = false

  const onPointer = (event: PointerEvent) => {
    pointer.x = event.clientX
    pointer.y = event.clientY
  }
  const onTouch = (event: TouchEvent) => {
    const touch = event.touches[0]
    if (!touch) return
    pointer.x = touch.clientX
    pointer.y = touch.clientY
  }
  const onResize = () => {
    const width = window.innerWidth
    const height = window.innerHeight
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setSize(width, height)
    camera.aspect = width / Math.max(height, 1)
    camera.updateProjectionMatrix()
    pointsMat.uniforms.uDPR.value = renderer.getPixelRatio()
    place()
    group.updateMatrixWorld()
    renderer.setRenderTarget(null)
    renderer.render(scene, camera)
  }

  window.addEventListener('pointermove', onPointer)
  window.addEventListener('touchstart', onTouch, { passive: true })
  window.addEventListener('touchmove', onTouch, { passive: true })
  window.addEventListener('resize', onResize)

  const renderPass = (material: THREE.RawShaderMaterial, target: THREE.WebGLRenderTarget) => {
    passMesh.material = material
    renderer.setRenderTarget(target)
    renderer.render(passScene, passCam)
  }

  const tick = () => {
    if (stopped) return
    frame = requestAnimationFrame(tick)
    const opening = openingRef.current
    const shade = shadeRef.current
    let fade = 0
    if (opening) {
      const header = document.querySelector('.site-header')?.getBoundingClientRect().height ?? 68
      const rect = opening.getBoundingClientRect()
      const traveled = Math.max(0, header - rect.top)
      fade = smoothstep(traveled / Math.max(rect.height * 0.72, 1))
    }
    host.style.opacity = String(1 - fade)
    if (shade) shade.style.opacity = String(fade)
    if (document.hidden || fade > 0.985) return

    const now = performance.now()
    const dt = Math.min(0.05, (now - lastTime) / 1000)
    lastTime = now
    const elapsed = (now - started) / 1000
    const nx = (pointer.x / Math.max(window.innerWidth, 1)) * 2 - 1
    const ny = (pointer.y / Math.max(window.innerHeight, 1)) * 2 - 1
    goal.set(-1.17 + nx * -0.7, ny * 0.9, 6)
    camera.position.lerp(goal, 0.05)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    group.updateMatrixWorld()

    const u = pointer.x / Math.max(window.innerWidth, 1)
    const v = 1 - pointer.y / Math.max(window.innerHeight, 1)
    const dx = pointer.x - lastX
    const dy = pointer.y - lastY
    const len = Math.hypot(dx, dy)
    if (now - lastSplat > 50) {
      prevU = u
      prevV = v
    }
    const active = len > 0.01 ? 1 : 0
    const radius = THREE.MathUtils.mapLinear(THREE.MathUtils.clamp(len, 0, 5), 0, 5, 0, 60) * (mobile ? 0.48 : 0.6)
    const mult = THREE.MathUtils.mapLinear(THREE.MathUtils.clamp(len, 0, 15), 0, 15, 0, 10)
    const fluid = fluidMat.uniforms
    fluid.uCurr.value.set(u, v)
    fluid.uPrev.value.set(prevU, prevV)
    fluid.uDir.value.set(dx * mult, -dy * mult)
    fluid.uRadius.value = radius / 200
    fluid.uAspect.value = window.innerWidth / Math.max(window.innerHeight, 1)
    fluid.uActive.value = active
    fluid.uDissipate.value = 0.98
    fluid.uDye.value = 0
    fluid.uState.value = readVel.texture
    renderPass(fluidMat, writeVel)
    fluid.uDissipate.value = 0.97
    fluid.uDye.value = 1
    fluid.uState.value = readDye.texture
    renderPass(fluidMat, writeDye)
    ;[readVel, writeVel] = [writeVel, readVel]
    ;[readDye, writeDye] = [writeDye, readDye]
    if (active) lastSplat = now
    prevU = u
    prevV = v
    lastX = pointer.x
    lastY = pointer.y

    camWorld.setFromMatrix4(camera.matrixWorld)
    modelInv.setFromMatrix4(group.matrixWorld).invert()
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const sim = posMat.uniforms
    sim.uPos.value = readPos.texture
    sim.uVel.value = readVel.texture
    sim.uDye.value = readDye.texture
    sim.uTime.value = elapsed
    sim.uHZ.value = dt * 60
    sim.uForm.value = THREE.MathUtils.lerp(2.6, 1, smoothstep(elapsed / 3))
    sim.uModel.value.copy(group.matrixWorld)
    sim.uVP.value.copy(vp)
    sim.uCamWorld.value.copy(camWorld)
    sim.uModelInv.value.copy(modelInv)
    renderPass(posMat, writePos)
    ;[readPos, writePos] = [writePos, readPos]

    pointsMat.uniforms.uPos.value = readPos.texture
    pointsMat.uniforms.uTime.value = elapsed
    renderer.setRenderTarget(null)
    renderer.render(scene, camera)
  }

  const seed = posMat.uniforms
  seed.uPos.value = originTex
  seed.uVel.value = velA.texture
  seed.uDye.value = dyeA.texture
  seed.uTime.value = 0
  seed.uHZ.value = 1
  seed.uForm.value = 2.6
  group.updateMatrixWorld()
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  camWorld.setFromMatrix4(camera.matrixWorld)
  modelInv.setFromMatrix4(group.matrixWorld).invert()
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  seed.uModel.value.copy(group.matrixWorld)
  seed.uVP.value.copy(vp)
  seed.uCamWorld.value.copy(camWorld)
  seed.uModelInv.value.copy(modelInv)
  renderer.setClearColor(0x000000, 0)
  for (const target of [velA, velB, dyeA, dyeB]) {
    renderer.setRenderTarget(target)
    renderer.clear()
  }
  renderPass(posMat, posA)
  readPos = posA
  writePos = posB
  pointsMat.uniforms.uPos.value = readPos.texture
  tick()

  return {
    setNight(next: boolean) {
      if (next === pearlsNight) return
      pearlsNight = next
      paintPearls(pointsMat, next)
    },
    stop() {
      stopped = true
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('touchstart', onTouch)
      window.removeEventListener('touchmove', onTouch)
      window.removeEventListener('resize', onResize)
      geometry.dispose()
      ;(pointsMat.uniforms.uMatcap.value as THREE.Texture | null)?.dispose()
      pointsMat.dispose()
      posMat.dispose()
      fluidMat.dispose()
      passGeo.dispose()
      originTex.dispose()
      for (const target of [posA, posB, velA, velB, dyeA, dyeB]) target.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

export default function ParticleField({
  openingRef,
  shadeRef,
  night,
}: {
  openingRef: RefObject<HTMLElement | null>
  shadeRef: RefObject<HTMLDivElement | null>
  night: boolean
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<{ setNight: (night: boolean) => void; stop: () => void } | null>(null)
  const nightRef = useRef(night)
  nightRef.current = night

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let field: { setNight: (night: boolean) => void; stop: () => void } | null = null
    try {
      field = startField(host, openingRef, shadeRef, nightRef.current)
      fieldRef.current = field
    } catch (error) {
      console.error(error)
      host.style.opacity = '0'
      if (shadeRef.current) shadeRef.current.style.opacity = '1'
    }
    return () => {
      fieldRef.current = null
      field?.stop()
    }
  }, [openingRef, shadeRef])

  useEffect(() => {
    nightRef.current = night
    fieldRef.current?.setNight(night)
  }, [night])

  return <div className="particle-field" ref={hostRef} aria-hidden="true" />
}
