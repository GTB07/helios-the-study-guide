import { describe, expect, it } from 'vitest'
import { isLoopbackHostname, requiresLoopbackPermission } from '../src/lib/api'

describe('local network access helpers', () => {
  it('recognises loopback hostnames', () => {
    for (const host of [
      'localhost',
      'app.localhost',
      '127.0.0.1',
      '127.4.5.6',
      '[::1]',
      '::1',
    ]) {
      expect(isLoopbackHostname(host)).toBe(true)
    }
    for (const host of [
      '',
      'gtb07.github.io',
      'example.com',
      '192.168.1.10',
      '10.0.0.1',
      '1270.0.0.1',
    ]) {
      expect(isLoopbackHostname(host)).toBe(false)
    }
  })

  it('gates only public pages that call a loopback API', () => {
    expect(requiresLoopbackPermission('http://127.0.0.1:8787', 'gtb07.github.io')).toBe(
      true,
    )
    expect(requiresLoopbackPermission('http://localhost:8787', 'gtb07.github.io')).toBe(
      true,
    )
    expect(requiresLoopbackPermission('http://127.0.0.1:8787', '127.0.0.1')).toBe(false)
    expect(requiresLoopbackPermission('http://127.0.0.1:8787', 'localhost')).toBe(false)
    expect(requiresLoopbackPermission('https://api.example.com', 'gtb07.github.io')).toBe(
      false,
    )
    expect(
      requiresLoopbackPermission('http://192.168.1.5:8787', 'gtb07.github.io'),
    ).toBe(false)
    expect(requiresLoopbackPermission('', 'gtb07.github.io')).toBe(false)
  })
})
