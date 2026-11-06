import { ShaderGradient, ShaderGradientCanvas } from '@shadergradient/react'
import type { FocusTheme } from './useTheme'

const PAPER = '#efe6d6'
const CLAY = '#c9846a'
const MOSS = '#8eaa98'
const DARK_PAPER = '#1b1713'
const DARK_CLAY = '#6b4034'
const DARK_MOSS = '#3d5648'

function token(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

export default function PaperGradient({ animate, theme }: { animate: boolean; theme: FocusTheme }) {
  const dark = theme === 'dark'
  const paper = token('--paper', dark ? DARK_PAPER : PAPER)
  const clay = token('--wash-clay', dark ? DARK_CLAY : CLAY)
  const moss = token('--wash-moss', dark ? DARK_MOSS : MOSS)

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
        brightness={dark ? 0.42 : 1.15}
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
