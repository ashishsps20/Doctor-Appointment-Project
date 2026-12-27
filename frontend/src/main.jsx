import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { BrowserRouter } from 'react-router-dom'
import axios from 'axios'
import { AppContextProvider } from './context/AppContext.jsx'


// Expired or retired credentials require a fresh login until refresh sessions ship.
axios.interceptors.response.use(response => response, error => {
    if (error.response?.status === 401) {
        const headers = error.config?.headers
        for (const key of ['token']) {
            const current = localStorage.getItem(key)
            if (current && (headers?.get(key) === current || headers?.get('Authorization') === 'Bearer ' + current)) {
                localStorage.removeItem(key)
                sessionStorage.removeItem('prescripto_current_chat')
                window.location.replace('/login')
                break
            }
        }
    }
    return Promise.reject(error)
})

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AppContextProvider>
      <App />
    </AppContextProvider>
  </BrowserRouter>,
)
