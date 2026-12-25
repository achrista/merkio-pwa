import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getAccessToken, clearTokens, endSession } from './api/client'
import { pausePush, resumePush } from './utils/webPush'
import AuthScreen from './screens/AuthScreen'
import AppShell from './components/AppShell'

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(() => !!getAccessToken())

  const queryClient = useQueryClient()

  useEffect(() => {
    const onLogout = () => {
      queryClient.clear()
      setIsLoggedIn(false)
    }
    window.addEventListener('auth:logout', onLogout)
    return () => window.removeEventListener('auth:logout', onLogout)
  }, [queryClient])

  function handleLoginSuccess() {
    resumePush().catch(() => {})
    setIsLoggedIn(true)
  }

  function handleLogout() {
    // Nicht darauf warten: Abmelden muss auch offline sofort gehen
    pausePush(getAccessToken()).catch(() => {})
    endSession()
    clearTokens()
    // Nichts vom bisherigen Konto im Speicher lassen (gemeinsam genutzter Rechner)
    queryClient.clear()
    setIsLoggedIn(false)
  }

  if (!isLoggedIn) {
    return <AuthScreen onSuccess={handleLoginSuccess} />
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/*" element={<AppShell onLogout={handleLogout} />} />
      </Routes>
    </BrowserRouter>
  )
}
