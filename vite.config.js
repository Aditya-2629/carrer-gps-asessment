import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      buffer: 'buffer',
    },
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      '@tanstack/react-query',
      '@react-pdf/renderer',
      'react-is',
      'prop-types',
      'buffer',
      'framer-motion',
      'lucide-react',
      '@phosphor-icons/react',
      'recharts',
      'axios',
      'zustand',
      'posthog-js',
      'gsap',
      'canvas-confetti',
      'clsx',
      'tailwind-merge',
      'zod',
      'react-hook-form',
      '@hookform/resolvers/zod',
    ],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Bundle rule (25 Dec): only name vendor chunks for packages the
          // landing entry itself uses. Naming pdf/charts vendor chunks made
          // shared transitive deps (buffer/react-is/prop-types…) land inside
          // them, so the entry statically imported 1 symbol from each and
          // Vite modulepreloaded the whole ~1.2 MB pdf-vendor + ~355 KB
          // charts-vendor on first paint. PDF (dynamic import on download
          // click) and recharts (lazy ReportDashboard) now split naturally
          // into lazy chunks. Match exact package names, never substrings:
          // substring 'react' would also capture @react-pdf/renderer.
          const pkg = id.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1]
          if (!pkg) return undefined
          if (pkg === 'framer-motion' || pkg === 'motion-dom' || pkg === 'motion-utils') {
            return 'motion-vendor'
          }
          if (
            pkg === 'react' ||
            pkg === 'react-dom' ||
            pkg === 'scheduler' ||
            pkg === 'zustand' ||
            pkg.startsWith('@tanstack/')
          ) {
            return 'react-vendor'
          }
          return undefined
        },
      },
    },
    chunkSizeWarningLimit: 1400,
  },
})