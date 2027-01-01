/*
 * SPDX-License-Identifier: MIT
 * Copyright (c) 2027 Mac Browser Workers contributors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

const ports = [47283, 47284]
const waitMs = 600_000

/** @param {number} port */
function claim(port) {
  const server = createServer(socket => socket.destroy())
  /** @type {Promise<import('node:net').Server | null>} */
  const result = new Promise((resolve, reject) => {
    server.once('error', error => {
      if ('code' in error && error.code === 'EADDRINUSE') resolve(null)
      else reject(error)
    })
    server.listen({ host: '127.0.0.1', port, exclusive: true }, () => {
      server.unref()
      resolve(server)
    })
  })
  return result
}

/** @param {number} workers */
export async function reserveBrowserWorkers(workers, limit = 2) {
  if (process.platform !== 'darwin' || process.env.GITHUB_ACTIONS === 'true') return () => {}
  if (process.env.MAC_BROWSER_WORKER_WRAPPED === '1') throw new Error('Remove the outer mac-browser-run wrapper for an integrated test.')
  if (![1, 2].includes(limit) || !Number.isInteger(workers) || workers < 1 || workers > limit) {
    throw new Error(`Invalid local Mac worker count. Use --workers=1 or up to ${limit} workers.`)
  }

  /** @type {import('node:net').Server[]} */
  const held = []
  const release = () => {
    for (const server of held.splice(0)) server.close()
  }
  const deadline = performance.now() + waitMs
  const controller = new AbortController()
  const cancel = () => controller.abort()
  process.once('SIGINT', cancel)
  try {
    while (performance.now() < deadline) {
      for (const port of ports) {
        const server = await claim(port)
        if (server) held.push(server)
        controller.signal.throwIfAborted()
        if (held.length === workers) return release
        if (!server && workers === 2) break
      }
      release()
      await delay(200 + Math.random() * 200, undefined, { signal: controller.signal })
    }
    throw new Error('Timed out waiting for local Mac browser workers. Check other runs and loopback ports ' + ports.join(', '))
  } catch (error) {
    release()
    throw error
  } finally {
    process.off('SIGINT', cancel)
  }
}

/** @param {import('@playwright/test').FullConfig} config */
export default async function globalSetup(config) {
  return reserveBrowserWorkers(config.workers, config.metadata?.macBrowserWorkers ?? 2)
}
