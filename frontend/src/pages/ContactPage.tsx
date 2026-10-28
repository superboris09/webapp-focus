import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'

export default function ContactPage() {
  return (
    <>
      <SiteHeader />
      <main className="prose-page">
        <p className="kicker">Contact</p>
        <h1>The public address is not listed yet.</h1>
        <p>
          When the operator adds an email or a mailing address, it will appear here. There is no form
          pretending to send a message.
        </p>
        <section id="offices" aria-labelledby="offices-title">
          <h2 id="offices-title">Offices</h2>
          <p>No public office address has been added.</p>
        </section>
      </main>
      <SiteFooter />
    </>
  )
}
