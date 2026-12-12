import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { resolveLanguage, t, monthlyPrice, documentCount, displayActor } from '../src/i18n.ts'
import { SignIn } from '../src/Account.tsx'
import { sections, size } from '../src/shared.tsx'
import { french } from '../src/locales/fr.ts'

test('English is the default and only an explicit preference enables French', () => {
  assert.equal(resolveLanguage(), 'en')
  assert.equal(resolveLanguage('de', 'es'), 'en')
  assert.equal(resolveLanguage('fr'), 'fr')
  assert.equal(resolveLanguage(undefined, 'fr'), 'fr')
  assert.equal(resolveLanguage('en', 'fr'), 'en')
  assert.equal(t('New database'), 'New database')
  assert.equal(french['Overview'], 'Vue d’ensemble')
  assert.equal(sections.overview[0], 'Overview')
  assert.equal(sections.explorer[0], 'Explorer')
  assert.equal(documentCount(1), '1 document')
  assert.equal(documentCount(2), '2 documents')
  assert.equal(monthlyPrice(19), '$19 per month')
  assert.deepEqual(size(1024), ['1', 'KiB'])
})

test('The sign-in and claim screens render English before any language is chosen', async () => {
  const html = await readFile(new URL('../src/index.html', import.meta.url), 'utf8')
  assert.match(html, /<html lang="en">/)
  for (const claim of [false, true]) {
    const page = renderToStaticMarkup(createElement(SignIn, { claim }))
    assert.ok(page.includes(claim ? 'Claim your database' : 'Sign in to your workspace'))
    assert.ok(page.includes('Email address') && page.includes('Send me a code'))
    assert.ok(page.includes('lang="fr"'))
  }
})

test('Only synthetic demo activity uses translated actor aliases', () => {
  const entry = { actor: french['Kitchen agent'], created_at: '2025-03-01T10:00:00Z' }
  assert.equal(displayActor(entry), entry.actor)
  assert.equal(displayActor(entry, '2025-02-01T10:00:00Z'), entry.actor)
  assert.equal(displayActor(entry, '2025-03-01T12:00:00Z'), 'Kitchen agent')
})
