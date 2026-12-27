# AI examiner backend (Cloudflare Worker)

This is the private server-side part of the Irish oral examiner. It is not deployed by committing this file. The website continues to work without it.

## Important
- A parent or guardian should create and manage the provider and Cloudflare accounts and any billing.
- Never put an API key in `index.html`, GitHub, a phone setting, or a message.
- The API provider charges separately from Cloudflare hosting.
- The Worker accepts requests only from the published GitHub Pages origin, limits request sizes and output lengths, and does not ask the provider to store response state. Origin checks are not a complete abuse-prevention system; do not publish the Worker until a guardian has reviewed usage controls and billing limits.

## Deploying (guardian-managed)
1. Create a Cloudflare Worker and paste the contents of `worker.js`.
2. Add the secret `OPENAI_API_KEY` in the Worker settings (never as a plain variable).
3. Add a plain-text variable `OPENAI_MODEL` set to `gpt-6-luna` initially. It can be changed after testing Irish-language quality.
4. Review the provider's API billing and set a low usage budget/alerts before enabling the Worker.
5. Test the Worker privately before connecting the public website.

The Worker exposes:
- `POST /follow-up`: returns `{ "askFollowUp": true|false, "question": "..." }`
- `POST /assessment`: returns `{ "assessment": "..." }`

Both endpoints expect JSON. The Worker has no database and does not intentionally save answers.
