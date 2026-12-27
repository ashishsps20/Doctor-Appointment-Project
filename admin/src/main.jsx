import { createRoot, } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { BrowserRouter } from 'react-router-dom'
import axios from 'axios'
import AdminContextProvider from './context/AdminContextProvider.jsx'
import AppContextProvider from './context/AppContextProvider.jsx'
import DoctorContextProvider from './context/DoctorContextProvider.jsx'

// Expired or retired credentials require a fresh login until refresh sessions ship.
axios.interceptors.response.use(response => response, error => {
    if (error.response?.status === 401) {
        const headers = error.config?.headers
        for (const key of ['aToken', 'dToken']) {
            const current = localStorage.getItem(key)
            if (current && (headers?.get(key) === current || headers?.get('Authorization') === 'Bearer ' + current)) {
                localStorage.removeItem(key)
                window.location.replace('/')
                break
            }
        }
    }
    return Promise.reject(error)
})

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AdminContextProvider>
      <DoctorContextProvider>
        <AppContextProvider>  
        <App />
        </AppContextProvider>
      </DoctorContextProvider>
    </AdminContextProvider>
  </BrowserRouter>,
)
