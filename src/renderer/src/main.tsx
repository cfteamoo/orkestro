import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { App } from './App'

// Scrollbars appear only while an element is being scrolled, like macOS ("when scrolling").
const scrollTimers = new WeakMap<Element, ReturnType<typeof setTimeout>>()
document.addEventListener(
  'scroll',
  (e) => {
    const el = e.target instanceof Element ? e.target : document.documentElement
    el.classList.add('is-scrolling')
    const t = scrollTimers.get(el)
    if (t) clearTimeout(t)
    scrollTimers.set(el, setTimeout(() => el.classList.remove('is-scrolling'), 900))
  },
  true
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
