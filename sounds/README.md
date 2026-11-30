# Sounds

Human-made sounds and music that replace BrushBar's synthesized effects, one folder per theme:

```
sounds/
  classic/
    tick.wav      count-in and button tick, very short
    quarter.wav   a new quarter of the mouth, under a second
    finish.wav    the end of a session, a short jingle (about 1.5 s)
    fairy.wav     a tooth was marked lost, sparkly (about 1 s)
```

Export from your DAW as WAV, 44.1 kHz, PCM 16 or 24-bit or 32-bit float, mono or stereo. Then run `npm run sfx`:
each WAV found replaces the synthesized sound of the same name, the others stay synthesized. Every sound gets the
same finishing (a 250 Hz high-pass for the bar's small speaker, short fades, loudness normalization) and lands in
`src/sounds/<theme>-<name>.snd`. Commit both the WAV and the `.snd`: the catalog builds the app without running
project scripts.

Keep sounds short and bright: the speaker has no bass, and long sounds hold up the next one.
