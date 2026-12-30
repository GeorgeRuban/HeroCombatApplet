import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import '../App.css'
import './patrol.css'
import Patrol from './Patrol'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Patrol />
  </StrictMode>,
)
