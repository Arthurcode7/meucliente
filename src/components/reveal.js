const targets = [
  '[data-reveal]', '[data-reveal-group] > *', '.app-content .page-heading',
  '.app-content .panel', '.auth-card', 'main.legal', '.site-footer',
].join(',')

export function observeReveals(root) {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const observer = new IntersectionObserver(entries => {
    // Só escalonar irmãos que chegam juntos. Um cartão isolado começa de imediato.
    const groups = new Map()
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !target.classList.contains('motion-pending')) continue
      observer.unobserve(target)
      const group = target.parentElement
      if (group?.matches('[data-reveal-group], .metrics, .dashboard-grid, .settings-grid')) {
        const index = groups.get(group) ?? 0
        if (index) target.classList.add(index === 1 ? 'motion-second' : 'motion-later')
        groups.set(group, index + 1)
      }
      target.classList.replace('motion-pending', 'motion-visible')
    }
  }, { rootMargin: '0px 0px 8px' })

  for (const element of root.querySelectorAll(targets)) {
    element.classList.add('motion-pending')
    observer.observe(element)
  }
  return observer
}
