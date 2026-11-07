import { motion, useTransform, type MotionValue } from 'framer-motion'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'

type TagName = 'h1' | 'h2' | 'h3' | 'p'

type SplitScrollTextProps = {
  text: string
  progress: MotionValue<number>
  as?: TagName
  id?: string
  className?: string
  from?: number
  to?: number
  /** Together at the start of the range, apart at the end. `gather` does the reverse. */
  gather?: boolean
  /** Long lines fade in place. Short headings split apart. */
  mode?: 'split' | 'fade'
}

export default function SplitScrollText({
  text,
  progress,
  as: Tag = 'p',
  id,
  className,
  from = 0,
  to = 1,
  gather = false,
  mode = 'split',
}: SplitScrollTextProps) {
  const reduced = usePrefersReducedMotion()
  const words = text.split(' ')

  if (reduced) {
    return (
      <Tag id={id} className={className}>
        {text}
      </Tag>
    )
  }

  return (
    <Tag id={id} className={className}>
      {words.map((word, index) => (
        <SplitWord
          key={`${word}-${index}`}
          word={word}
          index={index}
          last={index === words.length - 1}
          progress={progress}
          from={from}
          to={to}
          gather={gather}
          mode={mode}
          lockOpacity={mode === 'fade' || Tag === 'p'}
        />
      ))}
    </Tag>
  )
}

function SplitWord({
  word,
  index,
  last,
  progress,
  from,
  to,
  gather,
  mode,
  lockOpacity,
}: {
  word: string
  index: number
  last: boolean
  progress: MotionValue<number>
  from: number
  to: number
  gather: boolean
  mode: 'split' | 'fade'
  lockOpacity: boolean
}) {
  const side = index % 2 === 0 ? -1 : 1
  const distance = mode === 'fade' ? 0 : 36 + (index % 4) * 22
  const lift = mode === 'fade' ? 10 : ((index % 3) - 1) * 18
  const startX = gather ? side * distance : 0
  const endX = gather ? 0 : side * distance
  const startY = gather ? lift : 0
  const endY = gather ? 0 : lift
  const x = useTransform(progress, [from, to], [startX, endX])
  const y = useTransform(progress, [from, to], [startY, endY])
  const turn = mode === 'fade' ? 0 : side * 8
  const rotate = useTransform(progress, [from, to], gather ? [turn, 0] : [0, turn])
  const opacity = useTransform(
    progress,
    [from, to],
    lockOpacity ? [1, 1] : gather ? [0, 1] : [1, 0],
  )

  return (
    <motion.span className="split-word" style={{ x, y, rotate, opacity }}>
      {word}
      {last ? '' : ' '}
    </motion.span>
  )
}
