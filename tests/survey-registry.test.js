import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {buildTree, hex, rowHash, verifyProof} from '../site/survey-registry.js'

const {rows} = JSON.parse(await readFile(new URL('../site/survey.json', import.meta.url), 'utf8'))

test('registry v1 commits all 300 recorded rows, including skipped rows', async () => {
  const tree = await buildTree(rows)
  assert.equal(hex(tree.root), 'a62aff8951cd947cda6a6d4477098c2ac7fedf83ee71560b34f34394d786aabe')
  const index = rows.findIndex(row => row.skipped)
  assert(index >= 0)
  const row = rows[index]
  assert(await verifyProof({
    mint: row.mint, digest: await rowHash(row), index, proof: tree.proof(index), root: tree.root, count: rows.length,
  }))
})

test('proof binds mint, quote, index, and the duplicated sibling of an odd-width level', async () => {
  const row = rows[2]
  const tree = await buildTree(rows.slice(0, 3))
  const args = {
    mint: row.mint, digest: await rowHash(row), index: 2, proof: tree.proof(2), root: tree.root, count: 3,
  }
  const changed = structuredClone(row)
  changed.quotes[10000].out = '1'
  assert(await verifyProof(args))
  assert(!await verifyProof({...args, mint: rows[0].mint}))
  assert(!await verifyProof({...args, digest: await rowHash(changed)}))
  assert(!await verifyProof({...args, index: 3}))
  assert(!await verifyProof({...args, proof: [tree.proof(0)[0], args.proof[1]]}))
  assert(!await verifyProof({...args, proof: []}))
})
