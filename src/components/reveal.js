const targets = [
  '[data-reveal]', '[data-reveal-group] > *', '.app-content .page-heading',
  '.app-content .panel', '.auth-card', 'main.legal', '.site-footer',
].join(',')

export function observeReveals(root) {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue
      observer.unobserve(target)
      target.classList.add('motion-visible')
    }
  }, { rootMargin: '0px 0px 32px' })

  for (const element of root.querySelectorAll(targets)) observer.observe(element)
  return observer
}
