import globals from 'globals'
export default [
  { ignores: ['dist/**', '.wrangler/**', 'playwright-report/**', 'test-results/**'] },
  { files: ['**/*.{js,mjs}'], languageOptions: { globals: { ...globals.browser, ...globals.node } }, rules: { 'no-undef': 'error', 'no-unused-vars': 'error' } }
]
