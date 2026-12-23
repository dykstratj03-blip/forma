# Forma Trading Journal

Personal trading journal for desktop and mobile. Includes prop challenges, IFVG trade logging, risk tracking, New York calendar and economic news. The news feed depends on third-party availability.

## Import from Windows

Extract the ZIP. Open the folder containing package.json in VS Code and open Terminal. With Git and GitHub CLI installed, run these commands once in that folder.

```powershell
gh auth login
git init -b main
git add .
git commit -m "Import Forma trading journal"
gh repo create forma-trading-journal --private --source=. --remote=origin --push
```

Alternatively create an empty private repository on GitHub and upload the extracted contents including the worker folder. Keep package.json at the repository root.

## Develop locally

Install a current Node.js LTS and run npm install, npm test and npm run dev. Open the local URL printed by Wrangler. Edit worker/index.js. Restart npm run dev after edits to regenerate the versioned bundle.

## Privacy and hosting

This is a source export. No account credentials, real trades, drafts, database dumps or hosting tokens are included. GitHub does not sync journal records. Local D1 starts empty. The current hosted journal remains independent.

This Worker relies on private hosting for authentication. All visitors to a deployment share one database, including write access. Keep the local server on loopback. Do not publish it publicly or via GitHub Pages.

For a private Cloudflare migration create a separate D1 database named forma-journal and replace the dummy database ID in wrangler.jsonc. Keep DB as the binding. Tables initialise on first request. Run npm run build before deployment. Keep public preview and workers.dev URLs disabled. Protect the entire hostname including API routes with Cloudflare Access restricted to your identity before attaching a route. Verify signed-out requests are blocked before importing any private data. Plan and verify a separate data migration before retiring the original site.
