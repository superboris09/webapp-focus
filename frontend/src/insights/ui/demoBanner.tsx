/**
 * Unused demo banner and tag. The live Performance tab does not render these.
 * To bring them back, import SampleBanner and DemoTag in PerformancePage:
 * place <SampleBanner /> above the section nav, and <DemoTag /> beside the
 * Performance heading. The matching CSS is still in performance.css
 * (.sample-banner, .info-icon, .demo-tag).
 */

export function SampleBanner() {
  return (
    <div className="sample-banner" role="note">
      <span className="info-icon" aria-hidden="true">
        i
      </span>
      <p style={{ margin: 0 }}>Sample data. This is a demo student, not your numbers.</p>
    </div>
  )
}

export function DemoTag() {
  return <p className="demo-tag">Demo data</p>
}
