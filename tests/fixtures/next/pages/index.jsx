import React, { useState } from 'react'
export default function Page({ mode }) {
  const [open, setOpen] = useState(false)
  return (
    <main style={{ colorScheme: 'light dark', background: 'Canvas', color: 'CanvasText', padding: 32 }}>
      <h1>{mode}</h1>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && <section>Welcome</section>}
    </main>
  )
}
export async function getServerSideProps() {
  return { props: { mode: 'Request rendered' } }
}
