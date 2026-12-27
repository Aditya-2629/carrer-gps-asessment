import React from 'react'
import { isChunkLoadError, reloadForStaleChunk } from '../../lib/chunkReload.js'

export default class RootErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    // Stale chunk after a deploy: reload once for the new bundle instead
    // of showing the candidate an error screen.
    if (isChunkLoadError(error) && reloadForStaleChunk()) return
    console.error('[RootErrorBoundary] Unhandled application error:', error, errorInfo)
    this.setState({ errorInfo })
  }

  handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload()
    }
  }

  handleReset = () => {
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.clear()
        const keysToRemove = [
          'career_gps_report_data',
          'career_gps_user_id',
          'career_gps_email',
          'career_gps_form_data',
          'career_gps_is_verified',
        ]
        keysToRemove.forEach((k) => localStorage.removeItem(k))
        window.location.href = '/'
      }
    } catch (_e) {
      window.location.href = '/'
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 font-sans">
          <div className="max-w-lg w-full bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl text-center space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto text-emerald-400">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>

            <div className="space-y-2">
              <h2 className="text-2xl font-bold text-white tracking-tight">
                Crafture Career GPS
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Something went wrong. Your saved answers are safe. Please refresh the page.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="py-2.5 px-5 rounded-xl text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] transition-colors shadow-lg cursor-pointer"
              >
                Refresh page
              </button>

              <button
                type="button"
                onClick={this.handleReset}
                className="py-2.5 px-5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-750 text-sm font-medium text-slate-200 transition-colors cursor-pointer"
              >
                Start again
              </button>
            </div>

          </div>
        </div>
      )
    }

    return this.props.children
  }
}

