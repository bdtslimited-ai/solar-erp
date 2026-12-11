# Privacy, consent and India launch review

**Review date:** 11 December 2026. This is an engineering review, not legal advice. The business owner must provide correct legal identity/contact details and have Indian counsel approve the final policies.

## Requested items and implementation status

1. **Privacy Policy:** Added a public page describing account, customer, project, finance and integration data. It is a starter notice and needs review against actual hosting, contracts and retention.
2. **Terms and Conditions:** Added a starter SaaS terms page. Add signed commercial terms, service levels, liability wording, current pricing and support terms before sales.
3. **Refund and cancellation:** Added a page explaining that the app has no SaaS subscription checkout today, while solar companies must publish their own quote/invoice cancellation, returns and refund terms. Replace with the operator's actual policy before charging for SaaS.
4. **Cookie choices:** Added a first-visit choice, stored as a local preference. No analytics or ad cookies are installed. Selecting optional does not enable a tracker.
5. **Form checkboxes:** Account creation requires separate privacy and terms acknowledgements; signed-up user, policy version and time are stored. Data-entry forms require an authorised-purpose acknowledgement. AI prompts require a separate, per-request disclosure choice. A staff acknowledgement is **not** proof of a customer's legal consent; customer-level consent/notice evidence is not yet stored by the app.
6. **Data minimisation:** Signup fields and module fields remain purpose-specific. The AI endpoint receives only tenant-scoped aggregate stage/stock counts and a fixed task category; raw CRM rows and user-typed question text are not sent to the model. Email/phone values in the typed query are not forwarded. Review each module's required fields before production, especially survey documents, financial records and free-text notes.
7. **Analytics and third parties:** Source review found no analytics/ad tags. Solar photographs load from Unsplash. A Google Maps iframe can load only after an explicit user checkbox and shares the selected site coordinates; Firebase is contacted when sign-in is chosen; Razorpay loads for checkout; optional Google, email and WhatsApp integrations are used only when configured. These providers, transfer locations, contracts and retention must be listed accurately in the final notice.
8. **Business identity/address in footer:** Footer now reads `VITE_LEGAL_BUSINESS_NAME` and `VITE_LEGAL_BUSINESS_ADDRESS`. They are placeholders until the operator sets real values in the client deployment environment.
9. **Grievance officer:** Footer and policies display the configured `VITE_GRIEVANCE_OFFICER_NAME`, `VITE_GRIEVANCE_EMAIL` and optional phone. These are placeholders until a real officer/contact is appointed. Add a privacy inbox using `VITE_PRIVACY_EMAIL`.
10. **Image alt text:** Every app image is rendered through `SolarImage`, whose `alt` prop is required. Current image usages provide descriptive alt text. Recheck any future image added outside this component.
11. **India-law flags:** See below. Legal applicability depends on who operates the service, customer types, processing, sales model and commencement notifications. The app does not certify legal compliance.
12. **AI helper:** Added an optional, server-side Gemini assistant. It is disabled unless the operator configures a paid API key and explicitly sets `GEMINI_PAID_TIER_CONFIRMED=true`. It is tenant-scoped, limited to aggregate counts, requires explicit consent each request, and is rate-limited. Do not use a Gemini free tier for workspace information; Google's current pricing page says free-tier content may be used to improve products, while paid-tier content is not. Confirm the provider's current terms and data-processing terms before enabling it.

## India launch risks to resolve

- **DPDP Act rollout is staged.** The 13 November 2025 commencement notification phases provisions over 12 and 18 months. As of this review date, the 18-month tranche is scheduled for 13 May 2027; do not assume every substantive duty is already in force, and do not delay readiness until then. The final notice should identify data, purposes, rights, grievance route, processors and retention in clear language. The app currently lacks a complete user-facing data access/correction/erasure workflow, withdrawal mechanism for customer records, and automated retention/deletion schedule.
- **Legacy IT Act/SPDI and security obligations:** Determine whether the operator processes sensitive personal data/payment information as a body corporate and which existing rules apply during the DPDP transition. Keep payment card data in Razorpay. CERT-In directions include incident reporting and secure, India-located 180-day ICT logs for covered entities; confirm the hosting/logging architecture and incident response plan meet the rules that apply to this operator.
- **Consumer e-commerce rules:** If the operator or a solar customer uses the service to offer/buy goods or services online, obtain advice on whether Consumer Protection (E-Commerce) Rules apply to that sales model. Applicable entities may need legal name, principal address, customer-care contacts and grievance officer details displayed, with consumer grievance and refund information. The software presently does not verify that each tenant has supplied these disclosures.
- **Customer data authority:** A solar company using this multi-tenant CRM will usually need its own lawful basis, notice and response process for its customer/lead records. The app's checkboxes are internal-entry confirmations, not customer consent collection. Add a record-level notice/consent register and withdrawal handling before treating the app as a compliance system.
- **Cross-border vendors:** Firebase, Gemini, Google integrations, Resend, Meta/WhatsApp, Razorpay and remote image CDN requests may involve other jurisdictions. Confirm processor contracts, security settings, data locations, subprocessors and whether each integration is actually enabled. Do not promise India-only storage until hosting and provider paths demonstrate it.
- **Business details are not configured:** Production footer/policies currently show an explicit “not configured” value unless real environment values are supplied. Treat that as a launch blocker, not a valid disclosure.
- **Refund policy is a template:** Define the actual SaaS refund/cancellation process and responsibility for each solar company invoice, return, installation cancellation, warranty claim and subsidy matter. Keep the customer-facing terms consistent with quotations and payment screens.
- **AI provider controls:** The backend blocks AI unless the paid-tier confirmation flag is true, but that flag is an operator attestation, not a technical billing check. Verify billing/account tier, budget limits, provider terms and incident handling before enabling. The assistant is informational only and must not decide eligibility, price, credit, safety or legal rights.

## Required operator configuration

Set these in the deployment's client environment (not the source code):

- `VITE_LEGAL_BUSINESS_NAME`
- `VITE_LEGAL_BUSINESS_ADDRESS`
- `VITE_GRIEVANCE_OFFICER_NAME`
- `VITE_GRIEVANCE_EMAIL`
- `VITE_GRIEVANCE_PHONE`
- `VITE_PRIVACY_EMAIL`

Only for an approved, paid Gemini configuration, set server secrets `GEMINI_API_KEY`, `GEMINI_MODEL`, and `GEMINI_PAID_TIER_CONFIRMED=true`. Never put the Gemini key in a Vite variable or the browser.

## Official references checked

- [Digital Personal Data Protection Act, 2023 (India Code/Gazette)](https://egazette.gov.in/WriteReadData/2023/248045.pdf)
- [DPDP commencement notification, 13 November 2025 (G.S.R. 843(E))](https://egazette.gov.in/WriteReadData/2025/267647.pdf)
- [Digital Personal Data Protection Rules, 2025 (MeitY)](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)
- [Consumer Protection (E-Commerce) Rules, 2020 (Department of Consumer Affairs)](https://consumeraffairs.nic.in/sites/default/files/E%20commerce%20rules_0.pdf)
- [CERT-In directions under section 70B (28 April 2022)](https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf)
- [IT SPDI Rules, 2011 (MeitY/Gazette)](https://meity.gov.in/sites/upload_files/dit/files/GSR313E_10511%281%29.pdf)
- [Gemini API pricing and data-use tiers](https://ai.google.dev/gemini-api/docs/pricing)
- [Gemini API generateContent REST documentation](https://ai.google.dev/api/generate-content)
