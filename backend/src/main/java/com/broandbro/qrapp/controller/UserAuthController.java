package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.dto.DeleteAccountRequest;
import com.broandbro.qrapp.dto.RegisterRequest;
import com.broandbro.qrapp.exception.AccountDeletionException;
import com.broandbro.qrapp.dto.UpdateProfileRequest;
import com.broandbro.qrapp.dto.UserResponse;
import com.broandbro.qrapp.dto.UserLocationAccessResponse;
import com.broandbro.qrapp.dto.LocationResponse;
import com.broandbro.qrapp.dto.OtpResponse;
import com.broandbro.qrapp.dto.PasswordResetOtpResponse;
import com.broandbro.qrapp.dto.PasswordResetRequest;
import com.broandbro.qrapp.dto.PhoneNumberRequest;
import com.broandbro.qrapp.dto.RegistrationOtpRequest;
import com.broandbro.qrapp.dto.WhatsAppOtpVerifyRequest;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.exception.OtpException;
import com.broandbro.qrapp.exception.WhatsAppDeliveryException;
import com.broandbro.qrapp.service.AccountDeletionService;
import com.broandbro.qrapp.service.MilestoneCouponService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.service.WhatsAppOtpService;
import com.broandbro.qrapp.repository.UserLocationAccessRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/auth")
@RequiredArgsConstructor
@Validated
public class UserAuthController {
    private final UserService userService;
    private final MilestoneCouponService milestoneCouponService;
    private final WhatsAppOtpService whatsAppOtpService;
    private final com.broandbro.qrapp.service.LocationAccessService locationAccessService;
    private final UserLocationAccessRepository userLocationAccessRepository;
    private final AccountDeletionService accountDeletionService;
    private final com.broandbro.qrapp.service.GoogleCustomerAuthService googleAuth;
    private final com.broandbro.qrapp.service.AppleCustomerAuthService appleAuth;
    private final com.broandbro.qrapp.service.AppleTokenService appleTokens;

    private static final String GENERIC_RESET_MESSAGE =
            "If the account is eligible, a verification code has been sent to your WhatsApp.";

    @PostMapping("/register/request-otp")
    public ResponseEntity<?> requestRegistrationOtp(@Valid @RequestBody RegistrationOtpRequest req) {
        try {
            if (req.getGoogleLinkTicket() != null) requireAnyLinkTicket(req.getGoogleLinkTicket());
            if ((req.getPassword() == null || req.getPassword().isBlank()) && req.getGoogleLinkTicket() == null)
                throw new OtpException("password_required");
            whatsAppOtpService.requestRegistrationOtp(req.getPhoneNumber(), req.getName(), req.getPassword(),
                    req.getDefaultLocationId(), req.getCustomerCompanyId(), req.getDateOfBirth(),
                    req.getSpecialDate(), req.getSpecialDayType(), req.getSpecialDayCustomLabel(),
                    req.getTermsAccepted());
            return ResponseEntity.ok(new OtpResponse(true,
                    "A verification code has been sent to your WhatsApp."));
        } catch (OtpException ex) {
            return ResponseEntity.status("too_many_requests".equals(ex.getMessage())
                    || "resend_cooldown".equals(ex.getMessage()) ? 429 : 400)
                    .body(new OtpResponse(false, ex.getMessage()));
        } catch (WhatsAppDeliveryException ex) {
            return ResponseEntity.status(503).body(new OtpResponse(false, "OTP delivery unavailable"));
        }
    }

    @PostMapping("/register/verify-otp")
    public ResponseEntity<?> verifyRegistrationOtp(@Valid @RequestBody WhatsAppOtpVerifyRequest req) {
        try {
            if (req.getGoogleLinkTicket() != null) requireAnyLinkTicket(req.getGoogleLinkTicket());
            var response = whatsAppOtpService.verifyRegistrationOtp(req.getPhoneNumber(), req.getOtp());
            return completeSocialLink(response, req.getGoogleLinkTicket());
        } catch (OtpException ex) {
            return ResponseEntity.badRequest().body(new OtpResponse(false, ex.getMessage()));
        }
    }

