import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/share.js'

async function request(query) {
  const response = {writeHead(status, headers) { Object.assign(this, {status, headers}); return this },
    end(body) { this.body = body }}
  await handler({url:'/api/share?' + query}, response)
  return response
}

test('coin share previews show the recorded quote and link to its evidence', async () => {
  const page = await request('coin=popcat')
  assert.equal(page.status, 200)
  assert.match(page.body, /og:title" content="\$10k of POPCAT quoted 99% of its mark"/)
  assert.match(page.body, /Not an executed sale/)
  assert.match(page.body, /href="\/\?coin=popcat"/)
  const image = await request('coin=popcat&image=1')
  assert.equal(image.headers['content-type'], 'image/png')
  assert.deepEqual([image.body.readUInt32BE(16), image.body.readUInt32BE(20)], [1200, 630])
  assert.equal((await request('coin=unknown')).status, 404)
})
