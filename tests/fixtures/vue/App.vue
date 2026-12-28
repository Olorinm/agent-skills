<script setup>
import { ref } from 'vue'
const open = ref(false)
const show = () => {
  location.hash = '/tasks'
  open.value = true
}
</script>
<template>
  <main>
    <h2>Today</h2>
    <button @click="show">Open tasks</button>
    <section v-if="open">Review public release</section>
  </main>
</template>
<style>
html {
  background: #f2f3f4;
  color: #253045;
}
html.dark {
  background: #222;
  color: white;
}
button {
  color: inherit;
  background: transparent;
  border: 1px solid;
  padding: 10px;
}
</style>
