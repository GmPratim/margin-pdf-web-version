# Margin — PDF Reader & Annotator

Margin is a browser-based workspace for reading and annotating PDF documents. Open a PDF to add highlights, notes, ink drawings, callouts, and threaded comments, then export your annotated document.

**Try it online:** [Launch Margin](https://margin-pdf-web-version.vercel.app)

<p align="center">
  <img src="public/assets/welcome.png" width="100%" alt="Margin welcome screen" />
</p>

<p align="center">
  <img src="public/assets/r1-workspace.png" width="48%" alt="Margin workspace" />
  <img src="public/assets/r1-annotated.png" width="48%" alt="Margin annotations" />
</p>

## Native macOS App

Margin is also available as an open-source native macOS application.

- [Download Margin 1.5.1 for macOS (.dmg)](https://github.com/GmPratim/margin-pdf/releases/download/v1.5.1/Margin-1.5.1.dmg)
- [View macOS source code](https://github.com/GmPratim/margin-pdf)

## Run Locally

### Prerequisites

- [Node.js](https://nodejs.org/) 20.19+ or 22.12+
- npm (included with Node.js)

### Setup

1. Clone the repository:

   ```sh
   git clone https://github.com/GmPratim/margin-pdf-web-version.git
   cd margin-pdf-web-version
   ```

2. Install dependencies:

   ```sh
   npm install
   ```

3. Start the development server:

   ```sh
   npm run dev
   ```

4. Open [http://localhost:3000](http://localhost:3000) in your browser.

No environment variables are required to run the current app locally.

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run build` | Create a production build in `dist/`. |
| `npm run preview` | Preview the production build locally. |
| `npm run lint` | Run the TypeScript check. |

## Contributing

Contributions, bug reports, and feature suggestions are welcome.

## License

See the [LICENSE](LICENSE) file for details.