# Margin — PDF Reader & Annotator

Margin is a browser-based PDF reader and annotation app. Open a PDF from your device, mark up passages, add comments, and export an annotated copy.

**[Open Margin in your browser](https://margin-pdf-web-version.vercel.app)**

<p align="center">
  <img src="public/assets/welcome.png" width="100%" alt="Margin welcome screen" />
</p>


![Margin’s web workspace with a PDF open and annotation tools visible](public/assets/r1-workspace.png)

## Features

- Highlight, underline, strike through, or add a squiggly underline to text.
- Draw freehand with the pen or marker.
- Add editable text boxes, sticky notes, and callouts.
- Review annotations and reply to comments in threads.
- Search document text, navigate pages, and bookmark passages.
- Reopen recent documents or export an annotated PDF.

![A highlighted passage, a sticky note, and its comment thread in Margin](public/assets/r1-annotated.png)

## Where your PDFs are stored

Margin opens and processes PDFs in your browser. It saves a copy of each opened PDF and its annotations in this browser profile so you can return to them from **Recents**. Closing the tab keeps these copies available.

On a shared computer, export any work you want to keep, then use **Clear Recents** on the welcome screen to remove saved documents from the browser. Files you already downloaded stay on your device.

The web interface loads fonts from Google Fonts. PDF processing happens locally.

## Run locally

Install [Bun](https://bun.sh/) first. This repository includes `bun.lock` to keep dependency versions consistent.

```sh
git clone https://github.com/GmPratim/margin-pdf-web-version.git
cd margin-pdf-web-version
bun install --frozen-lockfile
bun run dev
```

Open [localhost:3000](http://localhost:3000) in your browser. No API key or environment file is required.

## Build and check

| Command | Purpose |
| --- | --- |
| `bun run build` | Create the production site in `dist/` |
| `bun run preview` | Preview the production build locally |
| `bun run lint` | Check TypeScript types |
| `bun test` | Run the unit tests |
| `bun audit` | Check dependencies for known vulnerabilities |

## PDF export

To keep a copy outside the browser, use **Save PDF** and open the downloaded file in your preferred PDF reader to review it. Exporting password-protected PDFs is a known limitation.

## Native macOS app

Margin is also available as a native macOS app.

- [Download Margin 1.5.1 for macOS (.dmg)](https://github.com/GmPratim/margin-pdf/releases/download/v1.5.1/Margin-1.5.1.dmg)
- [Browse the macOS source code and releases](https://github.com/GmPratim/margin-pdf)

## Feedback and contributions

[Open an issue](https://github.com/GmPratim/margin-pdf-web-version/issues) to report a bug or suggest a feature. For rendering or export issues, include your browser, the steps you took, and what you expected to see. If a sample PDF helps reproduce the problem, use one you can share publicly.

## License

Margin is available under the [MIT License](LICENSE).