# BusinessOS — Google Cloud Run Deployment

## 1. Deployment target

Deploy the BusinessOS backend container to Google Cloud Run. The built React frontend may be served by the same service for the MVP or deployed separately. Keep Firebase and n8n as external managed/services unless the team intentionally chooses another topology.

## 2. Prerequisites

- Google Cloud project with billing enabled.
- Cloud Run, Cloud Build and Artifact Registry APIs enabled.
- Firebase project configured.
- Runtime service account with least-privilege access.
- Gemini API credentials.
- Meta WhatsApp credentials if WhatsApp is enabled.
- n8n instance and workflow credentials.
- Public repository and a reproducible build.

## 3. Application requirements

- Listen on `process.env.PORT` and bind to `0.0.0.0`.
- Do not rely on local filesystem persistence.
- Expose `/health`.
- Handle SIGTERM gracefully.
- Keep secrets out of the image and source repository.
- Configure request timeouts and bounded retries.
- Ensure webhook handlers respond quickly.
- Use server-side Firebase Admin credentials via service account identity where appropriate.

## 4. Environment configuration

Non-secret configuration examples:
```text
NODE_ENV=production
APP_ENV=production
FIREBASE_PROJECT_ID=<project-id>
GEMINI_MODEL=<chosen-model>
N8N_BASE_URL=<n8n-base-url>
WHATSAPP_PHONE_NUMBER_ID=<phone-number-id>
WHATSAPP_VERIFY_TOKEN_SECRET=<secret-reference>
```

Secret values (store in Secret Manager, not plain committed `.env`):
- Gemini API key, if using API-key authentication.
- Meta access token.
- Meta app secret / webhook verification secret as required.
- n8n credentials and any service-to-service authentication secret.

Firebase Admin should preferably use the Cloud Run service account / Application Default Credentials rather than a downloaded service-account JSON key.

## 5. Build and deploy outline

Exact commands depend on the repository and Dockerfile. Typical sequence:

```bash
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud builds submit --tag REGION-docker.pkg.dev/YOUR_PROJECT_ID/REPOSITORY/businessos:latest
gcloud run deploy businessos \
  --image REGION-docker.pkg.dev/YOUR_PROJECT_ID/REPOSITORY/businessos:latest \
  --region YOUR_REGION \
  --allow-unauthenticated
```

`--allow-unauthenticated` is appropriate only if the app must be publicly reachable. Protect business APIs with Firebase token verification and authorization. If the service is private, configure the required identity-based access and webhook ingress separately.

## 6. Post-deploy verification

- [ ] Cloud Run revision is ready.
- [ ] Public URL loads the frontend.
- [ ] `/health` returns success.
- [ ] Sign-in and Firebase token verification work.
- [ ] A test business can be created.
- [ ] Business data is tenant-isolated.
- [ ] Gemini calls succeed from server-side code.
- [ ] WhatsApp webhook verification succeeds.
- [ ] Inbound test message is processed once.
- [ ] Confirmed order appears in dashboard and customer receives confirmation.
- [ ] Logs contain request IDs and no secrets.
- [ ] Cold start and mobile network behavior are acceptable.

## 7. Rollback

Keep the previous healthy Cloud Run revision available. If a release breaks sign-in, orders or webhooks, route traffic back to the previous revision and inspect Cloud Logging before redeploying.
