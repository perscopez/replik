# Replik

**Learn German while you watch.** Point at a word in the subtitles on YouTube, a movie or TV site, or a video on your computer. Replik shows what it means in that line.

[**Watch · 0:26**](https://perscopez.github.io/replik/en.mp4) · [Install](#installation) · [Feature tour](TOUR.md) · [Türkçe](README.tr.md)

<a href="https://perscopez.github.io/replik/en.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="https://perscopez.github.io/replik/replik-en-still.webp">
    <img src="https://perscopez.github.io/replik/replik-en.webp" width="100%" alt="Replik links Ruf and an in a subtitle, saves the line and sends it to a Wortgarten exercise. Play the English film.">
  </picture>
</a>

Replik is a **Safari and Chrome extension** for Turkish speakers learning German. The menus are in Turkish. Subtitle translations are available in Turkish, English and French. The English film and walkthrough below use translated interface captures.

## Two letters change the whole line

**Ruf mich!** means “Call out to me!” Add **an** at the end and **Ruf mich an!** means “Call me on the phone!”

| 1. Point at **Ruf** | 2. Save **anrufen** | 3. Recall **Ruf** |
| :---: | :---: | :---: |
| ![Ruf and an light up together over the video](https://perscopez.github.io/replik/film-en.webp) | ![Word card with the verb forms and the original sentence](https://perscopez.github.io/replik/card-en.webp) | ![Wortgarten accepts Ruf in the same sentence](https://perscopez.github.io/replik/exercise-en.webp) |

Replik highlights both halves of the verb. Open the card to hear the word, check its forms and save the sentence. With [Wortgarten](https://github.com/perscopez/wortgarten-showcase) connected, that same line becomes a question: **___ mich an!**

## Where can I use it?

![The same line on YouTube, a movie site, a TV series site and a local video in Replik](https://perscopez.github.io/replik/where-en.webp)

- **YouTube and compatible streaming sites:** replay one line with `S`, slow it down with `Shift + S`, or open the transcript with `P`. The extension needs access to the site and its player. The sites in the film are illustrative.
- **Your own files:** choose **Film aç** to open a video. Use an embedded subtitle track or add an SRT or VTT file. Playback depends on the browser’s codec support.
- **Articles and transcripts:** look up words on a web page or save a passage to read offline. Press `B` during playback to bookmark a line and its scene in the [notebook](TOUR.md#4-replik-notebook).

[Explore the interface and shortcuts →](TOUR.md) · [All keyboard shortcuts](TOUR.md#keyboard-shortcuts)

## Installation

Build from the repository root. Grant the extension access to the sites where you want to study.

| Browser | Setup |
| --- | --- |
| Chrome 123+ | Run `chrome/build.sh`. Open `chrome://extensions`, turn on **Developer mode**, then **Load unpacked** → `chrome/dist/`. |
| Safari on Mac | Run `app/build.sh`, open `~/Applications/Replik.app` once, then enable it in **Safari → Settings → Extensions**. For an unsigned build, see [Safari setup](REFERENCE.md#safari-mac). |
| Safari on iPhone or iPad | Follow the [device setup guide](REFERENCE.md#safari-iphone--ipad) for signing and installation. |

**Try one line:** start a German video, hover over a subtitle or tap a word, then save the card. Your dictionary and notebook work locally. Watching streams still requires internet access.

### Connect Wortgarten (optional)

[Open Wortgarten](https://wortgarten-beta.vercel.app) to study without an extension. To sync saved German words, configure Replik for the same Wortgarten instance **before building**. Use `extension/wortgarten.example.json` as the template for `extension/wortgarten.json`, then sign in to the same account from the Replik toolbar. Sync sends saved vocabulary and its study context to that account, not the video file.

[Setup and development](REFERENCE.md) · [Privacy and data](REFERENCE.md#privacy--data) · [MIT for code](LICENSE) · [Dictionary licenses](NOTICE) · [Credits](TOUR.md#credits--license)
