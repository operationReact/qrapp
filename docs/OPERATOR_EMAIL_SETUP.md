# Operator transactional email setup (production)
 
Default provider: Resend. Sender: Bro & Bro Onboarding <onboarding@broandbro.in>. The disabled-by-default SES alternative retains its existing admin@broandbro.in IAM restriction.
 
1. Create or sign in to the Bro & Bro organization at https://resend.com/signup.
2. Add broandbro.in under https://resend.com/domains. Select a region and use only the DNS values Resend supplies for this domain. Add the records to its existing Route 53 public hosted zone. Preserve the existing root MX and SPF records, DMARC policy, and SES DKIM records. Do not replace unrelated records; if Resend proposes a conflicting record, review the conflict before changing it.
3. Verify the domain in Resend. Leave inbound receiving disabled unless explicitly required.
4. Create a sending-access API key restricted to the verified domain at https://resend.com/api-keys.
5. In AWS Systems Manager Parameter Store, Mumbai (ap-south-1), create a Standard SecureString named /broandbro/prod/email/resend-api-key (default aws/ssm encryption key). Paste the key directly into AWS, not into GitHub, chat, or a log. The production EC2 instance already has the matching GetParameter path permission. Do not use a placeholder.
6. Merge and deploy the email integration from main. The service reads the secure parameter only during explicit send actions, so later key rotation does not need a restart.
7. As Super Admin, generate a real invitation for an intended recipient and click Send email. A successful provider response indicates acceptance, not inbox delivery. Confirm the recipient receives the email and can open the unexpired invitation.
 
## Operational controls
- Free plan currently allows 100/day and 3,000/month; keep the account on the free plan and monitor quotas.
- No automatic retries/fallback: a timed-out response can still have been accepted.
- Recipient and active token are validated against the onboarding record, one attempt per invitation per 60 seconds.
- No provider credentials or message body in application logs. Email audit records contain action, actor and timestamp, not raw tokens.
- Existing SES support remains optional via APP_EMAIL_PROVIDER=ses; do not select it until unrestricted SES access is approved.
- Copy link / WhatsApp remain available if email setup is incomplete.
