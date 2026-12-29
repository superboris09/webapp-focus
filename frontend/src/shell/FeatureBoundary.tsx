import { Component, type ErrorInfo, type ReactNode } from 'react'

type Fallback = ReactNode | ((error: unknown, retry: () => void) => ReactNode)

type Props = {
  children: ReactNode
  resetKey?: string
  fallback?: Fallback
  silent?: boolean
}

type State = {
  failed: boolean
  error: unknown
}

/** Catches a render failure in one feature so the rest of the tree can stay up. */
export default class FeatureBoundary extends Component<Props, State> {
  state: State = { failed: false, error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, error }
  }

  componentDidCatch(error: unknown, _info: ErrorInfo) {
    console.error(error)
  }

  componentDidUpdate(previous: Props) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false, error: null })
    }
  }

  retry = () => {
    this.setState({ failed: false, error: null })
  }

  render() {
    if (!this.state.failed) return this.props.children
    if (this.props.silent) return null
    const { fallback } = this.props
    if (typeof fallback === 'function') return fallback(this.state.error, this.retry)
    if (fallback !== undefined) return fallback
    return null
  }
}
