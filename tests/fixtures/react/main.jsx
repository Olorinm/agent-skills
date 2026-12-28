import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
function App() {
  const [count, setCount] = useState(0)
  return (
    <main>
      <h1>Selections</h1>
      <button onClick={() => setCount((n) => n + 1)}>Add item</button>
      {count > 0 && <section>Selected {count}</section>}
    </main>
  )
}
createRoot(document.getElementById('root')).render(<App />)
