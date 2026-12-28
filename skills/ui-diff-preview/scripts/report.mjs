import { asset, json } from './bridge.mjs'
export function report(data) {
  return asset('shell.html')
    .replace('__CLIENT__', () => asset('client.js'))
    .replace('__MODEL__', () => json(data))
}
