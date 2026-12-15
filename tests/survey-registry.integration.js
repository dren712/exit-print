import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BONK, WIF, Keypair, PublicKey, SystemProgram, connect, program, publishInstruction,
  registryFixture, send, snapshotAddress, verifyInstruction,
} from '../migrations/registry.mjs'
import {
  PUBLISHER, SNAPSHOT_ADDRESS, VERSION, decodeSnapshot, verifySurveyRow,
} from '../site/survey-registry.js'

test('Anchor registry publishes and verifies a survey row on a validator with mainnet mint clones', async t => {
  const rpc = process.env.ANCHOR_PROVIDER_URL || 'http://127.0.0.1:18999'
  const connection = connect(rpc)
  const payer = Keypair.generate()
  const fixture = await registryFixture()
  const [address, bump] = snapshotAddress(payer.publicKey)
  const [pinned] = snapshotAddress(new PublicKey(PUBLISHER))
  assert.equal(String(pinned), SNAPSHOT_ADDRESS)
  const [bonk, wif, deployment, latest] = await Promise.all([
    connection.getAccountInfo(fixture.mint),
    connection.getAccountInfo(new PublicKey(WIF)),
    connection.getAccountInfo(program),
    connection.getLatestBlockhash(),
  ])
  assert(deployment?.executable, 'Deploy the registry to the local validator before running tests')
  for (const mint of [bonk, wif]) {
    assert.equal(mint?.owner.toBase58(), 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
    assert.equal(mint.data.length, 82)
  }
  const airdrop = await connection.requestAirdrop(payer.publicKey, 1_000_000_000)
  assert.equal((await connection.confirmTransaction({...latest, signature: airdrop}, 'confirmed')).value.err, null)

  const publish = publishInstruction(payer.publicKey, fixture)
  const reject = (ix, pattern) => assert.rejects(send(connection, payer, ix), err => {
    const message = [err.message, ...(err.logs || [])].join('\n')
    assert.match(message, pattern)
    return true
  })
  await t.test('zero and oversized row counts roll back PDA initialization', async () => {
    for (const count of [0, 65537]) {
      await reject(publishInstruction(payer.publicKey, {...fixture, count}), /InvalidRowCount/)
      assert.equal(await connection.getAccountInfo(address), null)
    }
  })

  await t.test('publishes one immutable PDA for publisher and version', async () => {
    const signature = await send(connection, payer, publish, 'finalized')
    const stored = await connection.getAccountInfo(address, 'finalized')
    const snapshot = await decodeSnapshot({
      ...stored, owner: String(stored.owner), data: [stored.data.toString('base64'), 'base64'],
    })
    assert.deepEqual(snapshot, {
      publisher: payer.publicKey.toBytes(), bump, version: VERSION, root: fixture.root,
      count: fixture.count, methodology: fixture.methodology, timestamp: BigInt(fixture.timestamp),
    })
    await reject(publish, /already in use|custom program error: 0x0/)
    t.diagnostic('publish_snapshot: ' + signature)
  })

  await t.test('verifies BONK against its real cloned SPL mint and the committed root', async () => {
    const signature = await send(connection, payer, verifyInstruction(address, fixture))
    const tx = await connection.getTransaction(signature, {commitment: 'confirmed'})
    assert.equal(tx?.meta?.err, null)
    assert(tx.meta.logMessages.some(line => line.startsWith('Program data: ')))
    t.diagnostic('verify_row: ' + signature)
  })

  await t.test('rejects wrong mint, row hash, index, depth, and non-mint accounts', async () => {
    for (const [changes, expected] of [
      [{mint: new PublicKey(WIF)}, /InvalidProof/],
      [{digest: new Uint8Array(32)}, /InvalidProof/],
      [{index: fixture.count}, /InvalidIndex/],
      [{proof: fixture.proof.slice(1)}, /InvalidProof/],
      [{mint: SystemProgram.programId}, /AccountOwnedByWrongProgram/],
    ]) await reject(verifyInstruction(address, {...fixture, ...changes}), expected)
  })

  await t.test('browser checks the exact row against the finalized on-chain account without a signer', async () => {
    const config = {rpc, address: String(address), publisher: String(payer.publicKey)}
    assert.equal(await verifySurveyRow(fixture.survey, BONK, config), true)
    const tampered = structuredClone(fixture.survey)
    tampered.rows[fixture.index].quotes[10000].out = '1'
    assert.equal(await verifySurveyRow(tampered, BONK, config), false)
    await assert.rejects(verifySurveyRow(fixture.survey, BONK, {...config, address: SystemProgram.programId.toBase58()}),
      /not owned by the registry/)
  })
})
