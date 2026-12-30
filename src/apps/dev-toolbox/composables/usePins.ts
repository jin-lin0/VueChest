import { inject, type InjectionKey } from 'vue'

interface Pins {
  has: (id: string) => boolean
  toggle: (id: string) => void
}
export const PINS: InjectionKey<Pins> = Symbol('toolbox-pins')
export const usePins = () => inject(PINS)!
