# Contributing

Thank you for helping. Three kinds of help are especially welcome.

## Report how the card works with your network

Open a **Compatibility report** issue (Issues → New issue). See [COMPATIBILITY.md](COMPATIBILITY.md) for what to include.

## Add or improve a language

The card speaks English, Czech, Dutch, French, German, Greek, Italian, Polish, Portuguese, Spanish and Swedish. Each language is one file in
`src/translations/`. To correct a text, change it there and open a pull request. If you would rather not, open an issue with the text
you see and what it should say.

1. Copy `src/translations/en.json` to `src/translations/<code>.json`, where `<code>` is the two-letter code Home Assistant uses.
2. Translate the values, not the keys. Keep every `{placeholder}` exactly as it is.
   Technical words stay in English: uplink, hop, router, mesh, parent, coordinator, controller, border router, LQI, RSSI, ping.
   If your language counts 2 to 4 differently from 5 and more, as Polish and Czech do, add a `<key>_few` text after each `<key>_one`.
3. In `src/localize.ts`, add the code and the language's own name to `LANGUAGES`.
4. Run `npm run build`: it writes `dist/mesh-network-card-<code>.json`, which is committed too.
5. Run `npm test`. A test checks that every key is there and that the placeholders match English.

## Code

```bash
npm ci
npm run build      # dist/mesh-network-card.js (committed: CI checks it matches the source)
npm test           # unit tests (Vitest) and browser tests (Playwright, against a mock Home Assistant in test/harness.html)
```

Pull requests run the same checks. Please add a test for a fix or a new feature.

### Fixtures from your own network

Real captures name your rooms and devices and carry your network addresses, so they never go into the repository. To add one:

1. Capture `zha/devices`, the Matter config entry diagnostics, the Matter devices from the device registry and your floors and
   areas into a folder outside the repository (or `fixtures-raw/`, which git ignores).
2. Run `npm run fixtures -- <that-folder> --br-ext <border router extended address> --name house-b`.
3. The script keeps only the fields the card reads, replaces names, rooms, addresses and ids with stable fakes, and refuses to write
   if any real value is left. Read the output before you commit it.
