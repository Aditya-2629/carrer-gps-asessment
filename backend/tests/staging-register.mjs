// node --import ./tests/staging-register.mjs tests/verify_<suite>.js
import { register } from 'node:module'
register('./staging-loader.mjs', import.meta.url)
