import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("recovery dialog does not claim OTP delivery or disclose account existence",()=>{
 const dialog=read("../components/OTPVerifyDialog.jsx");
 assert.match(dialog,/If an account is registered with this number/);
 assert.match(dialog,/passwordRecovery = false/);
 assert.match(dialog,/Didn't receive a code\?/);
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
