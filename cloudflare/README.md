# Tripper Workers AI bridge

The Netlify function can call a Cloudflare Worker with a Workers AI binding. The browser continues to call Tripper's API and receives no Cloudflare credentials.

From the project folder, sign in with Wrangler and deploy the Worker:

```powershell
npx wrangler login
npx wrangler deploy --config cloudflare/wrangler.jsonc
npx wrangler secret put CLOUDFLARE_AI_WORKER_SECRET --config cloudflare/wrangler.jsonc
```

Enter a random 32-byte secret encoded as base64url or hex at the Wrangler prompt. Store the same value as `CLOUDFLARE_AI_WORKER_SECRET` in Netlify. Set `CLOUDFLARE_AI_WORKER_URL` to the HTTPS Worker URL printed by Wrangler. Use the **Functions** scope if your Netlify plan offers scope controls, then redeploy Tripper. `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` are the alternative direct REST configuration.

The bridge uses the JSON-capable Llama 3.3 70B model and the Cloudflare Workers AI free daily allocation of 10,000 Neurons. [Supported JSON mode models](https://developers.cloudflare.com/workers-ai/features/json-mode/) · [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
