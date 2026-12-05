import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("recovery dialog does not claim OTP delivery or disclose account existence",()=>{
 const dialog=read("../components/OTPVerifyDialog.jsx");
 assert.match(dialog,/If your number is registered/);
 assert.match(dialog,/passwordRecovery = false/);
 assert.match(dialog,/New to Bro &amp; Bro\?/);
 assert.doesNotMatch(dialog,/className="auth-recovery-help/);
 assert.ok(dialog.indexOf('className="auth-recovery-inline"') < dialog.indexOf('<FieldGroup className="auth-otp-field-group"'));
 assert.match(dialog,/passwordRecovery \? " auth-otp-dialog--recovery" : ""/);
 assert.match(dialog,/Create an account/);
 assert.equal((dialog.match(/passwordRecovery = false/g)||[]).length,1);
});
test("forgot password offers registration and keeps OTP verification mandatory",()=>{
 const page=read("../routes/(auth)/forget-password.jsx");
 assert.match(page,/passwordRecovery\s+onCreateAccount/);
 assert.match(page,/navigate\(\{ to: "\/register" \}\)/);
 assert.match(page,/verifyOtp=\{verifyPasswordResetOTP\}/);
 assert.match(page,/setResetAuthorization\(data.resetAuthorization\)/);
});
