import { readFileSync, writeFileSync, renameSync, lstatSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { pathToFileURL } from 'node:url'
import Stripe from 'stripe'
import { provisionStripe } from '../server/stripeSetup.ts'
export { provisionStripe }
function requireSetting(valid: unknown, message: string): asserts valid {
  if (!valid) throw new Error(message)
}

async function setup() {
  requireSetting(lstatSync('.env').isFile(), 'Use a local .env file.')
  const original = readFileSync('.env', 'utf8')
  const env = parseEnv(original)
  const live = process.argv.includes('--live')
  const settings = await provisionStripe(env, live)
  let updated = original.trimEnd() + '\n'
  for (const [name, value] of Object.entries(settings)) {
    const line = new RegExp('^\\s*(?:export[ \\t]+)?' + name + '[ \\t]*=.*$', 'gm')
    updated = updated.replace(line, '').trimEnd() + '\n' + name + '=' + value + '\n'
  }
  requireSetting(original === readFileSync('.env', 'utf8'), '.env changed during setup. Run again.')
  const temp = '.env.stripe-' + process.pid
  writeFileSync(temp, updated, { mode: 0o600, flag: 'wx' })
  renameSync(temp, '.env')
  console.log(
    'Stripe ' + (live ? 'live' : 'test') + ' settings saved in .env. Recreate the app container to apply.',
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  setup().catch((error) => {
    if (error instanceof Stripe.errors.StripeError)
      console.error('Stripe setup failed', error.type, error.code, error.requestId)
    else console.error(error.code || error.message)
    process.exitCode = 1
  })
