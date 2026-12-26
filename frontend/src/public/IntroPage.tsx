import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useScroll } from 'framer-motion'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import ContinueAsGuest from '../identity/ContinueAsGuest'
import FeatureGuide from './FeatureGuide'
import IntroEffectsBoundary from './IntroEffectsBoundary'
import PinnedWeek from './PinnedWeek'
import SplitScrollText from './SplitScrollText'
import { INTRO_GUEST_HREF } from './introCopy'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'
import { useScrollProgress } from './useScrollProgress'
import { useTheme } from './useTheme'

const PaperGradient = lazy(() => import('./PaperGradient'))
const SpotlightReveal = lazy(() => import('./SpotlightReveal'))
const ScrollFireBeam = lazy(() => import('./ScrollFireBeam'))

export default function IntroPage() {
  const { t } = useI18n()
  const openingRef = useRef<HTMLElement>(null)
  const shadeRef = useRef<HTMLDivElement>(null)
  const stepsRef = useRef<HTMLElement>(null)
  const reduced = usePrefersReducedMotion()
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

  const steps = [
    { title: t('home.step1Title'), body: t('home.step1Body') },
    { title: t('home.step2Title'), body: t('home.step2Body') },
    { title: t('home.step3Title'), body: t('home.step3Body') },
  ]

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
          <>
            <Suspense fallback={null}>
              <SpotlightReveal openingRef={openingRef} shadeRef={shadeRef} night={night} still />
            </Suspense>
            <Suspense fallback={null}>
              <ScrollFireBeam night={night} still />
            </Suspense>
            <div className="story-shade" ref={shadeRef} aria-hidden="true" />
          </>
        ) : (
          <>
            <Suspense fallback={null}>
              <SpotlightReveal openingRef={openingRef} shadeRef={shadeRef} night={night} />
            </Suspense>
            <Suspense fallback={null}>
              <ScrollFireBeam night={night} />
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
      <main className="intro-main">
        <section className="opening" ref={openingRef}>
          <p className="kicker">{t('home.kicker')}</p>
          <SplitScrollText
            as="h1"
            text={t('home.title')}
            progress={openingProgress}
          />
          <SplitScrollText
            as="p"
            className="lede"
            text={t('home.lede')}
            progress={openingProgress}
            mode="fade"
          />
          <p className="opening-note">
            {t('home.openingLead')} <Link to={INTRO_GUEST_HREF}>{t('home.guest')}</Link>
            {t('home.openingNoteAfterGuest')}
            <Link to="/signup">{t('home.createAccount')}</Link>
            {t('home.openingNoteOr')}
            <Link to="/login">{t('home.logIn')}</Link>
            {t('home.openingNoteEnd')}
          </p>
          <ContinueAsGuest />
        </section>

        <PinnedWeek />

        <section className="steps" ref={stepsRef} aria-labelledby="steps-title">
          <SplitScrollText
            as="h2"
            id="steps-title"
            text={t('home.stepsTitle')}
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

        <FeatureGuide />
      </main>
      <SiteFooter />
    </>
  )
}