    @PostMapping("/password/forgot/request-otp")
    public ResponseEntity<?> requestPasswordResetOtp(@Valid @RequestBody PhoneNumberRequest req) {
        try {
            whatsAppOtpService.requestPasswordResetOtp(req.getPhoneNumber());
            return ResponseEntity.ok(new OtpResponse(true, GENERIC_RESET_MESSAGE));
        } catch (OtpException ex) {
            return ResponseEntity.status("too_many_requests".equals(ex.getMessage())
                    || "resend_cooldown".equals(ex.getMessage()) ? 429 : 400)
                    .body(new OtpResponse(false, GENERIC_RESET_MESSAGE));
        } catch (WhatsAppDeliveryException ex) {
            return ResponseEntity.status(503).body(new OtpResponse(false, GENERIC_RESET_MESSAGE));
        }
    }

    @PostMapping("/password/forgot/verify-otp")
    public ResponseEntity<?> verifyPasswordResetOtp(@Valid @RequestBody WhatsAppOtpVerifyRequest req) {
        try {
            String authorization = whatsAppOtpService.verifyPasswordResetOtp(
                    req.getPhoneNumber(), req.getOtp());
            return ResponseEntity.ok(new PasswordResetOtpResponse(true,
                    "Verification successful", authorization));
        } catch (OtpException ex) {
            return ResponseEntity.badRequest().body(new OtpResponse(false, "Invalid or expired OTP"));
        }
    }

    @PostMapping("/password/reset")
    public ResponseEntity<?> resetPassword(@Valid @RequestBody PasswordResetRequest req) {
        try {
            whatsAppOtpService.resetPassword(req.getPhoneNumber(), req.getResetAuthorization(),
                    req.getNewPassword());
            return ResponseEntity.ok(new OtpResponse(true, "Password reset successfully"));
        } catch (OtpException ex) {
            return ResponseEntity.badRequest().body(new OtpResponse(false, "Invalid or expired reset authorization"));
        }
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(@Valid @RequestBody RegisterRequest req) {
        try {
            var user = userService.register(req);
            return ResponseEntity.ok(user);
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(ex.getMessage());
        }
    }

    public record GoogleExchangeRequest(String credential, String nonce) {}

    @PostMapping("/google/challenge")
    public ResponseEntity<?> googleChallenge() {
        return ResponseEntity.ok().header("Cache-Control", "no-store").body(googleAuth.challenge());
    }

    @PostMapping("/google/exchange")
    public ResponseEntity<?> googleExchange(@RequestBody GoogleExchangeRequest req) {
        try {
            return ResponseEntity.ok().header("Cache-Control", "no-store")
                    .body(googleAuth.exchange(req.credential(), req.nonce()));
        } catch (OtpException ex) {
            return ResponseEntity.status(401).body(Map.of("error", ex.getMessage()));
        }
    }

    public record AppleExchangeRequest(String code, String idToken, String nonce, String state, Object user) {}

    @PostMapping("/apple/challenge")
    public ResponseEntity<?> appleChallenge() {
        return ResponseEntity.ok().header("Cache-Control", "no-store").body(appleAuth.challenge());
    }

    @PostMapping("/apple/exchange")
    public ResponseEntity<?> appleExchange(@RequestBody AppleExchangeRequest req) {
        try {
            return ResponseEntity.ok().header("Cache-Control", "no-store")
                    .body(appleAuth.exchange(req.idToken(), req.nonce(), req.code()));
        } catch (OtpException ex) {
            return ResponseEntity.status(401).body(Map.of("error", ex.getMessage()));
        }
    }

    // A social link ticket may be issued by Google or Apple; both arrive through
    // the same request field. Require that one of them owns it.
    private void requireAnyLinkTicket(String ticket) {
        if (appleAuth.ownsTicket(ticket)) return;
        googleAuth.requireLinkTicket(ticket);
    }

    // Consume the ticket against whichever provider issued it.
    private void linkByProvider(com.broandbro.qrapp.dto.LoginResponse response, String ticket) {
        if (appleAuth.ownsTicket(ticket)) appleAuth.linkAfterOtp(response, ticket);
        else googleAuth.linkAfterOtp(response, ticket);
    }

    private ResponseEntity<?> completeSocialLink(com.broandbro.qrapp.dto.LoginResponse response, String ticket) {
        if (ticket == null || ticket.isBlank()) return ResponseEntity.ok(response);
        try {
            linkByProvider(response, ticket);
            return ResponseEntity.ok(response);
        } catch (OtpException | org.springframework.dao.DataIntegrityViolationException ex) {
            // Mobile verification succeeded; never overwrite a different linked identity.
            return ResponseEntity.ok(Map.of("token", response.getToken(), "user", response.getUser(),
                    "mustChangePassword", Boolean.TRUE.equals(response.isMustChangePassword()),
                    "googleLinkFailed", true));
        }
    }

    @PostMapping("/login/request-otp")
    public ResponseEntity<?> requestLoginOtp(@Valid @RequestBody PhoneNumberRequest req) {
        try {
            requireAnyLinkTicket(req.getGoogleLinkTicket());
            whatsAppOtpService.requestCustomerLoginOtp(req.getPhoneNumber());
            return ResponseEntity.ok(new OtpResponse(true, GENERIC_RESET_MESSAGE));
        } catch (OtpException ex) {
            return ResponseEntity.status("too_many_requests".equals(ex.getMessage())
                    || "resend_cooldown".equals(ex.getMessage()) ? 429 : 400)
                    .body(new OtpResponse(false, GENERIC_RESET_MESSAGE));
        } catch (WhatsAppDeliveryException ex) {
            return ResponseEntity.status(503).body(new OtpResponse(false, GENERIC_RESET_MESSAGE));
        }
    }

    @PostMapping("/login/verify-otp")
    public ResponseEntity<?> verifyLoginOtp(@Valid @RequestBody WhatsAppOtpVerifyRequest req) {
        try {
            requireAnyLinkTicket(req.getGoogleLinkTicket());
            var response = whatsAppOtpService.verifyCustomerLoginOtp(req.getPhoneNumber(), req.getOtp());
            linkByProvider(response, req.getGoogleLinkTicket());
            return ResponseEntity.ok(response);
        } catch (OtpException ex) {
            return ResponseEntity.badRequest().body(new OtpResponse(false, "Invalid or expired OTP"));
        }
    }

    public record PasswordLoginRequest(String phone, String password, String portal) {}

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody PasswordLoginRequest req) {
        if (req.phone() == null || req.phone().isBlank() || req.password() == null || req.password().isBlank())
            return loginError(400, "missing_credentials", "Enter your WhatsApp number and password.");
        try {
            // Preserve the response contract for older installed app versions.
            if (req.portal() == null || req.portal().isBlank()) {
                var res = userService.login(req.phone(), req.password());
                if (res == null) return ResponseEntity.status(401).header("Cache-Control", "no-store").body("invalid_credentials");
                return ResponseEntity.ok().header("Cache-Control", "no-store").body(res);
            }
            return ResponseEntity.ok().header("Cache-Control", "no-store")
                    .body(userService.login(req.phone(), req.password(), req.portal()));
        } catch (UserService.PortalLoginException ex) {
            return switch (ex.getMessage()) {
                case "invalid_phone" -> loginError(400, "invalid_phone", "Enter a valid 10-digit Indian mobile number.");
                case "invalid_portal" -> loginError(400, "invalid_portal", "Choose a valid sign-in option.");
                case "portal_access_denied" -> loginError(403, "portal_access_denied", "Your account is not authorized for this portal. Choose another sign-in option.");
                case "first_password_expired" -> loginError(403, "first_password_expired", "This first password has expired. Use Forgot password to set your own.");
                case "account_inactive" -> loginError(403, "account_inactive", "Your account is inactive. Contact your administrator.");
                default -> loginError(401, "invalid_credentials", "WhatsApp number or password is incorrect.");
            };
        } catch (org.springframework.dao.DataAccessException | IllegalStateException ex) {
            return loginError(503, "sign_in_unavailable", "Sign-in is temporarily unavailable. Please try again later.");
        }
    }

