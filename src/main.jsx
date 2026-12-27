// Bundle (25 Dec, round 2): no global Buffer polyfill on the landing path
// (~26 KB). Only PDF generation needs it, and downloadFullReport.js sets
// globalThis.Buffer itself before dynamically importing @react-pdf/renderer.

import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App.jsx'
import RootErrorBoundary from './components/common/RootErrorBoundary.jsx'
import { installChunkReloadHandler } from './lib/chunkReload.js'
import './index.css'

// Stale tab after a deploy: reload once instead of showing a chunk error.
installChunkReloadHandler()

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 5 * 60 * 1000 },
    mutations: { retry: 0 },
  },
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </RootErrorBoundary>
  </React.StrictMode>
)
