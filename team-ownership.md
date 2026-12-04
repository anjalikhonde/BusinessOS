# BusinessOS — Team Ownership and Handoffs

## Yash — WhatsApp automation and deployment
- Own Meta WhatsApp Cloud API setup and webhook connectivity.
- Own n8n workflow design, credentials and customer conversation paths.
- Own backend-to-workflow integration contracts with Anjali.
- Own Cloud Run container deployment, environment configuration and public URL.
- Validate secrets, webhook verification, logs and end-to-end order completion.

## Anjali — UI and application assembly
- Own UI implementation based on the Google AI Studio/reference design.
- Assemble frontend and backend in Google Antigravity.
- Own shared application shell and four workspace experiences.
- Coordinate API contracts and Firebase integration.
- Ensure the dashboard reflects backend-confirmed transaction state.

## Darshan — domain research and data
- Own research and collection of realistic data for kirana, stationery, clothing and gym.
- Prepare sample catalogues, categories, units, clothing variants, membership plans and realistic workflow examples.
- Validate that demo data and labels match real small-business operations.
- Provide seed data in a consistent format and flag assumptions.

## Shared integration contract

Before parallel implementation, agree on:
1. Canonical `businessType` values: `kirana`, `stationery`, `clothing`, `gym`.
2. Tenant identifier: `businessId`.
3. Product/order/variant/membership field names.
4. API request and response shapes in `api-contract.md`.
5. Which component receives the Meta webhook and which component sends outbound messages.
6. A single demo business and test customer for end-to-end validation.

## Definition of done for the hackathon demo

- The public Cloud Run URL loads.
- The user can enter a business workspace.
- All four workspaces have credible, coherent sample data and at least one working core workflow.
- At least one WhatsApp flow completes from inbound message to backend-confirmed order and outbound confirmation.
- No success message is sent before the backend confirms persistence.
- Team can explain architecture, Gemini's role, data safety and the deployment.
