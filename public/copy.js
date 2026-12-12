for (const button of document.querySelectorAll('.copyCode')) {
  const text = button.textContent
  button.addEventListener('click', async () => {
    const snippet = button.closest('.snippet, .cmd').querySelector('code').textContent
    try {
      await navigator.clipboard.writeText(snippet)
      button.textContent = '✓'
      setTimeout(() => (button.textContent = text), 1200)
    } catch {
      window.prompt(text, snippet)
    }
  })
}
