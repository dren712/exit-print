# Exit Print

A 300-coin Solana meme liquidity survey and interactive blind comparison of indicative Jupiter USDC quotes vs CoinGecko marks. Built in December 2026 for Long Tail, Analytics, Data & Media. No wallet, recommendations, modelled depth or executed trades.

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
- To collect a **new** 300-coin survey (not an exact replay):
  ```bash
  COINGECKO_API_KEY=... SOLANA_RPC_URL=... node scripts/survey.js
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

## Limits & Interpretation

- **Indicative quotes only, not sales:** Jupiter ExactIn quotes are unexecuted routes; execution slippage, priority fees, and USDC depegs are not modeled.
- **One ~23-minute pass:** Survey marks and quotes were captured sequentially from `2026-12-12 19:01:05 UTC` to `19:23:57 UTC`; marks can drift up to 15 minutes.
- **Overlapping pairs:** Band pairs (`1%–25%` cap gap, `|diff| >= 0.5%` of size) reuse tokens and are not statistically independent.
- **Strict client validation:** The browser validates timestamps, Base58 32-byte mints, unique IDs/mints, quote bounds, and minimum pair counts before rendering; corrupted payloads show a refusal with no numbers.

## Ownership and recovery

`CoinGecko marks + finalized RPC mints → offline collector → Jupiter quotes → validated atomic issue → read-only browser → local choices / URL`

Only the collector writes. The browser validates timestamps, quote bounds, mint encodings, minimum row and quote counts, and at least five decisive band pairs at $100,000. Unavailable quotes are omitted from pairs. The evidence area shows a SHA-256 fingerprint of the fetched issue bytes. On timeout or invalid data the browser offers retry, not invented results. To roll back, restore the previous complete static folder. A new issue invalidates old challenge links unless the host retains the previous path.

## December 12 pitch

The stills, continuous synthesized English narration, approximate soft captions and export are in `assets/`. They describe **only** the included snapshot. To reproduce the export run `python3 scripts/pitch.py` with FFmpeg installed. To recapture stills with the app running, install optional `playwright-core@1.57.0` outside the product, copy `scripts/capture.mjs` alongside that installation, and run it from the project root with `CDP` pointing to your local Chrome debugging endpoint. The original images use system Georgia/Arial and monospace fallbacks, no redistributed fonts.

To regenerate the narration instead of reusing the WAV, move it aside and provide Piper 1.3 and `MODEL` pointing to [en_US-lessac-medium with its JSON](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium). Review the [voice model card and dataset license](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD) before publishing, or record your own voice. No third-party voice model is bundled.
