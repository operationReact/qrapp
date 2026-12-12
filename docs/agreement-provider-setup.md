# Agreement provider rollout

Leegality API v2.1 (https://leegality.apidocumentation.com/) is the initial integration candidate. The app is disabled by default. The adapter supports creation with two Aadhaar/OTP eSign invitees and an explicitly selected purchased stamp series, and retrieval of transaction details. Coordinate placement and final document/signature/stamp verification are reviewed in the provider dashboard. Bro & Bro does not independently certify legal enforceability or rely on a completion response alone.

## Prerequisites
- Provider account, approved representative identities, eligible agreement type, reviewed contract, correct stamping/registration requirements and configured stamp series if needed.
- Provision secrets securely through the deployment environment / AWS SSM; never enter credentials in GitHub or commit files.
- Set environment properties app.agreements.leegality.mode=SANDBOX and app.agreements.leegality.auth-token via secure configuration. Test only synthetic, non-production agreements in an isolated environment.
- Production requires mode=PRODUCTION, prod profile, live-enabled=true and separate live credentials. Do not enable until sandbox tests and provider confirmation of API schema, coordinate-picker workflow, notifications, fees, stamp series and returned evidence pass.
- Create sends a chargeable request; explicitly confirm recipients and charges. The app reserves the request before network I/O. If outcome is unknown, inspect the provider dashboard by IRN before any further action. No automatic retry or automatic legal execution.
- Fetch transaction details using document ID; verify both signers, final exact issued document, stamp and registration evidence independently. Record final executed PDF using the existing execution-evidence path. Sandbox provider requests cannot execute a live agreement.
- Request lifecycle (renewal, amendment, termination) tracks requests and administrative decisions, not automatic contractual modification. Issue separately executed successor instruments before changing obligations. Expiry dashboard does not deactivate operators.

## Still required
Live provider account, secret wiring confirmation, sandbox end-to-end proof, authenticated production acceptance, verified PDF/audit trail retrieval automation, signed successor and renewal workflow, delivery/reminder automation. Do not collect Aadhaar numbers or OTPs in Bro & Bro.
