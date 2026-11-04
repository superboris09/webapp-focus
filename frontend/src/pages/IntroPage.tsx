import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import { useScroll } from 'framer-motion'
import { Link } from 'react-router-dom'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import PinnedWeek from '../components/PinnedWeek'
import SplitScrollText from '../components/SplitScrollText'
import { useScrollProgress } from '../useScrollProgress'
import { usePrefersReducedMotion } from '../usePrefersReducedMotion'
import { useTheme } from '../useTheme'

const PaperGradient = lazy(() => import('../components/PaperGradient'))
const ParticleField = lazy(() => import('../components/ParticleField'))

const steps = [
  {
    title: 'You judge the difficulty.',
    body: 'Hard, medium, and easy are yours. A subject is hard when you find it hard, not because a catalogue says so.',
  },
  {
    title: 'You accept the week before it is scheduled.',
    body: 'A draft can be rewritten. The live week changes only when you accept it.',
  },
  {
    title: 'One overrun moves the rest of the week.',
    body: 'Finished study stays put. What has not started can be rearranged, and each day still keeps its buffer and a single hard subject.',
  },
]

export default function IntroPage() {
  const openingRef = useRef<HTMLElement>(null)
  const shadeRef = useRef<HTMLDivElement>(null)
  const stepsRef = useRef<HTMLElement>(null)
  const reduced = usePrefersReducedMotion()
  const { theme } = useTheme()
  const night = theme === 'dark'
  useScrollProgress(stepsRef, 'enter')

  useLayoutEffect(() => {
    if (!night) return
    document.documentElement.classList.add('intro-night')
    return () => document.documentElement.classList.remove('intro-night')
  }, [night])

  const { scrollYProgress: openingProgress } = useScroll({
    target: openingRef,
    offset: ['start start', 'end start'],
  })
  const { scrollYProgress: stepsProgress } = useScroll({
    target: stepsRef,
    offset: ['start end', 'start 0.35'],
  })

  return (
    <>
      <SiteHeader scene={reduced ? undefined : openingProgress} />
      {reduced ? null : (
        <Suspense fallback={null}>
          <ParticleField openingRef={openingRef} shadeRef={shadeRef} night={night} />
        </Suspense>
      )}
      <div className={reduced ? 'story-shade is-steady' : 'story-shade'} ref={shadeRef} aria-hidden="true">
        <Suspense fallback={null}>
          <PaperGradient animate={!reduced} />
        </Suspense>
      </div>
      <main>
        <section className="opening" ref={openingRef}>
          <p className="kicker">Study week</p>
          <SplitScrollText
            as="h1"
            text="One hard subject a day. Three hours left open."
            progress={openingProgress}
          />
          <SplitScrollText
            as="p"
            className="lede"
            text="Mark the subjects you need to learn. A week is drafted around the ones you find hard. It is not scheduled until you accept it."
            progress={openingProgress}
            mode="fade"
          />
          <p className="opening-note">
            The timer and the calendar open after you have an account.{' '}
            <Link to="/signup">Create an account</Link> or <Link to="/login">log in</Link>.
          </p>
        </section>

        <PinnedWeek />

        <section className="steps" ref={stepsRef} aria-labelledby="steps-title">
          <SplitScrollText
            as="h2"
            id="steps-title"
            text="What you do with a week"
            progress={stepsProgress}
            gather
          />
          <ol>
            {steps.map((step, index) => (
              <li key={step.title} style={{ ['--lag' as string]: `${index * 18}px` }}>
                <SplitScrollText as="h3" text={step.title} progress={stepsProgress} gather />
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <SiteFooter />
    </>
  )
}
