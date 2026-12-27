import { expect, it } from 'vitest'

it('intentionally fails to verify the CI gate', () => {
    expect(true).toBe(false)
})
