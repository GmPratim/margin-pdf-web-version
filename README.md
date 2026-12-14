# Margin — PDF Reader & Annotator

Margin is a browser-based workspace for reading and annotating PDF documents. Upload a PDF to add highlights, notes, ink drawings, callouts, and threaded comments, then export your annotated document.

Try the hosted version: [margin-pdf-web-version.vercel.app](https://margin-pdf-web-version.vercel.app)

## Run locally

### Prerequisites

- [Node.js](https://nodejs.org/) 20.19+ or 22.12+
- npm (included with Node.js)

### Setup

1. Clone this repository and open its directory:

   ```sh
   git clone <repository-url>
   cd <repository-directory>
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

## Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server on port 3000. |
| `npm run build` | Create a production build in `dist/`. |
| `npm run preview` | Preview the production build locally after running `npm run build`. |
| `npm run lint` | Run the TypeScript check. |
