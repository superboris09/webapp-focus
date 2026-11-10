import { Link } from 'react-router-dom'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'

export default function NotFoundPage() {
  return (
    <>
      <SiteHeader />
      <main className="prose-page">
        <p className="kicker">Missing page</p>
        <h1>This address is not on the site.</h1>
        <p>
          The page may have moved. <Link to="/">Return to the introduction</Link>.
        </p>
      </main>
      <SiteFooter />
    </>
  )
}
