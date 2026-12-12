# Exit Print

A five-round Solana blind comparison of indicative quotes and a reproducible data story. Built in December 2026 for Long Tail, Analytics, Data & Media. No wallet, recommendations, modelled depth or executed trades.

![Challenge](assets/challenge.png)

## Try it

With Node 22.9+ and Python 3 installed, run `npm start` and visit http://localhost:4173. No install, keys or database required. Guess which token Jupiter quotes more USDC for. Inspect Evidence for the four-size comparison. Copy challenge links share the question, not the result. Scroll for every comparable pair's aggregate and open a token for the source inputs. Publish `site/` on a static host. Use immutable paths per issue if archiving; a shared link on a mutable deployment opens the latest issue.

## Reproduce

`npm test` verifies math, URL construction, pair eligibility and issue consistency. `npm run collect` fetches a **new** snapshot, not an exact replay. Optional collector-only values are documented in `.env.example`. Leave them blank for public endpoints. Never serve the repository root. Allow several minutes for sequential requests. The last published issue survives failed collection. Run the tests before publishing.

## CoinGecko API

[Data by CoinGecko API](https://www.coingecko.com/en/api). `/coins/list?include_platform=true` identifies the Solana mint for each manually selected coin. `/coins/markets` supplies full precision USD marks, cap and source times. Missing or stale marks stop the run. The published JSON includes the request path and captured inputs. This is a small convenience sample, not a representative index.

## Solana

Finalized `getMultipleAccounts` checks mint initialization and decimals. For a nominal USD mark M and USD price P, input is `floor(M × 10^decimals / P)`. Jupiter Swap V2 `/order` quotes exact input against native USDC. No taker, signature or funds required. Raw amounts, venue labels and retrieval times are retained. Divide output by 1,000,000. Missing quotes are unavailable, never zero.

![Quote comparison](assets/ladder.png)

## Interpretation

For every pair whose caps differ by at least 1%, the band also requires `larger cap / smaller cap ≤ 1.25`. A pair is decisive only when its absolute quote difference is at least 0.5% of position size. Only decisive band pairs appear in the quiz; its headline also reports the decisive count across all 19 tokens without the 25% upper band. Questions select the five widest decisive gaps per size. The 19 tokens are a hand-picked convenience sample of well-known memes, not a long-tail sample, and the issue is one ~95-second snapshot. Pairs share tokens. Sequential quotes, mark age, spread, fees and USDC parity assumptions mean the difference isn't pure slippage. Quotes are indicative, no transaction is executed, and there is no inference about future returns.

![Evidence](assets/evidence.png)

## Ownership and recovery

`CoinGecko marks + finalized RPC mints → offline collector → Jupiter quotes → validated atomic issue → read-only browser → local choices / URL`

Only the collector writes. The browser validates timestamps, quote bounds, mint encodings, minimum row and quote counts, and at least five decisive band pairs at $100,000. Unavailable quotes are omitted from pairs. The evidence area shows a SHA-256 fingerprint of the fetched issue bytes. On timeout or invalid data the browser offers retry, not invented results. To roll back, restore the previous complete static folder. A new issue invalidates old challenge links unless the host retains the previous path.

## December 12 pitch

The stills, continuous synthesized English narration, approximate soft captions and export are in `assets/`. They describe **only** the included snapshot. To reproduce the export run `python3 scripts/pitch.py` with FFmpeg installed. To recapture stills with the app running, install optional `playwright-core@1.57.0` outside the product, copy `scripts/capture.mjs` alongside that installation, and run it from the project root with `CDP` pointing to your local Chrome debugging endpoint. The original images use system Georgia/Arial and monospace fallbacks, no redistributed fonts.

To regenerate the narration instead of reusing the WAV, move it aside and provide Piper 1.3 and `MODEL` pointing to [en_US-lessac-medium with its JSON](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium). Review the [voice model card and dataset license](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD) before publishing, or record your own voice. No third-party voice model is bundled.
