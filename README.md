<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# GeoProof

GeoProof currently provides multimodal AI geometry reasoning and an explicit pending-verification state. AI-generated proof steps and evaluation values are shown as unverified/not evaluated until a separate independent verifier and benchmark evaluation engine validate them.

## Run Locally

**Prerequisites:** Node.js and [mkcert](https://github.com/FiloSottile/mkcert)


1. Install dependencies:
   `npm install`
2. Install mkcert. On Debian/Ubuntu x86_64:
   ```sh
   sudo apt install libnss3-tools
   curl -fL 'https://dl.filippo.io/mkcert/latest?for=linux/amd64' -o /tmp/mkcert
   chmod +x /tmp/mkcert
   sudo install /tmp/mkcert /usr/local/bin/mkcert
   ```
   For other platforms, use mkcert's official installation instructions.
3. Install mkcert's local CA once:
   `mkcert -install`
4. Generate a localhost certificate:
   `npm run dev:cert`
5. Set server-only provider settings in `.env` (see `.env.example`). Never expose these values through `VITE_*` variables.
6. Run the app:
   `npm run dev`

Open [https://localhost:3001](https://localhost:3001). The HTTPS certificate and private key are stored in the ignored `.certs/` directory. Do not commit certificate private keys or `.env` files.

## Deploy on Vercel

The Vite build is published from `dist`, and `api/[...path].ts` exports the reusable Express API as a Vercel Node.js Function. `vercel.json` sends API requests to that function and provides SPA fallback routing for frontend deep links. The serverless handler does not start a listener; the local `server.ts` remains responsible for Vite middleware, local HTTPS, and `npm start`.

Import the repository into Vercel with the project root as the Root Directory. The configured build command is `npm run build`, and the output directory is `dist`.

Configure these server-side environment variables in the Vercel project settings:

- `GEMINI_API_KEY` to use Gemini (required for Gemini and Auto mode).
- `NVIDIA_API_KEY` to use NVIDIA Smart (required when NVIDIA is selected).
- `GEMINI_MODEL`, `GEMINI_API_BASE_URL`, `NVIDIA_MISTRAL_MODEL`, `NVIDIA_KIMI_MODEL`, `NVIDIA_NEMOTRON_MODEL`, and `AI_PROVIDER_TIMEOUT_MS` are optional provider settings.
- `OLLAMA_URL` and `OLLAMA_MODEL` are optional. Vercel does not default to localhost; enable Ollama only by setting `OLLAMA_URL` to a reachable remote service. Loopback and localhost URLs are rejected.

Never add secrets with a `VITE_` prefix. Vite exposes `VITE_` variables to browser code. Vercel requests are limited to a 4 MB JSON body by the app to stay below the platform's default function request limit; this also limits image upload size. Local development retains its existing 25 MB JSON limit.

## AI providers

Gemini is the primary provider in Auto mode. A temporary Gemini failure may try the configured Ollama service. Auto mode never falls back to NVIDIA or another potentially paid hosted provider. Gemini, NVIDIA Smart, and Ollama are available as explicit selections; provider and model are included in each AI result.

This version integrates Gemini, NVIDIA Smart, and Ollama; it does not call Z.AI. Provider responses are non-streaming. Plain-text answers and fenced JSON are handled safely, optional diagram/proof fields are normalized, and malformed/truncated responses return a specific API error. Basic arithmetic and rectangle area/perimeter are computed deterministically; these results contain no proof steps and are explicitly marked as calculations, not proofs. AI proof candidates remain unverified until the independent verifier runs.

```env
GEMINI_API_KEY=your-gemini-key
GEMINI_MODEL=gemini-3.6-flash
GEMINI_API_BASE_URL=
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=llama3.2-vision
NVIDIA_API_KEY=
NVIDIA_MISTRAL_MODEL=mistralai/mistral-large-4-1t-a52b
NVIDIA_KIMI_MODEL=moonshotai/kimi-k3.1-pro
NVIDIA_NEMOTRON_MODEL=nvidia/nemotron-3.5-bolt-e4b
AI_PROVIDER_TIMEOUT_MS=300000
PORT=3001
```

`GEMINI_API_BASE_URL` is optional and can point the Gemini SDK at a compatible proxy or local test endpoint. Keep provider credentials server-side.

`NVIDIA_API_KEY` is read only by the backend and must never use a `VITE_` prefix or be placed in frontend code. NVIDIA Smart uses the OpenAI-compatible endpoint at `https://integrate.api.nvidia.com/v1/chat/completions`, with high reasoning effort. Mistral Large 4 and Kimi K3.1 Pro support image input; Nemotron 3.5 Bolt E4B is text-only and is excluded for image requests.

Ollama mode checks `/api/tags` and `/api/show` before calling `/api/chat`. The configured model must already be installed with `ollama pull <model>`. Image input requires a vision-capable selected model; Mistral and Gemini support image input.

## Independent verification

Generated proofs remain `AI_GENERATED` until the user selects **Verify Proof**. The server-side verifier is independent of AI self-reported `verified`, confidence, and guarantee fields. It currently checks structured midpoint, perpendicular, and directly supplied-given rules; unsupported theorem applications return `VERIFICATION_UNAVAILABLE` rather than a pass. Verification results include per-step status, rule, reason, errors, final-goal status, and measured verification time.
