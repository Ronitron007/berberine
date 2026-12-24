import { createContext, useContext } from 'react'

const TabShown = createContext(false)

export const TabShownProvider = TabShown.Provider

export function useTabShown(): boolean {
  return useContext(TabShown)
}
