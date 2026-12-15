import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {
  Connection, Keypair, PublicKey, SystemProgram, Transaction,
  TransactionInstruction, sendAndConfirmTransaction,
} from '@solana/web3.js'
import {validateSurvey} from '../site/model.js'
import {
  PROGRAM_ID, PUBLISHER, VERSION, buildTree, hex, methodologyHash, rowHash, snapshotTime,
} from '../site/survey-registry.js'

export const program = new PublicKey(PROGRAM_ID)
export {Keypair, PublicKey, SystemProgram}
export const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
export const WIF = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'
const devnet = 'https://api.devnet.solana.com'
const defaultWallet = homedir() + '/.private/exit-print-deployer-keypair.json'

const sighash = name => createHash('sha256').update('global:' + name).digest().subarray(0, 8)
function u32(value) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32LE(value)
  return bytes
}

export async function registryFixture(mint = BONK) {
  const survey = validateSurvey(JSON.parse(await readFile(new URL('../site/survey.json', import.meta.url), 'utf8')))
  const tree = await buildTree(survey.rows)
  const index = survey.rows.findIndex(row => row.mint === mint)
  if (index < 0) throw Error('Mint not in survey')
  return {
    survey, root: tree.root, count: survey.rows.length,
    timestamp: snapshotTime(survey), methodology: await methodologyHash(),
    mint: new PublicKey(mint), index, digest: await rowHash(survey.rows[index]), proof: tree.proof(index),
  }
}

export function snapshotAddress(publisher, version = VERSION) {
  return PublicKey.findProgramAddressSync([Buffer.from('snapshot'), publisher.toBuffer(), u32(version)], program)
}

export function publishInstruction(publisher, fixture, version = VERSION) {
  const timestamp = Buffer.alloc(8)
  timestamp.writeBigInt64LE(BigInt(fixture.timestamp))
  return new TransactionInstruction({
    programId: program,
    keys: [
      {pubkey: publisher, isSigner: true, isWritable: true},
      {pubkey: snapshotAddress(publisher, version)[0], isSigner: false, isWritable: true},
      {pubkey: SystemProgram.programId, isSigner: false, isWritable: false},
    ],
    data: Buffer.concat([sighash('publish_snapshot'), u32(version), fixture.root, u32(fixture.count), timestamp, fixture.methodology]),
  })
}

export function verifyInstruction(address, {mint, index, digest, proof}) {
  return new TransactionInstruction({
    programId: program,
    keys: [
      {pubkey: address, isSigner: false, isWritable: false},
      {pubkey: mint, isSigner: false, isWritable: false},
    ],
    data: Buffer.concat([sighash('verify_row'), u32(index), digest, u32(proof.length), ...proof]),
  })
}

export function connect(rpc, {allowDevnet = false} = {}) {
  const url = new URL(rpc)
  if (!(allowDevnet && url.href === devnet + '/') &&
      (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname))) {
    throw Error('Registry tooling only sends transactions to loopback or the official devnet endpoint')
  }
  return new Connection(url.href, 'confirmed')
}

export const send = (connection, payer, instruction, commitment = 'confirmed') =>
  sendAndConfirmTransaction(connection, new Transaction().add(instruction), [payer], {
    commitment, preflightCommitment: 'confirmed',
  })

async function main() {
  const [command, rpc, coin] = process.argv.slice(2)
  if (!['proof', 'publish', 'verify'].includes(command)) throw Error('Use proof [mint], publish <rpc>, or verify <rpc> [mint]')
  const fixture = await registryFixture((command === 'proof' ? rpc : coin) || BONK)
  if (command === 'proof') {
    console.log(JSON.stringify({
      root: hex(fixture.root), rowCount: fixture.count, snapshotTimestamp: fixture.timestamp,
      methodologyHash: hex(fixture.methodology), mint: String(fixture.mint),
      index: fixture.index, rowHash: hex(fixture.digest), proof: fixture.proof.map(hex),
    }))
    return
  }
  const connection = connect(rpc, {allowDevnet: true})
  const wallet = process.env.ANCHOR_WALLET || defaultWallet
  const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(wallet, 'utf8'))))
  if (new URL(rpc).href === devnet + '/' && String(payer.publicKey) !== PUBLISHER) {
    throw Error('Use the pinned publisher to run the devnet demo')
  }
  const [address] = snapshotAddress(payer.publicKey)
  const instruction = command === 'publish'
    ? publishInstruction(payer.publicKey, fixture)
    : verifyInstruction(address, fixture)
  const signature = await send(connection, payer, instruction, 'finalized')
  const tx = await connection.getTransaction(signature, {commitment: 'finalized'})
  console.log(JSON.stringify({
    instruction: command, snapshot: String(address), signature, slot: tx?.slot,
    logs: tx?.meta?.logMessages,
  }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
