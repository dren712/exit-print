# Exit Print

Exit Print is for readers who want to know how much a Solana token might actually quote for, not just how big its market cap looks. It compares recorded Jupiter quotes with CoinGecko prices across 300 meme coins. Built for the Long Tail Analytics, Data & Media track. No wallet is required, and no sales were executed.

[Explore the live survey](https://exit-print-long-tail.vercel.app)

**Headline finding (2026-12-12 survey, 300 coins, 281 valid, 19 skipped):**
Among similar-cap Solana meme coins (1%–25% cap gap), the smaller-cap coin got the higher indicative Jupiter quote in **~49%** of decisive pairs at every size (`$100`: 1,271 / 2,615 · `$1k`: 1,760 / 3,579 · `$10k`: 1,993 / 4,076 · `$100k`: 1,963 / 3,988). At `$10k`, the median coin quoted **82.3%** of its CoinGecko mark (`205` of `277` below 90%); at `$100k`, the median was **32.2%**. Market cap is the strongest single CoinGecko predictor of `$10k` quote ratio (Spearman `0.677` vs FDV `0.670`, 24h volume `0.527`, vol/cap `0.308`), yet fails to separate adjacent coins.

## Try it

![Exit Print 300-coin liquidity survey](docs/screenshots/01-survey-desktop.png)

With Node 22.9+ and Python 3 installed, run `npm start` and visit http://localhost:4173. No install, keys or database required.
- **Survey (300 coins, default):** draws random decisive band pairs at the chosen position size (`$100`, `$1,000`, `$10,000`, `$100,000`), shows the haircut strip, Spearman predictor table, log-cap vs `$10k` quote ratio scatter plot, SHA-256 fingerprint, and caveats.
- **First issue (19 tokens):** secondary tab preserving the original 19-token recorded snapshot and sortable token table.

## Reproduce

- `npm test` runs all unit tests, the golden survey test against `site/survey.json`, and refusal tests for corrupted payloads.
- `node scripts/analyze-survey.mjs` recomputes the authoritative survey statistics from `site/survey.json`.
- To collect a **new** 300-coin survey (not an exact replay), set the collector variables from [`.env.example`](.env.example) in a private local `.env` file:
  ```bash
  node --env-file=.env scripts/survey.js
  ```
- `npm run collect` fetches a new 19-token issue (`scripts/collect.js`). Optional collector-only values are documented in `.env.example`. Never serve the repository root or commit `.env`.

For Vercel, import with the Other preset; the static `site/` output requires no project secrets.

## How CoinGecko API is used

[Data by CoinGecko API](https://www.coingecko.com/en/api).
- `scripts/survey.js` queries `/coins/markets?vs_currency=usd&category=solana-meme-coins&order=market_cap_desc&per_page=250&precision=full&page=` for the top 300 Solana meme coins by market cap, and `/coins/list?include_platform=true` to map IDs to Solana mints.
- Coins with marks older than 15 minutes are recorded as skipped (`19` of `300` in the included survey).
- `scripts/collect.js` uses `/coins/list?include_platform=true` and `/coins/markets` for the 19-token issue.

## Solana integration

Finalized `getMultipleAccounts` checks mint initialization and decimals at the recorded slot (`480715094` in `site/survey.json`). For a nominal USD mark `M` and USD price `P`, input is `floor(M × 10^decimals / P)`. Jupiter Swap V2 `/order` quotes exact input against native USDC (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`). No taker, signature or funds required. Missing quotes are `null`, never zero.

### Survey snapshot registry

The Anchor program in `programs/survey-registry` lets a publisher create one immutable snapshot PDA per version. `publish_snapshot` stores the publisher, version, SHA-256 Merkle root, row count, survey start time in Unix seconds, and methodology hash. There is no update or close instruction. Version 1 commits all 300 rows in file order, including skipped rows. Its root is `a62aff8951cd947cda6a6d4477098c2ac7fedf83ee71560b34f34394d786aabe`.

- **On-chain:** Only the snapshot commitment and metadata are stored. `verify_row` checks a positional proof for a row hash against that commitment, requires a mint owned by the SPL Token or Token-2022 program, and emits an event without writing any state.
- **Off-chain:** The survey data and methodology text stay in the app. **Verify this row on Solana** reads the pinned publisher's finalized snapshot account and checks the displayed row's Merkle proof in the browser. No wallet or transaction is needed. A match proves inclusion in the publisher's snapshot, not that CoinGecko or Jupiter independently attested to the numbers or that a trade executed.
- **Public devnet:** Program [`2LvoWTvAHe6ZQTomM7BNkxW7at8Q8vGtZDPGCxEZCCAm`](https://solscan.io/account/2LvoWTvAHe6ZQTomM7BNkxW7at8Q8vGtZDPGCxEZCCAm?cluster=devnet) · [snapshot v1 PDA](https://solscan.io/account/A7SHNrozskncv2nHh4VgQfRKktfRyhTHZzTYE6mQq2f5?cluster=devnet) · [`publish_snapshot` transaction](https://solscan.io/tx/3Pc7f6j98Krz4DWVX67LqCcXfADesfNtMzPXFfd6K1jFJz4JWyy9VfC4TpjysDwvpZCmtACbb1fS8QerqmDYcdce?cluster=devnet) · [`verify_row` transaction (COAL)](https://solscan.io/tx/4J5VKGB8Z6QNoVvm6d6XT8mHqoTWNJxQ3LP3SZLdMHzrTXcjrA6nWfm9T3DZSeteNrX5kcBZvZmfzV1KR7Siwv7L?cluster=devnet). No registry program is deployed to mainnet.

#### Mainnet fork (local validator)

The local fork cloned the real BONK and WIF mint accounts from Solana mainnet. The Anchor integration suite passed all six tests/subtests against the SBPF v3 build, including altered proof, wrong mint, and duplicate version rejection. A separate demo published the snapshot and verified the BONK row against its cloned mint:

| Local transaction | Slot | Signature | Runtime result |
| --- | ---: | --- | --- |
| `PublishSnapshot` | 196 | `4MiJZtgmd4qz9qkMTJFNuj2qbFxTAQmpFQzrwh1mxA7UyDcdHas6AEhQdXj8KMGXZamAXCEdecqxcpTt8byL8tCL` | Program success · 7,539 CU |
| `VerifyRow` (BONK) | 230 | `5QkTGzv4NM4AfZWsnddhCiDKay6BBTtGKR5h6STqdUrYp47svoCajC11SBQj7gQ2niN2i6aBaZZqEV8yxPKr3eH` | Program success · 5,990 CU |

These are local signatures, not Solscan links. To reproduce with Node 22, Solana CLI v4, and `cargo-build-sbf` v4.6.0 on your PATH:

```bash
npm ci --prefix migrations
cargo build-sbf --arch v3 --tools-version v1.56
solana-test-validator --url mainnet-beta --rpc-port 18999 \
  --ledger ./target/registry-fork-ledger \
  --clone DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 \
  --clone EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm \
  --bpf-program 2LvoWTvAHe6ZQTomM7BNkxW7at8Q8vGtZDPGCxEZCCAm target/deploy/survey_registry.so
```

In another terminal:

```bash
ANCHOR_PROVIDER_URL=http://127.0.0.1:18999 node --test tests/survey-registry.integration.js
node migrations/registry.mjs proof  # prints the BONK row hash and Merkle proof as JSON
```

To replay the demo transactions, set `ANCHOR_WALLET` to your own locally funded wallet file and run `node migrations/registry.mjs publish http://127.0.0.1:18999` followed by `node migrations/registry.mjs verify http://127.0.0.1:18999`. Store keypairs outside the repository.

## Limits and interpretation

- **Indicative quotes only, not sales:** Jupiter ExactIn quotes are unexecuted routes; execution slippage, priority fees, and USDC depegs are not modeled.
- **One ~23-minute pass:** Survey marks and quotes were captured sequentially from `2026-12-12 19:01:05 UTC` to `19:23:57 UTC`; marks can drift up to 15 minutes.
- **Overlapping pairs:** Band pairs (`1%–25%` cap gap, `|diff| >= 0.5%` of size) reuse tokens and are not statistically independent.
- **Strict client validation:** The browser validates timestamps, Base58 32-byte mints, unique IDs/mints, quote bounds, and minimum pair counts before rendering; corrupted payloads show a refusal with no numbers.

## Architecture, data validation and recovery

`CoinGecko marks + finalized RPC mints → offline collector → Jupiter quotes → validated atomic issue → read-only browser → local choices / URL`

Only the collector writes. The browser validates timestamps, quote bounds, mint encodings, minimum row and quote counts, and at least five decisive band pairs at $100,000. Unavailable quotes are omitted from pairs. The evidence area shows a SHA-256 fingerprint of the fetched issue bytes. On timeout or invalid data the browser offers retry, not invented results. To roll back, restore the previous complete static folder. A new issue invalidates old challenge links unless the host retains the previous path.

## December 12 pitch

The stills, continuous synthesized English narration, approximate soft captions and export are in `assets/`. They describe **only** the included snapshot. To reproduce the export run `python3 scripts/pitch.py` with FFmpeg installed. To recapture stills with the app running, install optional `playwright-core@1.57.0` outside the product, copy `scripts/capture.mjs` alongside that installation, and run it from the project root with `CDP` pointing to your local Chrome debugging endpoint. The original images use system Georgia/Arial and monospace fallbacks, no redistributed fonts.

To regenerate the narration instead of reusing the WAV, move it aside and provide Piper 1.3 and `MODEL` pointing to [en_US-lessac-medium with its JSON](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium). Review the [voice model card and dataset license](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD) before publishing, or record your own voice. No third-party voice model is bundled.
