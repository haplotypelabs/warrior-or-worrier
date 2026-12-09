# Warrior or Worrier?

A one-page demo of the [Haplotype Wallet](https://www.haplotype.ai/) `connect.js` button.
It reads your COMT rs4680 genotype, the "warrior or worrier" SNP, and explains what that
model says and what it does not. You can also type any other rsID to see your raw call.

Live page: https://haplotypelabs.github.io/warrior-or-worrier/

For education and wellness only. Not medical advice.

## How it works

The page is static: `index.html`, `styles.css` and `app.js`, served by GitHub Pages. It has
no backend and stores nothing.

1. `app.js` loads the Wallet script and calls `HaplotypeConnect.button(...)` with
   `require: "uploaded"`.
2. The button opens a Wallet window. A new visitor signs up, approves the page and drops in
   a 23andMe or AncestryDNA file. A returning visitor with a file just signs in.
3. The page gets a short-lived token, kept in memory, and calls
   `wallet.getSnps([rsid], {wait: true})`. A fresh upload answers within about a minute.

The settings (client ID, script URL) sit in one block at the top of `app.js`. The page uses
the production Wallet. Add `?env=stage` to use the stage Wallet instead.

To add the button to your own page, see the developer docs:
https://www.haplotype.ai/developers/connect-js/

## Run locally

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000/. Real sign-in only works on the registered origin,
`https://haplotypelabs.github.io/warrior-or-worrier/`: the Wallet sends the visitor back to
that address only.

To see every state without the Wallet, add a mock flag. It uses fake data and a stand-in
button, and shows a "Mock mode" label:

| URL | State |
| --- | --- |
| `?mock=new` | new user: Wallet window, file received, pending, then AG |
| `?mock=ready` | returning user, GG |
| `?mock=worrier` | returning user, AA |
| `?mock=pending` | a long pending wait |
| `?mock=notfound` | the rsID is not on the chip |
| `?mock=unavailable&reason=not_snp_array` | no raw calls; also `uploaded_before_raw_calls`, `processing_failed`, `not_loaded` |
| `?mock=waitlisted` | the account awaits approval |
| `?mock=cancelled` | the Wallet window was closed |
| `?mock=blocked` | the browser blocked the window |
| `?mock=error` | sign-in failed |
| `?mock=expired` | the token expired |

## License

MIT
