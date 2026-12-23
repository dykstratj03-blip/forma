import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const source=readFileSync('worker/index.js','utf8')
const version=createHash('sha256').update(source).digest('hex').slice(0,16)
mkdirSync('dist',{recursive:true})
writeFileSync('dist/index.js',source.replaceAll('BUILD_TAG',version))
