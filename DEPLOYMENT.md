# Proposed Cloud Run deployment

Deploy reviewed images from the exact fresh Git candidate into the existing project and region after approval. Confirm the project and region through read-only inventory under the approved Google identity. Use distinct services:

- `tapli-scaler-wispr-web` is the proposed public Cloud Run service. The [manifest](deploy/cloud-run.service.yaml) pairs Nginx with a private API sidecar on port 8081. Only the web container receives ingress. The dedicated runtime identity reads only this demo's two database and signing secrets.
- `tapli-scaler-wispr-voice` is optional. Leave it undeployed for the public judge demo. Enable only for approved accounts with a dedicated Gemini credential, Origin checking, session validation, concurrency caps, and time limits.

Use a dedicated PostgreSQL database and role with isolated permissions. Set TAPLI_DEMO and supply DEMO_DATABASE_URL and JWT_SECRET by Secret Manager references. Do not use ephemeral Cloud Run storage for records or the signing key. Keep real calls, payments, callback routes, and tracking off. Use an initial maximum of two instances per active service, zero minimum instances, small database connection pools, guest rate limits, and a budget alert. Cap database storage and review fixture retention if the demo remains public.

Additional cost depends on the region, requests, storage, network path, and whether an existing Postgres instance can safely host an isolated database. The proposed judge path has no Gemini charges. Reusing existing capacity avoids a second instance's baseline charge. Dedicated Cloud SQL capacity, if required, adds instance and storage charges while provisioned. No resources have been provisioned. Price the selected resources with the project's region and expected traffic before approval.

Verify public HTTPS access, microphone-to-lead, restart persistence, absence of third-party calls in judge mode, image digest and Git revision correspondence, and unchanged revisions for the existing deployment.
