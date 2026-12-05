import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { FEATURE_IMAGES } from './featureImages'
import { GUIDE_KICKER, GUIDE_LEAD, GUIDE_SOON_TITLE, GUIDE_TITLE, describeFeatures } from './featureCopy'
import { loadParallax, parallaxAllowed, readParallaxSignals } from './parallaxGate'

export default function FeatureGuide() {
  const features = describeFeatures()
  const ready = features.filter((feature) => !feature.comingSoon)
  const later = features.filter((feature) => feature.comingSoon)

  return (
    <section className="guide" aria-labelledby="guide-title">
      <div className="guide-inner">
        <p className="kicker">{GUIDE_KICKER}</p>
        <h2 id="guide-title">{GUIDE_TITLE}</h2>
        <p className="guide-lead">{GUIDE_LEAD}</p>
        <div className="guide-list">
          {ready.map((feature) => (
            <article key={feature.id} className="guide-block">
              <div className="guide-copy">
                <h3 id={`guide-${feature.id}`}>{feature.label}</h3>
                <p>{feature.summary}</p>
                {feature.href ? (
                  <Link className="button" to={feature.href}>
                    Open {feature.label}
                  </Link>
                ) : null}
              </div>
              <GuidePhoto id={feature.id} alt={feature.alt ?? feature.label} labelledBy={`guide-${feature.id}`} />
            </article>
          ))}
        </div>
        <div className="guide-soon">
          <h2 id="guide-soon-title">{GUIDE_SOON_TITLE}</h2>
          <ul>
            {later.map((feature) => (
              <li key={feature.id}>
                <h3>{feature.label}</h3>
                <p>{feature.summary}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

function GuidePhoto({ id, alt, labelledBy }: { id: string; alt: string; labelledBy: string }) {
  const image = FEATURE_IMAGES[id]
  const hold = useRef<HTMLElement>(null)
  const [live, setLive] = useState(false)

  useEffect(() => {
    const node = hold.current
    if (!node || !image || typeof IntersectionObserver === 'undefined' || !parallaxAllowed(readParallaxSignals())) return
    let cancelled = false
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        void loadParallax(() => import('../vendor/img-auto-parallax/define')).then((loaded) => {
          if (!cancelled && loaded && parallaxAllowed(readParallaxSignals())) setLive(true)
        })
      },
      { rootMargin: '240px' },
    )
    observer.observe(node)
    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [image])

  if (!image) return null

  const frame = { ['--guide-ratio' as string]: `${image.width} / ${image.height}` }

  if (live) {
    return (
      <figure className="guide-photo" style={frame} aria-labelledby={labelledBy}>
        <img-auto-parallax
          src={image.src}
          alt={alt}
          src-depth={image.depth}
          renderer="webgl"
          strength="0.035"
          loading="lazy"
          width={image.width}
          height={image.height}
        />
      </figure>
    )
  }

  return (
    <figure className="guide-photo" style={frame} ref={hold as RefObject<HTMLElement>} aria-labelledby={labelledBy}>
      <img src={image.src} alt={alt} width={image.width} height={image.height} loading="lazy" decoding="async" />
    </figure>
  )
}
