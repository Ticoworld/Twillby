# Scripts

This folder contains local development, test and deployment helpers. The application and CI call the scripts by their existing paths, so names and environment variables remain stable.

- `Provision-*`, `Invoke-*`, `Start-*` and `Restart-*` support local services and test environments.
- `verify-*`, `audit-*` and receipt helpers inspect testnet or isolated evidence without printing credentials.
- `backup-*`, `restore-*` and authority helpers preserve local test state.

Run the documented npm commands first. Scripts that need private services or testnet credentials are operator tools and are not required for the sample-data demo.
