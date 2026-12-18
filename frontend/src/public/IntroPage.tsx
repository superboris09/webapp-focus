import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useMotionValueEvent, useScroll } from 'framer-motion'
import { Link } from 'react-router-dom'
import PuppyCompanion from '../dashboard/PuppyCompanion'
import { heroLook, heroPanAlong } from '../dashboard/dashboardHub'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import IntroEffectsBoundary from './IntroEffectsBoundary'
import PinnedWeek from './PinnedWeek'
import SplitScrollText from './SplitScrollText'
import { useScrollProgress } from './useScrollProgress'
import { INTRO_GUEST_HREF, INTRO_GUEST_LABEL, INTRO_OPENING_LEAD } from './introCopy'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'
import { useTheme } from './useTheme'

const PaperGradient = lazy(() => import('./PaperGradient'))
const ParticleField = lazy(() => import('./ParticleField'))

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
  const [pan, setPan] = useState(() => heroPanAlong(0, reduced))
  const { theme } = useTheme()
  const night = theme === 'dark'
  const [shadeReady, setShadeReady] = useState(false)
  useScrollProgress(stepsRef, 'enter')

  const { scrollYProgress: openingProgress } = useScroll({
    target: openingRef,
    offset: ['start start', 'end start'],
  })
  const { scrollYProgress: stepsProgress } = useScroll({
    target: stepsRef,
    offset: ['start end', 'start 0.35'],
  })

  useMotionValueEvent(openingProgress, 'change', (unit) => {
    const next = heroPanAlong(unit, reduced)
    setPan((current) => (current.x === next.x && current.y === next.y ? current : next))
  })

  useEffect(() => {
    setPan(heroPanAlong(openingProgress.get(), reduced))
  }, [openingProgress, reduced])

  useEffect(() => {
    if (reduced) return
    const opening = openingRef.current
    if (!opening) return
    const sync = () => {
      if (opening.getBoundingClientRect().top < -24) setShadeReady(true)
    }
    sync()
    window.addEventListener('scroll', sync, { passive: true })
    return () => window.removeEventListener('scroll', sync)
  }, [reduced])

  return (
    <>
      <SiteHeader scene={reduced ? undefined : openingProgress} />
      <IntroEffectsBoundary>
        {reduced ? (
          <div className="story-shade is-steady" aria-hidden="true" />
        ) : (
          <>
            <Suspense fallback={null}>
              <ParticleField openingRef={openingRef} shadeRef={shadeRef} night={night} />
            </Suspense>
            <div className="story-shade" ref={shadeRef} aria-hidden="true">
              {shadeReady ? (
                <Suspense fallback={null}>
                  <PaperGradient key={theme} animate theme={theme} />
                </Suspense>
              ) : null}
            </div>
          </>
        )}
      </IntroEffectsBoundary>
      <main>
        <section className="opening" ref={openingRef}>
          <div className="home-hero">
            <PuppyCompanion focusId="home" look={heroLook(pan.y, reduced)} reduced={reduced} pan={pan} />
          </div>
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
            {INTRO_OPENING_LEAD} <Link to={INTRO_GUEST_HREF}>{INTRO_GUEST_LABEL}</Link>,{' '}
            <Link to="/signup">create an account</Link>, or <Link to="/login">log in</Link>.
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
