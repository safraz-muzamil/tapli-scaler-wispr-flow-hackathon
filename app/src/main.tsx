import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import './i18n'
import App from './App'
import { AuthProvider } from './hooks/useAuth'
import { UIProvider } from './hooks/useUI'
import { Toaster } from './components/ui/sonner'
import { Tracker } from './components/shared/Tracker'
import './index.css'
import { keepServerAwake } from './lib/wake'

keepServerAwake()

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: false, refetchOnWindowFocus: true } } })

/** Remount the screens when the language changes, so every string (including dates) is redrawn. */
function Root() {
  const { i18n } = useTranslation()
  return (
    <UIProvider key={i18n.language}>
      <App />
      <Tracker />
      <Toaster />
    </UIProvider>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Root />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
)
