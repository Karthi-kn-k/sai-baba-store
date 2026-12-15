import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './welcome.css'
import './storefront.css'
import App from './App.tsx'
import { AuthProvider } from './context/AuthContext'
import { CartProvider } from './context/CartContext'
import { ToastProvider } from './context/ToastContext'
import { ThemeProvider } from './context/ThemeContext'
import { ShopProvider } from './context/ShopContext'

// The previous local walkthrough used these literal placeholders, never real sessions.
if (import.meta.env.MODE === 'store' && localStorage.getItem('accessToken') === 'local') {
  localStorage.removeItem('accessToken')
  if (localStorage.getItem('refreshToken') === 'local') localStorage.removeItem('refreshToken')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {import.meta.env.MODE === 'store' && (
      <div className="bg-amber-100 text-amber-950 text-center text-xs font-semibold px-3 py-2">
        Local preview · Live store data · Orders and admin changes are real
      </div>
    )}
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <ShopProvider>
              <App />
            </ShopProvider>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
)
