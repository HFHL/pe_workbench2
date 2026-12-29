import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'
import './studio.css'
import './panels.css'
import './editor.css'
import './assistant.css'
import './views.css'
import './forms.css'
import './agentdesk.css'
import './dashboard.css'
import './collaboration.css'
import './ashare.css'
import './watchlist.css'

import { loadCatalog } from './viewer/originals'
import './viewer/viewer.css'

function mount() {
  createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
}
if (import.meta.env.DEV) loadCatalog().then(mount)
else mount()
