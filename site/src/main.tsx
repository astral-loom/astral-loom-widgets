import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'astral-loom-widgets/styles.css'
import './styles/theme.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
