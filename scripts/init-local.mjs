import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'

const secret = () => randomBytes(32).toString('hex')
const settings = [
    'ADMIN_EMAIL=admin@example.test',
    'ADMIN_PASSWORD=' + secret(),
    'JWT_SECRET=' + secret(),
    'DEMO_PASSWORD=' + secret(),
    ''
]
try {
    writeFileSync(new URL('../.env', import.meta.url), settings.join('\n'), { flag: 'wx', mode: 0o600 })
    console.log('Generated local credentials in .env. Use DEMO_PASSWORD for the patient and doctor fixtures.')
} catch (error) {
    if (error.code !== 'EEXIST') throw error
    console.log('Using the existing root .env.')
}
