# Twelio ViralAI - Content & Virality Analyzer

A modern, responsive web application and Node.js backend that rates text content for its virality potential, checks for AI signatures (ChatGPT generation), and provides actionable AI suggestions to boost engagement.

## Features

- 📊 **Overall Virality Index (0-100%)**: Evaluates attention hooks, readability, content pacing, emojis, hashtags, and sentiment values.
- 🤖 **AI Content Detector**: Neural network analyzer (Hugging Face) checking for human vs. AI generation patterns, with fallback client heuristics.
- 💡 **Actionable Optimization Recommendations**: Dynamically provides list recommendations to structure paragraph whitespace, simplify readability, improve hook rates, or add personality.
- 🐦 **X (Twitter) Feed Insights**: Fetch recent tweets from public handles to analyze and review their historical average virality metrics.
- 🔑 **Developer API Settings**: Save Access Tokens safely inside `.env` or session storage to link advanced Hugging Face classifiers and live Twitter server streams.
- 📱 **Fully Responsive Layout**: Premium dark-mode glassmorphic interface styled specifically for mobile screens, tablets, and desktop displays.

---

## Technology Stack

- **Backend**: Node.js, Express, Axios, Dotenv, Cors
- **Frontend**: HTML5, Vanilla CSS3 (Custom Grid/Flex layouts, animations), Vanilla JavaScript (ES6)
- **API Models**: Hugging Face Inference API (`Hello-SimpleAI/chatgpt-detector-roberta` & `cardiffnlp/twitter-roberta-base-sentiment-latest`), X API v2.

---

## Getting Started

### Prerequisites

- Node.js installed (v18+ recommended)
- Optional: A Hugging Face Access Token ([Create one here](https://huggingface.co/settings/tokens))
- Optional: X Bearer Token ([Create one here](https://developer.x.com/))

### Installation

1. Clone or copy this workspace folder.
2. In your terminal, run:
   ```bash
   npm install
   ```

### Running the Application

Start the Express development server:
```bash
npm start
```
The application will be served at **[http://localhost:3000](http://localhost:3000)**.

---

## Configuration

You can update API configuration keys directly inside the **API Settings** tab or by creating a `.env` file in the root directory:

```env
PORT=3000
HF_API_TOKEN=your_huggingface_token
X_BEARER_TOKEN=your_twitter_bearer_token
```

*Note: If no API tokens are configured, the application automatically runs in **Local Heuristic Mode** and simulates Twitter feed details, ensuring the application is fully functional out-of-the-box.*

---

## Deploying to Vercel

This application is fully configured to be deployed to **Vercel** as a serverless project using `vercel.json`.

### Steps to Deploy

1. Install the Vercel CLI globally:
   ```bash
   npm install -g vercel
   ```
2. Run the deployment command from the project root:
   ```bash
   vercel
   ```
   Follow the CLI prompts to link the project and deploy it.
3. Set your production environment variables (optional) inside your Vercel Dashboard under **Project Settings > Environment Variables**:
   - `HF_API_TOKEN` - Your Hugging Face Inference API token (optional)
   - `X_BEARER_TOKEN` - Your Twitter developer Bearer token (optional)
4. Deploy to production using:
   ```bash
   vercel --prod
   ```

### Security & Privacy Setup

- **Client Session Storage:** By default, local user API keys are stored securely inside the browser's local storage session and are passed dynamically in request headers (`x-hf-token` and `x-bearer-token`). The server never writes custom user credentials to disk.
- **Delete Keys Option:** Users can instantly click **Delete API Keys** in settings to wipe all tokens from their local storage.
- **Platform Fallbacks:** If a user hasn't added custom keys in local storage, Vercel deployments will fall back to using Vercel's backend environment variables (`HF_API_TOKEN` / `X_BEARER_TOKEN`) to complete queries.
- **Git Security:** A `.gitignore` file has been added to block tracking of local `.env` and `node_modules` folders, keeping local tokens private and offline.
