# gitar

Listen to the band, find the chords, join in.

**Try it: https://thomasbrueggemann.github.io/gitar/**

gitar is a jam companion for guitarists. It runs in the browser, on a phone or a laptop.

- **Listen** uses the microphone to follow a band live. It shows the current chord, the key, the repeating loop and what probably comes next. It can also analyse a recording.
- **Jam finder** starts from a key and a feel, offers ready-made progressions, and suggests where to go from any chord and why.
- **Stage** shows the current and next chord big enough to read across a rehearsal room.
- **Learn** has a fretboard explorer, a note-finding drill and chord-tone practice.

## Privacy

Audio is analysed on your device and never uploaded. There is no backend and no tracking.

## How well does it hear?

On synthetic test audio (distorted guitar, bass, loud drums, clipping) it names 95 to 99% of chords correctly. That is much easier than a real room. On real rehearsal recordings it finds the loop in clear songs and struggles with dense jams, and its accuracy there has not been measured yet. Chords appear about 0.6 seconds after the band changes.

For the best results, keep the phone away from the guitar amp, lower the sensitivity if the level meter warns you, and lock the key once you know it.

## Run it locally

Needs Node.js 24.

```bash
npm ci
npm run dev
```

To use the microphone on a phone, which needs HTTPS, run `npm run dev:phone` and open the network address it prints. Your phone will warn about the self-signed certificate.

```bash
npm test
npm run build
```

## How the listening works

1. Drums are filtered out by keeping only the parts of the sound that hold steady.
2. What's left is measured as the strength of each of the 12 notes, with the bass read separately.
3. Each moment is compared with chord shapes, and a change only counts once enough evidence has built up.
4. Over a longer window, the app estimates the key and looks for the repeating loop.

The code is in [`src/audio`](src/audio), and the music theory is in [`src/lib/harmony.ts`](src/lib/harmony.ts).

## Security

See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
