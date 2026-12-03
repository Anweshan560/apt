/**
 * A localStorage stand-in for the test run.
 *
 * `src/lib/storage.js` is the only thing in the app that touches the real one,
 * and everything under test is otherwise plain logic — so the suite runs in
 * `node` with this Map behind it rather than booting a whole DOM. It is also
 * the more honest fixture: a plain object with no quota, no origin rules and
 * no state carried between files.
 */
class MemoryStorage {
  #store = new Map()

  get length() {
    return this.#store.size
  }

  key(index) {
    return [...this.#store.keys()][index] ?? null
  }

  getItem(key) {
    return this.#store.has(String(key)) ? this.#store.get(String(key)) : null
  }

  setItem(key, value) {
    this.#store.set(String(key), String(value))
  }

  removeItem(key) {
    this.#store.delete(String(key))
  }

  clear() {
    this.#store.clear()
  }
}

const storage = new MemoryStorage()

/*
 * jsdom brings its own localStorage, and component tests want that one. Only
 * stand in when there is nothing there — which is the `node` environment.
 */
const alreadyReal =
  typeof globalThis.localStorage === 'object' &&
  typeof globalThis.localStorage?.getItem === 'function'


/*
 * `clearAll` walks `Object.keys(localStorage)`, which on the real thing lists
 * the stored keys. A class instance would list none, so the keys are mirrored
 * onto the object itself via a proxy.
 */
if (!alreadyReal) globalThis.localStorage = new Proxy(storage, {
  ownKeys: (target) => [...Array(target.length).keys()].map((i) => target.key(i)),
  getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
  get: (target, prop) => {
    const value = Reflect.get(target, prop)
    return typeof value === 'function' ? value.bind(target) : value
  },
})

/*
 * Testing Library only registers its own cleanup when Vitest globals are on.
 * They are not, so without this each `render()` in a file stacks another copy
 * of the component into the same document and queries start finding several.
 */
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(cleanup)
