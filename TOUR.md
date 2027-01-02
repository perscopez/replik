# Replik · Feature tour

[← Replik](README.md) · [Türkçe](TOUR.tr.md) · [Notebook](#4-replik-notebook) · [Shortcuts](#keyboard-shortcuts) · [Installation](#installation)

These screenshots show the **actual Turkish interface**. To see the same workflow with English annotations, [watch the short film](https://perscopez.github.io/replik/en.mp4).

[![Preview: clickable subtitles with Replik](https://perscopez.github.io/replik/replik-en-still.webp)](https://perscopez.github.io/replik/en.mp4)

## Features

### 1. Video Subtitles, Word Card & Transcript Drawer

On YouTube and compatible web video players, Replik overlays clickable German subtitles with on-device translations (Turkish, English, or French) and a side transcript drawer (`P`).

- **Article & word status cues:** Blue underline for *der*, red for *die*, green for *das*, dotted underline for unseen words, and yellow highlight for saved words.
- **Linked expressions:** Separable verbs, idioms, and paired conjunctions (`schauen … uns … an`, `entweder … oder`) highlight together when you click any part.
- **Playback study controls:** Step line by line (`A`/`S`/`D`), replay slowly at 0.75× (`Shift+S`), loop a line (`L`), pause at the end of every line (`Q`), bookmark a scene (`B`), cycle subtitle visibility (`W`/`E`), or shift subtitle timing (`[`/`]`).
- **On-device fallback:** With the relevant translation support, Replik can translate an available subtitle track into German on your device. YouTube titles and descriptions can also be made clickable.

| Clickable subtitles | Word card |
|---|---|
| ![Clickable video subtitles](https://perscopez.github.io/replik/film-en.webp) | ![Word card on a subtitle](https://perscopez.github.io/replik/card-en.webp) |

---

### 2. Local Movie Player (`Film aç`)

Open video (`mp4`, `mkv`, `mov`, `webm`) or audio files directly from your disk in Replik's built-in player.

- Uses embedded subtitle tracks or external `.srt`/`.vtt` files automatically.
- On supported Apple devices with the required language packs, on-device transcription can supply missing subtitles. Chrome needs the optional native bridge for Apple speech recognition.
- Playback is local. Replik does not upload the movie to study it. Codec support varies by browser.

![Four playback examples including Replik’s local movie player](https://perscopez.github.io/replik/where-en.webp)

---

### 3. Reader & Any Web Page (`⌥⇧Z`)

Press `⌥⇧Z` (or tap **Sayfayı oku** on iPhone/iPad) to turn any German web page into an interactive reading surface, or read saved articles, pasted text, and video transcripts offline in Replik's Reader.

![Replik reader and word card demo](https://perscopez.github.io/replik/demo-reader.gif)

- **Rich word card:** Turkish definition, article, pronunciation, plural/verb inflections, compound-word breakdown, and contextual sentence grammar notes (e.g., *Akkusativ* case notes).
- **Timestamped video transcripts:** Review saved video transcripts paragraph by paragraph with toggleable Turkish translations and jump-to-timestamp links.

| Interactive article view | Word card with grammar note | Video transcript with Turkish toggle |
|---|---|---|
| ![Reader article view](https://perscopez.github.io/replik/05-reader-article.webp) | ![Word card in reader](https://perscopez.github.io/replik/06-reader-word-card.webp) | ![Video transcript reader](https://perscopez.github.io/replik/07-reader-transcript.webp) |

---

### 4. Replik Notebook

Every watched video, bookmarked scene, saved word, and offline text lives in the Replik Notebook — with 6 dedicated views.

- **Today (`Bugün`)** — Daily goal chart, resume your last video, familiarity and new word counts.
- **Scenes (`Sahneler`)** — Bookmarked lines saved with their video stills.
- **Words (`Kelimeler`)** — List and gallery views, article filters, Wortgarten queue, and Anki/CSV/print export.
- **Library (`Kitaplık`)** — Saved videos, local movies, web pages, and pasted texts.
- **Discover (`Keşfet`)** — Curated German channels and documentaries by level.

![Discover view](https://perscopez.github.io/replik/13-notebook-discover.webp)

<details>
<summary><strong>Settings (<code>Ayarlar</code>)</strong> — Offline language packs, subtitle styling, voice, site rules, Wortgarten sync, and backups</summary>

![Settings view](https://perscopez.github.io/replik/14-notebook-settings.webp)

</details>

---

### 5. Quick Search (`⌘K`) & Toolbar Popup

- **Quick Search (`⌘K` or `/`):** Search simultaneously across your saved words, bookmarked scenes, and the bundled offline dictionary.
- **Toolbar Popup (`⌥⇧X`):** Instant search, one-click page reader, local movie launcher, recent words with pronunciation, and [Wortgarten](https://github.com/perscopez/wortgarten-showcase) sync status.

![Toolbar popup](https://perscopez.github.io/replik/16-toolbar-popup.webp)

---

### 6. Offline-First, Privacy & Wortgarten Sync

- **Offline-first:** Dictionary lookups, grammar analysis, local movies, library, and notebook all run locally without an internet connection.
- **On-device translation & speech:** Uses Apple's on-device language frameworks on Safari (and Chrome with the optional macOS native bridge), falling back to Chrome's built-in `Translator` API when the bridge isn't installed. Cloud sync is separate and optional.
- **Wortgarten companion:** After [configuring sync](README.md#connect-wortgarten-optional), connect your [Wortgarten](https://github.com/perscopez/wortgarten-showcase) account to sync saved German words for review. Alternatively, export to **Anki**, **CSV**, or a **printable sheet**.

---

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `⌥⇧X` | Open Replik popup |
| `⌥⇧Z` | Make German words on the current web page clickable |
| `A` / `S` / `D` | Previous line / repeat / next line |
| `Shift + S` | Replay line slowly (0.75×) |
| `L` | Loop current line |
| `B` | Save current line & scene to Replik Notebook |
| `Q` | Pause at the end of every line |
| `W` | Cycle German subtitles: full / listening mode / hidden |
| `E` | Cycle translation subtitles: full / new words only / blurred / hidden |
| `P` | Toggle transcript side drawer on web players |
| `[` / `]` | Shift subtitles −0.5 s / +0.5 s (`Shift` for ±2 s) |
| `?` | Toggle keyboard shortcuts overlay on video |
| `⌘K` or `/` | Quick search across dictionary, words, and scenes |
| `Esc` | Close word card or panel |

---

## Installation

- **Safari (macOS):** Run `app/build.sh`, launch `~/Applications/Replik.app`, then enable **Replik** in Safari › Settings › Extensions (unsigned builds require Settings › Developer › **Allow unsigned extensions**).
- **Safari (iPhone & iPad):** Connect your device and run `app/ios/install.sh` — see the [iOS/iPadOS setup guide](REFERENCE.md#safari-iphone--ipad).
- **Chrome 123+ (MV3):** Run `chrome/build.sh`, open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked** › `chrome/dist/`. Optionally run `chrome/install-host.sh` on macOS 26+ for the native Apple translation & speech bridge.

See the full [Project Reference](REFERENCE.md) for website permissions, Wortgarten configuration, development commands, and dictionary sources.

---

## Credits & License

- Source code is licensed under the [MIT License](LICENSE).
- Bundled dictionary data and third-party notices: [NOTICE](NOTICE).
