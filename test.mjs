import './build.mjs'
const app=(await import('./dist/index.js')).default
import assert from 'node:assert/strict'
const get=path=>app.fetch(new Request('https://localhost/'+path),{})
const {version}=await (await get('version')).json()
assert.match(version,/^[a-f0-9]{16}$/)
const page=await (await get('')).text()
assert(page.includes(version)&&page.includes('America/New_York')&&page.includes('ICT IFVG'))
new Function(page.split('<script>')[1].split('</script>')[0])
console.log('Forma source and version checks passed')
