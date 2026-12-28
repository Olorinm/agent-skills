// Synthetic fixture for the inbox demo only.
window.fetch = async (input) => {
  if (String(input) === '/api/list') return Response.json({ title: 'Release inbox' })
  throw Error('Unmapped request')
}
window.WebSocket = class {
  constructor() {
    queueMicrotask(() => this.onmessage?.({ data: 'Read updates' }))
  }
}