    private ResponseEntity<?> loginError(int status, String code, String message) {
        return ResponseEntity.status(status).header("Cache-Control", "no-store")
                .body(Map.of("code", code, "message", message));
    }

    @GetMapping("/me")
    public ResponseEntity<?> me(Authentication authentication) {
        User currentUser = resolveCurrentUser(authentication);
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        UserResponse r = new UserResponse();
        r.setId(currentUser.getId());
        r.setPhone(currentUser.getPhone());
        r.setName(currentUser.getName());
        r.setDateOfBirth(currentUser.getDateOfBirth());
        r.setSpecialDate(currentUser.getSpecialDate());
        r.setSpecialDayType(currentUser.getSpecialDayType());
        r.setSpecialDayCustomLabel(currentUser.getSpecialDayCustomLabel());
        r.setIsAdmin(currentUser.getIsAdmin());
        r.setIsSuperUser(currentUser.getIsSuperUser());
        r.setRole(currentUser.getRole() != null ? currentUser.getRole().name()
                : Boolean.TRUE.equals(currentUser.getIsSuperUser()) ? "SUPER_ADMIN"
                : Boolean.TRUE.equals(currentUser.getIsAdmin()) ? "ADMIN" : "CUSTOMER");
        r.setMustChangePassword(userService.toResponse(currentUser).getMustChangePassword());
        r.setDefaultLocation(currentUser.getDefaultLocation() == null ? null :
                com.broandbro.qrapp.dto.LocationResponse.from(currentUser.getDefaultLocation()));
        r.setCustomerCompany(currentUser.getCustomerCompany() == null ? null :
                com.broandbro.qrapp.dto.CustomerCompanyResponse.from(currentUser.getCustomerCompany()));
        r.setLocations(locationAccessService.getAccessibleLocations(currentUser).stream()
                .map(com.broandbro.qrapp.dto.LocationResponse::from).toList());
        r.setLocationAccess(userLocationAccessRepository
                .findByUserIdAndActiveTrueAndLocationActiveTrueOrderByLocationNameAsc(currentUser.getId())
                .stream()
                .map(access -> new UserLocationAccessResponse(
                        LocationResponse.from(access.getLocation()), access.getRole()))
                .toList());
        return ResponseEntity.ok(r);
    }

