export const PROGRAM_ID = '2LvoWTvAHe6ZQTomM7BNkxW7at8Q8vGtZDPGCxEZCCAm'
export const PUBLISHER = '52ytEHTiQ1MUi1EaQa3XjJkWowsW9wiUqjKgJ9J7JhH7'
export const VERSION = 1
export const SNAPSHOT_ADDRESS = 'A7SHNrozskncv2nHh4VgQfRKktfRyhTHZzTYE6mQq2f5'
const devnet = 'https://api.devnet.solana.com'
const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const sizes = [100, 1000, 10000, 100000]
const encoder = new TextEncoder()
const methodology = `Exit Print survey registry v1
Top 300 Solana meme coins by CoinGecko USD market cap, in survey file order, including skipped rows.
Skip CoinGecko marks older than 15 minutes. Jupiter Swap V2 ExactIn quotes in USDC, no taker.
USD sizes: 100, 1000, 10000, 100000. Input is floor(USD size * 10^decimals / mark price).
Missing quotes are null, never zero. Quotes are indicative, not executed trades.
Row hash: SHA-256 of UTF-8 JSON tuple (id, ticker, mint, skipped, decimals, price, cap, fdv, volume, asOf, quotes).
Quotes are (amount, out, at, why) tuples in size order, or null. Missing tuple fields are null.
Leaf: SHA-256(0x00 || mint bytes || row hash); branch: SHA-256(0x01 || left || right). Duplicate unpaired rightmost node.
`

export const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])

function publicKey(value) {
  if (typeof value !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{1,44}$/.test(value)) throw Error('Invalid public key')
  let number = 0n
  for (const char of value) number = number * 58n + BigInt(alphabet.indexOf(char))
  const bytes = []
  while (number) {
    bytes.unshift(Number(number & 255n))
    number >>= 8n
  }
  const zeros = value.match(/^1*/)[0].length
  if (zeros + bytes.length !== 32) throw Error('Invalid public key length')
  return Uint8Array.from([...Array(zeros).fill(0), ...bytes])
}

async function sha(...parts) {
  const data = new Uint8Array(parts.reduce((n, part) => n + part.length, 0))
  let offset = 0
  for (const part of parts) {
    data.set(part, offset)
    offset += part.length
  }
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data))
}

export function rowHash(row) {
  const quotes = sizes.map(size => {
    const q = row.quotes[size]
    return q ? [q.amount, q.out, q.at, q.why] : null
  })
  const {id, ticker, mint, skipped, decimals, price, cap, fdv, volume, asOf} = row
  return sha(encoder.encode(JSON.stringify([id, ticker, mint, skipped, decimals, price, cap, fdv, volume, asOf, quotes])))
}

export const snapshotTime = survey => Math.floor(Date.parse(survey.started) / 1000)
export const methodologyHash = () => sha(encoder.encode(methodology))
const leaf = (mint, digest) => sha(Uint8Array.of(0), publicKey(mint), digest)
const branch = (left, right) => sha(Uint8Array.of(1), left, right)

export async function buildTree(rows) {
  if (!rows.length || rows.length > 65536) throw Error('Invalid row count')
  const levels = [await Promise.all(rows.map(async r => leaf(r.mint, await rowHash(r))))]
  while (levels.at(-1).length > 1) {
    const nodes = levels.at(-1)
    const parents = []
    for (let i = 0; i < nodes.length; i += 2) parents.push(branch(nodes[i], nodes[i + 1] ?? nodes[i]))
    levels.push(await Promise.all(parents))
  }
  return {
    root: levels.at(-1)[0],
    proof(index) {
      if (!Number.isInteger(index) || index < 0 || index >= rows.length) throw Error('Invalid row index')
      return levels.slice(0, -1).map(nodes => {
        const sibling = nodes[index ^ 1] ?? nodes[index]
        index = Math.floor(index / 2)
        return sibling
      })
    },
  }
}

export async function verifyProof({mint, digest, index, proof, root, count}) {
  if (!Number.isInteger(count) || count < 1 || count > 65536 ||
      !Number.isInteger(index) || index < 0 || index >= count ||
      proof.length !== Math.ceil(Math.log2(count))) return false
  let node = await leaf(mint, digest)
  for (const sibling of proof) {
    if ((index ^ 1) >= count && !equal(node, sibling)) return false
    node = index % 2 ? await branch(sibling, node) : await branch(node, sibling)
    index = Math.floor(index / 2)
    count = Math.ceil(count / 2)
  }
  return equal(node, root)
}

export async function decodeSnapshot(account) {
  if (!account || account.executable || account.owner !== PROGRAM_ID || account.data?.[1] !== 'base64') {
    throw Error('Snapshot account is missing or not owned by the registry')
  }
  const bytes = Uint8Array.from(atob(account.data[0]), c => c.charCodeAt(0))
  const discriminator = (await sha(encoder.encode('account:Snapshot'))).subarray(0, 8)
  if (bytes.length !== 121 || !equal(bytes.subarray(0, 8), discriminator)) throw Error('Invalid snapshot account')
  const view = new DataView(bytes.buffer)
  return {
    publisher: bytes.subarray(8, 40),
    version: view.getUint32(40, true),
    root: bytes.subarray(44, 76),
    count: view.getUint32(76, true),
    timestamp: view.getBigInt64(80, true),
    methodology: bytes.subarray(88, 120),
    bump: bytes[120],
  }
}

export async function verifySurveyRow(survey, mint, {
  address = SNAPSHOT_ADDRESS, publisher = PUBLISHER, rpc = devnet,
} = {}) {
  const index = survey.rows.findIndex(row => row.mint === mint)
  if (index < 0) throw Error('Coin is not in this survey')
  const response = await fetch(rpc, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'getAccountInfo',
      params: [address, {encoding: 'base64', commitment: 'finalized'}],
    }),
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw Error('Solana RPC unavailable')
  const {result, error} = await response.json()
  if (error) throw Error('Solana RPC could not read the snapshot')
  const snapshot = await decodeSnapshot(result?.value)
  if (!equal(snapshot.publisher, publicKey(publisher)) || snapshot.version !== VERSION ||
      snapshot.count !== survey.rows.length || snapshot.timestamp !== BigInt(snapshotTime(survey)) ||
      !equal(snapshot.methodology, await methodologyHash())) return false
  const tree = await buildTree(survey.rows)
  return verifyProof({
    mint, digest: await rowHash(survey.rows[index]), index, proof: tree.proof(index),
    root: snapshot.root, count: snapshot.count,
  })
}
