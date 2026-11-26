# Mise

Mise is a feature-flag release room built around the Flagsmith Management API. It gives a product team a polished overview of environment flags, lets an authorized teammate enable or disable an environment state, and keeps a small release-readiness checklist alongside the switches.

The interface opens in a clearly labeled, interactive demo so visitors can explore without a Flagsmith account. Demo switches are saved only in that browser and never change real flags. Connect a Flagsmith environment to enable live management.

## Deploy to Vercel

1. Import [`harshitpulkit7ab-crypto/recipe-app`](https://github.com/harshitpulkit7ab-crypto/recipe-app) into Vercel. The [Vercel import flow](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fharshitpulkit7ab-crypto%2Frecipe-app) can start the setup.
2. Select **Other** as the framework preset. The static page is at the repository root and the serverless API is in `api/`; no build command, output directory, Dockerfile, npm install, or package dependency is required.
3. Deploy without environment variables to publish the interactive demo. To connect live Flagsmith data, add the variables below under **Project → Settings → Environment Variables**, then redeploy.

| Variable | Required | Purpose |
| --- | --- | --- |
| `FLAGSMITH_API_TOKEN` | Yes for live mode | Flagsmith Management API token. Stored and used only by the Vercel serverless function. |
| `FLAGSMITH_ENVIRONMENT_ID` | Yes for live mode | Numeric ID of the Flagsmith environment to manage. |
| `FLAGSMITH_DASHBOARD_PASSWORD` | Yes for live mode | Shared password required to view live flags and make changes. |
| `FLAGSMITH_API_URL` | No | Management API root. Defaults to `https://api.flagsmith.com/api/v1`; set this to your own HTTPS Flagsmith instance when self-hosting. |

The **Connect Flagsmith** panel in the app explains these settings and displays which required configuration values are missing. If credentials or the environment ID are rejected, the app shows a plain-language connection error instead of failing its static build. The Management API URL must use HTTPS so the server-side token is never sent over an unencrypted connection.

Use long, unique values for both Flagsmith's token and the dashboard password. Never add either to client-side code or commit them to Git. The project keeps the Management API token out of browser responses; the password protects both reads and flag changes. Vercel environment variable changes take effect after a new deployment.

## Run locally

This project has no package dependencies. Serve the repository root with a local static server to preview the demo. To test live API routes locally, use Vercel's local development tooling and provide the variables in an untracked `.env` file based on `.env.example`.

## What is real and what is demo data?

- In demo mode, the recipe-feature flags, activity entries, release checklist, and dashboard metrics are sample content. Toggling a demo flag changes only that browser's local demo state.
- In live mode, the flag list and on/off state come from the selected Flagsmith environment. Switches update the matching Flagsmith environment feature state through the Management API.
- The release checklist and example activity are deliberately labeled as sample/session-only. The app does not claim to fetch Flagsmith audit history or rollout analytics.

Mise is a release-management view, not a replacement for the Flagsmith dashboard. Create new features and configure segments or percentage rollouts in Flagsmith; refresh Mise to manage the selected environment's existing feature states.