    @PutMapping("/me")
    public ResponseEntity<?> updateProfile(@RequestBody UpdateProfileRequest req, Authentication authentication) {
        User currentUser = resolveCurrentUser(authentication);
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        try {
            return ResponseEntity.ok(userService.updateProfile(currentUser.getPhone(), req));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(ex.getMessage());
        }
    }

    /** Sends a WhatsApp code so customers without a password can still delete their account. */
    @PostMapping("/me/deletion-code")
    public ResponseEntity<?> requestDeletionCode(Authentication authentication) {
        User currentUser = resolveCurrentUser(authentication);
        if (currentUser == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        try {
            accountDeletionService.requireDeletable(currentUser.getId());
            whatsAppOtpService.requestAccountDeletionOtp(currentUser.getPhone());
            return ResponseEntity.noContent().build();
        } catch (AccountDeletionException ex) {
            return ResponseEntity.status(ex.getStatus()).body(Map.of("error", ex.getCode()));
        } catch (OtpException ex) {
            return ResponseEntity.status("invalid_phone_number".equals(ex.getMessage()) ? 400 : 429)
                    .body(Map.of("error", ex.getMessage()));
        } catch (WhatsAppDeliveryException ex) {
            return ResponseEntity.status(503).body(Map.of("error", "code_delivery_failed"));
        }
    }

    @DeleteMapping("/me")
    public ResponseEntity<?> deleteAccount(@RequestBody DeleteAccountRequest req, Authentication authentication) {
        User currentUser = resolveCurrentUser(authentication);
        if (currentUser == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        try {
            java.util.Optional<com.broandbro.qrapp.service.AppleTokenService.AppleToken> appleToken;
            if (req.getOtp() != null && !req.getOtp().isBlank()) {
                accountDeletionService.requireDeletable(currentUser.getId());
                whatsAppOtpService.verifyAccountDeletionOtp(currentUser.getPhone(), req.getOtp().trim());
                appleToken = accountDeletionService.deleteVerifiedAccount(currentUser.getId());
            } else if (req.getPassword() != null && !req.getPassword().isBlank()) {
                appleToken = accountDeletionService.deleteAccount(currentUser.getId(), req.getPassword());
            } else {
                return ResponseEntity.badRequest().body(Map.of("error", "confirmation_required"));
            }
            appleToken.ifPresent(appleTokens::revoke);
            return ResponseEntity.noContent().build();
        } catch (AccountDeletionException ex) {
            return ResponseEntity.status(ex.getStatus()).body(Map.of("error", ex.getCode()));
        } catch (OtpException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    @GetMapping("/me/milestones")
    public ResponseEntity<List<MilestoneCouponService.MilestoneCouponInfo>> getMilestoneCoupons(Authentication authentication) {
        User currentUser = resolveCurrentUser(authentication);
        if (currentUser == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(milestoneCouponService.getUserMilestoneCoupons(currentUser.getId()));
    }

    @GetMapping("/me/milestone-progress")
    public ResponseEntity<MilestoneCouponService.MilestoneProgress> getMilestoneProgress(Authentication authentication) {
        User currentUser = resolveCurrentUser(authentication);
        if (currentUser == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return ResponseEntity.ok(milestoneCouponService.progress(currentUser.getId()));
    }

    private User resolveCurrentUser(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            return null;
        }
        return userService.findByPhone(authentication.getName()).orElse(null);
    }
}
