import { Link } from 'react-router-dom'

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-brand">
        <strong>Focus</strong>
        <p>A study week for one student. Your subjects stay on your account.</p>
      </div>
      <nav aria-label="Footer">
        <Link to="/terms">Terms</Link>
        <Link to="/contact">Contact</Link>
        <Link to="/contact#offices">Offices</Link>
      </nav>
    </footer>
  )
}
