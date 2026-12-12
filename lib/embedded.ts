import { createContext } from 'react'

// True when a patient screen is shown under the shared top bar, which already
// carries the back button and the page title.
export const EmbeddedCtx = createContext(false)

// Space taken by floating bars (top header and bottom tab bar). When a page is drawn
// full-screen behind them, it uses this to keep its first and last items clear.
export const ChromeInsetCtx = createContext({ top: 0, bottom: 0 })

// Lets a page that has its own inner screens (like Care Team: list, visit, profile) take the
// back action first. The handler returns true when it handled it, false to leave it to the app.
export const subBack: { current: null | (() => boolean) } = { current: null }

// Set by another page (like Messages) to open a doctor's profile as soon as Care Team shows.
export const pendingProfile: { name: string | null } = { name: null }
