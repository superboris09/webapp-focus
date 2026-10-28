import { Link } from 'react-router-dom'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'

export default function TermsPage() {
  return (
    <>
      <SiteHeader />
      <main className="prose-page">
        <p className="kicker">Terms</p>
        <h1>Draft terms for a personal study account.</h1>
        <p>
          Each student has a separate account. The product shows a student their own subjects, weeks,
          and sessions. The operator’s legal name and address are not published on this page yet.
        </p>
        <p>
          A week becomes scheduled when the student accepts it. Study already finished is kept if a
          later day is rearranged.
        </p>
        <p>
          <Link to="/contact">Contact</Link> is where the published address will be added.
        </p>
      </main>
      <SiteFooter />
    </>
  )
}
