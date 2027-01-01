# Replik

A Safari (macOS, iOS, iPadOS) and Chrome (MV3) extension for Turkish learners of German (formerly **Zeile**; saved data and [Wortgarten](https://github.com/perscopez/wortgarten-showcase) sync carry over automatically). The interface is in Turkish. Tap or click any word in a video, local movie, saved text, or web page to see its Turkish translation (with German to Turkish, English, or French subtitle translations), grammatical article, inflections, and meaning in context. Saved words sync to [Wortgarten](https://wortgarten-beta.vercel.app), and bookmarked lines stay in your notebook with their video stills.

## Features

- **Videos:** On YouTube and web players, German subtitles and translations (Turkish, English, or French) overlay the video alongside a clickable transcript panel. Step line by line, replay slowly, loop lines, or pause at the end of each line. When German subtitles aren't available, existing subtitles are translated on-device. Optionally make YouTube titles and descriptions clickable with on-device translations.
- **Local movies:** Open video (`mp4`, `mkv`, `mov`, `webm`) or audio files from disk in the local player. Embedded tracks or added `srt`/`vtt` subtitles are used automatically; if none exist, your device transcribes the audio and generates German and translated (Turkish, English, or French) lines locally. Files are never copied or uploaded, so you re-select them each time you open them.
- **Library (`Kitaplık`):** Paste text, drop `txt`/`srt`/`vtt` files, or save a web page to read offline.
- **Any web page:** Press `⌥⇧Z` (or tap the extension button › **Sayfayı oku** on iPhone and iPad) to make German words on any page clickable. Select a sentence for its translation and grammar breakdown.
- **Word card:** Meaning, article, pronunciation, inflections, compound-word breakdown, and sentence grammar notes. Separable verbs, idioms, and paired conjunctions (`ruft … an`, `entweder … oder`) are linked: tapping one part highlights its partner.
- **Notebook:** **Today** (`Bugün`), **Scenes** (`Sahneler`), **Words** (`Kelimeler`), **Library** (`Kitaplık`), **Discover** (`Keşfet`), and **Settings** (`Ayarlar`). `⌘K` searches across saved words, scenes, and 135,000+ dictionary entries. Export vocabulary as Anki decks, CSV, or a printable sheet.
- **Offline-first:** Dictionary lookups, grammar analysis, local movies, library, and notebook all work without an internet connection. On Safari (and Chrome with the optional macOS native bridge), Apple language packs for on-device translation and speech recognition are downloaded once and shown under Settings › **Çeviri ve çevrimdışı**; on Chrome without the bridge, Replik falls back to Chrome's built-in `Translator` API for supported language pairs. Playing online videos still requires an internet connection.

Underlines show article and word status: blue for *der*, red for *die*, green for *das*, a dotted underline for unseen words, and a yellow highlight for saved words.

## Installation

### Safari (Mac)

`app/build.sh` builds and signs the app, migrates any existing `Zeile.app` installation without data loss, and installs it to `~/Applications/Replik.app`. Launch the app once, then in Safari:

1. Go to Settings › Developer › **Allow unsigned extensions** (prompts for your Mac password on unsigned builds)
2. Go to Settings › Extensions › enable **Replik**
3. To work on streaming sites and embedded players, go to Safari › Settings › Extensions › **Replik** › **Edit Websites...** and set **Other Websites: Allow**
4. *(Optional)* To enable [Wortgarten](https://github.com/perscopez/wortgarten-showcase) cloud sync, copy `extension/wortgarten.example.json` to `extension/wortgarten.json` with your instance details (or run `node tools/wortgarten-config.mjs https://your-wortgarten-site`), then sign in from the Replik toolbar button

Reload any open video tabs once after installing an update.

### Safari (iPhone & iPad)

1. Sign in with your Apple ID in Xcode › Settings › Accounts › **+** (a free account works)
2. Connect your iPhone or iPad to your Mac via cable, unlock it, and tap **Trust**
3. On the device, enable Settings › Privacy & Security › **Developer Mode**
4. On your Mac, run `app/ios/install.sh`
5. Launch **Replik** on the device, then go to Settings › Apps › Safari › Extensions › enable **Replik** and set **Allow** for video sites

### Chrome (MV3)

1. Run `chrome/build.sh` from the repository root to build `chrome/dist/` (reuses `extension/` sources and hard-links the bundled dictionary; Chrome and Safari store user data separately)
2. In Chrome 123+, open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked** › `chrome/dist/`
3. *(Optional, macOS 26+)* Run `chrome/install-host.sh` to compile and register the local native messaging bridge (`chrome/HostBridge.swift` + `app/Native.swift`) for Apple on-device translation, speech recognition, and Apple Intelligence. Without the bridge, Replik falls back to Chrome's built-in `Translator` API for supported language pairs. See [`chrome/README.md`](chrome/README.md) for details.

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `⌥⇧X` | Open Replik window |
| `⌥⇧Z` | Read the current page |
| `A` / `S` / `D` | Previous line / repeat / next line |
| `Shift + S` | Replay line slowly (0.75×) |
| `L` | Loop current line |
| `B` | Save current sentence to Replik Notebook |
| `Q` | Pause at the end of every line |
| `W` | Cycle German subtitle mode: full / listening mode / hidden |
| `E` | Cycle translation subtitle mode: full / new words only / blurred / hidden |
| `P` | Toggle transcript side drawer on web players |
| `[` / `]` | Shift subtitles −0.5 s / +0.5 s (`Shift` for ±2 s) |
| `?` | Toggle keyboard shortcuts overlay on video |
| `⌘K` or `/` | Quick search on Replik pages |
| `Esc` | Close word card or panel |

## Privacy & Data

- Word lookup, sentence analysis, subtitle cleanup, and the Replik Notebook run completely on-device. The dictionary is bundled with the extension.
- On-device translations (German to Turkish, English, or French) and automatic subtitle punctuation use Apple's on-device frameworks (or Chrome's built-in `Translator` API on Chrome without the native bridge); no text leaves your device.
- If you connect Wortgarten, only the words you save are synced to your account. Your password is never stored; session tokens and video scene frames are excluded from backup files. Both **Replik** and legacy **Zeile** JSON backups can be safely imported.
- Online subtitle lookup only runs when you initiate it, sending only the title and episode metadata if available.

## Development

```bash
node --test 'tests/*.test.cjs'                      # 418 unit tests across 46 files, from repo root
app/build.sh                                        # build for Mac Safari and install to ~/Applications/Replik.app
app/ios/install.sh [--renew | --off]                # build/install for iPhone/iPad Safari and manage renewal
chrome/build.sh                                     # assemble unpacked Chrome MV3 extension in chrome/dist/
chrome/install-host.sh                              # optional macOS native messaging bridge for Chrome
swift tools/icons/make.swift extension/icons        # regenerate icons
node tools/blockers.cjs <list-dir> [--get]          # check against 26 ad-blocker filter lists
```

The extension can be tested in an isolated WebKit window without touching your Safari profile. Runs are silent, and results and screenshots are written under `/tmp/replik-lab`:

```bash
tools/lab/kit/gate <name> <light|dark> <1280x860> .                   # open all screens; check overflow, contrast, errors
tools/lab/kit/tour <name> <light|dark> <1280x860> . <home|kino|oku|yt> # walk through a screen end to end
tools/lab/kit/k <name> <start|open|click|shot|…>                      # step-by-step interactive lab control
```

## Dictionary

135,054 entries, including 45,654 with Turkish definitions; the remaining entries display English glosses.

| Source | License |
|---|---|
| [German](https://de.wiktionary.org), [Turkish](https://tr.wiktionary.org), and [English](https://en.wiktionary.org) Wiktionary (`kaikki.org`) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [WikDict](https://www.wikdict.com) de-tr, 2025.11.21 | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (OpenSubtitles 2018) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Personal Wortgarten lists | Personal |

## Built with AI coding tools — my role

Replik was built with AI coding tools (**Claude Code** and **OpenAI Codex**); they wrote most of the code. My part: defining the product design, features, and workflow; testing in Safari and Chrome on real videos, local movies, and web pages; reporting bugs (such as missing subtitles, player control overlap, and unrecognized separable verbs); and checking the fixes.

## License

Source code is licensed under the [MIT License](LICENSE). Compiled dictionary files under `extension/dict/` include third-party data licensed under CC BY-SA 4.0 and CC BY-SA 3.0; see [NOTICE](NOTICE) and the table above.
