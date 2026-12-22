import { useRef } from 'react'
import { useScroll } from 'framer-motion'
import { useI18n } from '../i18n'
import SplitScrollText from './SplitScrollText'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'
import { useScrollProgress } from './useScrollProgress'

export default function PinnedWeek() {
  const { t } = useI18n()
  const stageRef = useRef<HTMLElement>(null)
  const reduced = usePrefersReducedMotion()
  useScrollProgress(stageRef, 'pin')
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start start', 'end end'],
  })

  const days = [
    { name: t('home.dayMon'), subject: t('home.subjectAlgebra'), level: t('home.levelHard'), levelClass: 'hard', minutes: t('home.minutes90'), lag: '36px' },
    { name: t('home.dayTue'), subject: t('home.subjectBiology'), level: t('home.levelMedium'), levelClass: 'medium', minutes: t('home.minutes60'), lag: '28px' },
    { name: t('home.dayWed'), subject: t('home.subjectHistory'), level: t('home.levelEasy'), levelClass: 'easy', minutes: t('home.minutes45'), lag: '20px' },
    { name: t('home.dayThu'), subject: t('home.subjectChemistry'), level: t('home.levelMedium'), levelClass: 'medium', minutes: t('home.minutes60'), lag: '16px' },
    { name: t('home.dayFri'), subject: t('home.subjectEssay'), level: t('home.levelEasy'), levelClass: 'easy', minutes: t('home.minutes45'), lag: '12px' },
    { name: t('home.daySat'), subject: t('home.subjectReview'), level: t('home.levelEasy'), levelClass: 'easy', minutes: t('home.minutes30'), lag: '8px' },
    { name: t('home.daySun'), subject: t('home.subjectOpen'), level: t('home.levelBuffer'), levelClass: 'buffer', minutes: t('home.rest'), lag: '0px' },
  ]

  return (
    <section className="pin-stage" ref={stageRef} aria-labelledby="week-picture-title">
      <div className="pin-sticky">
        <div className="pin-copy">
          <p className="kicker">{t('home.weekKicker')}</p>
          <SplitScrollText
            as="h2"
            id="week-picture-title"
            text={t('home.weekTitle')}
            progress={scrollYProgress}
            from={0.55}
            to={1}
          />
          <p>
            {t('home.weekLead')}
            {reduced ? '' : t('home.weekScroll')}
          </p>
        </div>
        <div className="week-sheet" aria-label={t('home.sampleWeek')}>
          <ol className="week">
            {days.map((day) => (
              <li
                className={`day day-${day.levelClass}`}
                key={day.name}
                style={{ ['--lag' as string]: day.lag }}
              >
                <span className="day-name">{day.name}</span>
                <span className="day-subject">{day.subject}</span>
                <span className="day-level">{day.level}</span>
                <span className="day-minutes">{day.minutes}</span>
              </li>
            ))}
          </ol>
          <p className="buffer-band">
            <span>{t('home.hoursOpen')}</span>
            <span>{t('home.bufferEveryDay')}</span>
          </p>
        </div>
      </div>
    </section>
  )
}
