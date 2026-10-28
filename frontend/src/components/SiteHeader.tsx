import { Link, NavLink } from 'react-router-dom'

export default function SiteHeader() {
  return (
    <header className="site-header">
      <Link className="wordmark" to="/">
        <span className="wordmark-mark" aria-hidden="true" />
        Focus
      </Link>
      <nav className="header-nav" aria-label="Account">
        <NavLink className="text-link" to="/login">
          Log in
        </NavLink>
        <NavLink className="button button-solid" to="/signup">
          Sign up
        </NavLink>
      </nav>
    </header>
  )
}
