# EQ world model: how the app works today, and what to build

2026-12-25. Claims marked [checked] were re-opened at the source in this session. Others come from a research pass and are leads.

## How it works now

1. Windows reports artist and title. No account needed.
2. The app fetches word tags: Last.fm, plus artist genres from Spotify's API.
3. Those words are matched against six hand-written lists: warm, bright, muddy, presence, airy, punchy.
4. Each list has one average EQ curve. The curves are mixed by match count, then limited so nothing clips.

It never listens to the audio. "Semantic Embedding" in the file name is not accurate: it is word matching.

Two weaknesses:

- The six curves come from 150 made-up rows (27+34+37+11+17+24). The real SAFE data is in `C:/Research/SonicEQ/data/raw/`.
- Last.fm now answers "Pro Required" for this key [checked, error 33]. Tags have been empty, so Spotify genres are the only input left. The client swallows that error silently.

## What earlier results rule out

From `C:/Research/SonicEQ/results/stats`: the source audio explained about 5% of the variance in people's "warm" EQ curves and none for "bright" (R2 +0.051 and -0.061). A flat curve beat the small embedding network on 70% of head-to-head unseen words.

So do not train "audio in, human EQ out". People disagree too much for there to be one answer. Pick a target that has a true answer instead.

## The idea: EQ as an action in a world model

A JEPA learns by predicting the representation of something it cannot see. Give it an action and it becomes a world model: state plus action gives next state.

- State: a few seconds of music.
- Action: an EQ curve.
- Next state: the same music after that EQ.

    z_before = encoder(audio)
    z_after  = encoder(EQ(audio, curve))
    train: predictor(z_before, curve) should equal z_after

Training data is unlimited and self-labelled: any song, any random EQ. Once trained, choosing an EQ is a search: which curve moves this song's point closest to the target point? The target can be a style, a word, or songs you gave a thumbs up.

Closest prior work:

- **Music-JEPA** (arXiv 2607.22000) uses this framing for piano, with the piano roll as the action [checked].
- **Automatic Audio Equalization with Semantic Embeddings** (arXiv 2607.23846) puts a small trained head on frozen CLAP to undo unknown EQ. Its listening tests came out close to an oracle [checked].
- I found no EQ-as-action JEPA. That is an absence from one search pass, not proof of novelty.

### Why not use a big pretrained model as is

- A 16 kHz model cannot represent anything above 8 kHz, which is where "airy" lives. WavJEPA, OMAR-RQ and Stem-JEPA are 16 kHz; MERT and MuQ are 24 kHz.
- CLAP-type models encode EQ changes less consistently than reverb (arXiv 2510.14249) [checked].

So: train a small encoder at 44.1 or 48 kHz on log-frequency spectrograms, and keep a pretrained model for what it is good at, which is naming the style. PupuM2D (MIT) is the first one to try there; its sample rate still needs checking.

## Categories that adapt to the audio

    correction = typical spectrum for this style - this song's measured spectrum

A dull techno track gets more top end than a bright one, though both are techno. Smooth it, cap it at about 4 dB, and add the listener's own offset learned from thumbs up and down.

This needs no neural network. It is the baseline the JEPA has to beat.

## Build order, with stop rules

| Step | Build | Stop or change course if |
|---|---|---|
| 1 | Style-target baseline above, on live audio | Blind A/B cannot tell it from flat |
| 2 | Apply a random EQ to held-out songs; recover it with (a) the baseline, (b) a small head on frozen features | (b) does not beat (a) |
| 3 | EQ-JEPA, about 5-20M parameters, on the same test | It does not beat (a) and (b) on recovering the EQ |
| 4 | Search for a curve by style, word or liked songs | Results sound no better than step 1, blind and loudness-matched |

Rules that decide whether the result means anything:

- Split by artist, not by clip.
- Match loudness in every listening test. Louder usually wins otherwise.
- Watch for representation collapse. LeJEPA's regulariser is one remedy, but its code is non-commercial.
- Live capture may already contain the app's own EQ. Measure that first, or the system will chase itself.

## Tags without Spotify

No official, free, live index of everything on Spotify turned up. The closest open equivalent is a local index built from public dumps, which is also the fastest option: a lookup on disk with no network call.

| Source | Gives | Terms |
|---|---|---|
| Discogs monthly dump | Genres and fine styles per album. Masters 609 MB, all releases 10.6 GB | CC0 [checked] |
| MusicBrainz canonical | Artist + title to ID, about 2 GB, twice a month | CC0 |
| MusicBrainz tags | Community genres and tags | Non-commercial share-alike |
| AcousticBrainz | Mood, danceability, timbre for 7.56M recordings; frozen 2022 | CC0 [checked] |
| ListenBrainz lookup | Name to ID plus tags, online | Free token; 1 call per second |

Avoid: Last.fm (paid, bans ML training [checked]), Deezer (bans AI use and local copies [checked]), Spotify (bans ML training).

Order of lookup when a song starts:

1. Local cache for this song.
2. Local index: album styles, else artist styles.
3. Audio model on the first few seconds. This also covers brand-new and untagged songs, and refines whatever step 2 said.

Start with the Discogs masters file.

## Training audio

Neither streamed music nor previews should be training data. FMA is the first candidate: 106,574 tracks, each with its own licence, so filter by licence if the video is monetised. MTG-Jamendo, MUSDB18 and MoisesDB are non-commercial or educational only.

## The video

**"I built an AI that imagines what your music would sound like"**

1. Hook: the turntable. Drop a record; the EQ curve moves by itself.
2. Reveal: the first version never listened to the music. It read the genre and guessed, using made-up numbers.
3. Obvious fix fails: train on real engineers, and a flat line wins 70% of the time. People do not agree on "warm".
4. Turn: stop asking what sounds good. Ask what would happen if.
5. Show the latent map: one song as a dot, moving as the EQ knob turns.
6. Payoff: type a word, or hand it five songs you love, and watch it search.
7. Blind test on camera, with whichever result comes out.

Step 5 is the shot to build toward, and step 3 already exists.
