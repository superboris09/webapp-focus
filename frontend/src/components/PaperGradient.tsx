import { ShaderGradient, ShaderGradientCanvas } from '@shadergradient/react'

const PAPER = '#efe6d6'
const CLAY = '#c9846a'
const MOSS = '#8eaa98'

function token(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

export default function PaperGradient({ animate }: { animate: boolean }) {
  const paper = token('--paper', PAPER)
  const clay = token('--wash-clay', CLAY)
  const moss = token('--wash-moss', MOSS)

  return (
    <ShaderGradientCanvas
      className="opening-canvas"
      pointerEvents="none"
      pixelDensity={1.25}
      fov={40}
      powerPreference="high-performance"
    >
      <ShaderGradient
        animate={animate ? 'on' : 'off'}
        type="waterPlane"
        shader="defaults"
        color1={paper}
        color2={clay}
        color3={moss}
        uSpeed={0.15}
        uStrength={1.4}
        uDensity={1.2}
        uFrequency={0}
        uAmplitude={2}
        brightness={1.15}
        grain="on"
        grainBlending={0.85}
        lightType="3d"
        cAzimuthAngle={180}
        cPolarAngle={90}
        cDistance={4.5}
        cameraZoom={1}
        positionX={0}
        positionY={0}
        positionZ={0}
        rotationX={50}
        rotationY={0}
        rotationZ={-60}
        reflection={0.1}
      />
    </ShaderGradientCanvas>
  )
}
