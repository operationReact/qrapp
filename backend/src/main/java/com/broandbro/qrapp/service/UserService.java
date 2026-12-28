package com.broandbro.qrapp.service;

import java.math.BigDecimal;
import com.broandbro.qrapp.config.LegalProperties;
import com.broandbro.qrapp.dto.RegisterRequest;
import com.broandbro.qrapp.dto.CreateUserRequest;
import com.broandbro.qrapp.dto.LoginResponse;
import com.broandbro.qrapp.dto.UpdateProfileRequest;
import com.broandbro.qrapp.dto.UserResponse;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.entity.Wallet;
import com.broandbro.qrapp.repository.UserRepository;
import com.broandbro.qrapp.repository.WalletRepository;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.repository.UserLocationAccessRepository;
import com.broandbro.qrapp.entity.UserLocationAccess;
import com.broandbro.qrapp.entity.UserRole;
import com.broandbro.qrapp.otp.PhoneNumberNormalizer;
import com.broandbro.qrapp.exception.OtpException;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.time.Instant;
import java.time.Duration;

@Service
@RequiredArgsConstructor
public class UserService {
    private final UserRepository userRepository;
    private final WalletRepository walletRepository;
    private final PasswordEncoder passwordEncoder;
    private final LocationRepository locationRepository;
    private final UserLocationAccessRepository userLocationAccessRepository;
    private final CustomerCompanyService customerCompanyService;
    private final LocationAccessService locationAccessService;
    private final LegalProperties legalProperties;
    private final SecureRandom random = new SecureRandom();

    // simple token->user cache to reduce DB lookups from TokenAuthFilter
    private static class CachedUser { final User u; final Instant ts; CachedUser(User u){ this.u=u; this.ts=Instant.now(); }}
    private final ConcurrentMap<String, CachedUser> tokenCache = new ConcurrentHashMap<>();
    private static final Duration TOKEN_CACHE_TTL = Duration.ofSeconds(30);

    /**
     * Register a new user and create their wallet
     */
    @Transactional
    public UserResponse register(RegisterRequest req) {
        requireTermsAccepted(req.getTermsAccepted());
        if (userRepository.findByPhone(req.getPhone()).isPresent()) {
            throw new IllegalArgumentException("phone_taken");
        }

        if (req.getDefaultLocationId() == null) throw new IllegalArgumentException("location_required");
        if (req.getCustomerCompanyId() == null) {
            throw new IllegalArgumentException("customer_company_required");
        }
        String specialDayType = SpecialDayTypes.typeOrNull(req.getSpecialDayType());
        if (specialDayType != null && req.getSpecialDate() == null) {
            throw new IllegalArgumentException("special_date_required");
        }
        User u = User.builder()
                .phone(req.getPhone())
                .password(passwordEncoder.encode(req.getPassword()))
                .name(req.getName())
                .dateOfBirth(req.getDateOfBirth())
                .specialDate(req.getSpecialDate())
                .specialDayType(specialDayType)
                .specialDayCustomLabel(SpecialDayTypes.customLabelOrNull(
                        specialDayType, req.getSpecialDayCustomLabel()))
                .termsAccepted(true)
                .termsAcceptedAt(Instant.now())
                .termsVersion(legalProperties.getTermsVersion())
                .privacyPolicyVersion(legalProperties.getPrivacyPolicyVersion())
                .build();
        u.setDefaultLocation(resolveDefaultLocation(req.getDefaultLocationId()));
        u.setCustomerCompany(customerCompanyService.validateRegistration(
                       u.getDefaultLocation().getId(), req.getCustomerCompanyId()));
        u = userRepository.save(u);
        if (u.getDefaultLocation() != null) {
            userLocationAccessRepository.save(UserLocationAccess.builder()
                    .user(u).location(u.getDefaultLocation()).active(true).role(UserRole.CUSTOMER).build());
        }

        // Create wallet for new user
        Wallet wallet = Wallet.builder()
                .user(u)
                .balance(BigDecimal.ZERO)  // Start with 0 balance
                .build();
        walletRepository.save(wallet);

        return toResponse(u);
    }

    @Transactional
    public UserResponse createInternalUser(CreateUserRequest req) {
        UserRole role = req.getRole();
        if (role == null || role == UserRole.CUSTOMER || role == UserRole.SUPER_ADMIN || role == UserRole.OPERATOR_ADMIN || role == UserRole.OPERATOR_STAFF) {
            throw new IllegalArgumentException("role_not_assignable");
        }
        String phone;
        try {
            phone = PhoneNumberNormalizer.normalize(req.getPhone());
        } catch (RuntimeException exception) {
            throw new IllegalArgumentException("invalid_phone_number", exception);
        }
        if (userRepository.findByPhone(phone).isPresent()) {
            throw new IllegalArgumentException("phone_taken");
        }
        Location location = locationRepository.findById(req.getLocationId())
                .filter(l -> Boolean.TRUE.equals(l.getActive()))
                .orElseThrow(() -> new IllegalArgumentException("location_not_found"));
        User user = User.builder()
                .phone(phone).password(passwordEncoder.encode(req.getPassword()))
                .name(req.getName().trim()).role(role)
                .isAdmin(role == UserRole.ADMIN).isSuperUser(false)
                .termsAccepted(false).defaultLocation(location).build();
        user = userRepository.save(user);
        userLocationAccessRepository.save(UserLocationAccess.builder()
                .user(user).location(location).active(true).role(role).build());
        walletRepository.save(Wallet.builder().user(user).balance(BigDecimal.ZERO).build());
        return toResponse(user);
    }

    // ...existing code...

    public LoginResponse login(String phone, String password) {
        Optional<User> o = userRepository.findByPhone(phone);
        if (o.isEmpty()) {
            try {
                String normalizedPhone = PhoneNumberNormalizer.normalize(phone);
                if (!normalizedPhone.equals(phone)) {
                    o = userRepository.findByPhone(normalizedPhone);
                }
            } catch (OtpException ignored) {
                // Preserve the existing invalid-credentials response for malformed login identifiers.
            }
        }
        if (o.isEmpty()) return null;
        User u = o.get();
        if (Boolean.FALSE.equals(u.getActive())) return null;
        if (!passwordEncoder.matches(password, u.getPassword())) return null;
        if (firstPasswordExpired(u)) return null;
        // Older clients without an explicit portal must not issue staff sessions.
        if (usesOperatorLogin(effectiveRole(u))) throw new PortalLoginException("portal_access_denied");
        return issueSession(u);
    }

    /**
     * Portal-aware password authentication. No session is issued until the
     * password, account state and requested portal have all been checked.
     * Older clients without a portal remain compatible for non-operator accounts.
     */
    @Transactional
    public LoginResponse login(String phone, String password, String portal) {
        if (portal == null || portal.isBlank()) return login(phone, password);
        if (!java.util.Set.of("customer", "partner", "vendor", "operator").contains(portal))
            throw new PortalLoginException("invalid_portal");
        final String canonical;
        try {
            canonical = PhoneNumberNormalizer.normalize(phone);
        } catch (OtpException ex) {
            throw new PortalLoginException("invalid_phone");
        }
        var international = userRepository.findByPhone(canonical);
        var national = userRepository.findByPhone(canonical.substring(3));
        // Never choose between two accounts with the same normalized number.
        if (international.isPresent() && national.isPresent())
            throw new PortalLoginException("invalid_credentials");
        var match = international.or(() -> national);
        if (match.isEmpty() || !passwordEncoder.matches(password, match.get().getPassword()))
            throw new PortalLoginException("invalid_credentials");
        User user = match.get();
        if (!Boolean.TRUE.equals(user.getActive()))
            throw new PortalLoginException("account_inactive");
        UserRole role = effectiveRole(user);
        boolean allowed = switch (portal) {
            case "partner" -> role == UserRole.PARTNER_ADMIN || role == UserRole.PARTNER_USER;
            case "vendor" -> role == UserRole.VENDOR;
            case "operator" -> usesOperatorLogin(role);
            case "customer" -> role == UserRole.CUSTOMER;
            default -> false;
        };
        if (!allowed) throw new PortalLoginException("portal_access_denied");
        if (firstPasswordExpired(user)) throw new PortalLoginException("first_password_expired");
        return issueSession(user);
    }

    private static boolean firstPasswordExpired(User user) {
        return user.getFirstPasswordUntil() != null && user.getFirstPasswordUntil().isBefore(Instant.now());
    }

    private static boolean usesOperatorLogin(UserRole role) {
        return role == UserRole.SUPER_ADMIN || role == UserRole.ADMIN
                || role == UserRole.MANAGER || role == UserRole.KITCHEN_STAFF
                || role == UserRole.OPERATOR_ADMIN || role == UserRole.OPERATOR_STAFF;
    }

    public static final class PortalLoginException extends RuntimeException {
        public PortalLoginException(String code) { super(code); }
    }

    public Optional<User> findCustomerForPasswordless(String normalizedPhone) {
        var canonical = userRepository.findByPhone(normalizedPhone);
        var legacy = userRepository.findByPhone(normalizedPhone.substring(3));
        if (canonical.isPresent() && legacy.isPresent()) return Optional.empty();
        return canonical.or(() -> legacy).filter(this::isPasswordlessCustomer);
    }

    public boolean isPasswordlessCustomer(User u) {
        return Boolean.TRUE.equals(u.getActive()) && u.getRole() == UserRole.CUSTOMER
                && !Boolean.TRUE.equals(u.getIsAdmin()) && !Boolean.TRUE.equals(u.getIsSuperUser())
                && !Boolean.TRUE.equals(u.getMustChangePassword());
    }

    @Transactional
    public LoginResponse loginVerifiedCustomer(String normalizedPhone) {
        User u = findCustomerForPasswordless(normalizedPhone)
                .orElseThrow(() -> new OtpException("invalid_or_expired_otp"));
        return issueSession(u);
    }

    @Transactional
    public LoginResponse loginVerifiedGoogleCustomer(String subject) {
        User u = userRepository.findByGoogleSubject(subject).filter(this::isPasswordlessCustomer)
                .orElseThrow(() -> new OtpException("google_sign_in_unavailable"));
        return issueSession(u);
    }

    @Transactional
    public LoginResponse loginVerifiedAppleCustomer(String subject) {
        User u = userRepository.findByAppleSubject(subject).filter(this::isPasswordlessCustomer)
                .orElseThrow(() -> new OtpException("apple_sign_in_unavailable"));
        return issueSession(u);
    }

    private LoginResponse issueSession(User u) {
        String previousToken = u.getToken();
        // generate simple token
        byte[] b = new byte[24];
        random.nextBytes(b);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(b);
        u.setToken(token);
        if (doesNotRequireFirstLoginPasswordChange(u)) {
            // Seeded/provisioned admin and partner accounts use the configured password as-is.
            u.setMustChangePassword(false);
        }
        userRepository.save(u);
        if (previousToken != null) tokenCache.remove(previousToken);
        cacheUser(u);
        LoginResponse res = new LoginResponse();
        res.setToken(token);
        res.setUser(toResponse(u));
        res.setMustChangePassword(requiresPasswordChange(u));
        return res;
    }

    /** Called only after the delegated staff controller has locked and authorized the target. */
    @Transactional
    public void setDelegatedStaffActive(Long userId, boolean active, Long locationId) {
        User user = userRepository.findById(userId).orElseThrow();
        if (user.getRole() != UserRole.MANAGER && user.getRole() != UserRole.KITCHEN_STAFF)
            throw new IllegalArgumentException("role_not_assignable");
        var grant = userLocationAccessRepository.findByUserIdAndLocationId(userId, locationId).orElseThrow();
        if (grant.getRole() != user.getRole()) throw new IllegalArgumentException("role_not_assignable");
        String previousToken = user.getToken();
        user.setActive(active);
        user.setToken(null);
        grant.setActive(active);
        userRepository.save(user);
        userLocationAccessRepository.save(grant);
        if (previousToken != null) tokenCache.remove(previousToken);
    }

    @Transactional
    public UserResponse resetPasswordByAdmin(Long userId, String newPassword) {
        String password = trimToNull(newPassword);
        if (password == null || password.length() < 8 || password.length() > 128) {
            throw new IllegalArgumentException("password_length_invalid");
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("user_not_found"));
        String previousToken = user.getToken();
        user.setPassword(passwordEncoder.encode(password));
        user.setToken(null);
        User saved = userRepository.save(user);
        if (previousToken != null) tokenCache.remove(previousToken);
        return toResponse(saved);
    }

    @Transactional
    public LoginResponse registerVerified(String phone, String name, String passwordHash) {
        return registerVerified(phone, name, passwordHash, null, null, null, null, null);
    }

    @Transactional
    public LoginResponse registerVerified(String phone, String name, String passwordHash, Long defaultLocationId) {
        return registerVerified(phone, name, passwordHash, defaultLocationId, null, null, null, null);
    }

    @Transactional
    public LoginResponse registerVerified(String phone, String name, String passwordHash,
                                          Long defaultLocationId, Long customerCompanyId,
                                          java.time.LocalDate dateOfBirth,
                                          java.time.LocalDate specialDate,
                                          String specialDateDescription) {
        return registerVerified(phone, name, passwordHash, defaultLocationId, customerCompanyId,
                dateOfBirth, specialDate, specialDateDescription == null ? null : "Other",
                specialDateDescription, true, Instant.now(),
                legalProperties.getTermsVersion(), legalProperties.getPrivacyPolicyVersion());
    }

    @Transactional
    public LoginResponse registerVerified(String phone, String name, String passwordHash,
                                          Long defaultLocationId, Long customerCompanyId,
                                          java.time.LocalDate dateOfBirth,
                                          java.time.LocalDate specialDate,
                                          String specialDayType,
                                          String specialDayCustomLabel,
                                          Boolean termsAccepted, Instant termsAcceptedAt,
                                          String termsVersion, String privacyPolicyVersion) {
        requireTermsAccepted(termsAccepted);
        if (defaultLocationId == null) throw new IllegalArgumentException("location_required");
        if (customerCompanyId == null) throw new IllegalArgumentException("customer_company_required");
        if (userRepository.findByPhone(phone).isPresent()) {
            throw new IllegalArgumentException("phone_taken");
        }
        User user = User.builder()
                .phone(phone).password(passwordHash).name(name)
                .dateOfBirth(dateOfBirth).specialDate(specialDate)
                .specialDayType(SpecialDayTypes.typeOrNull(specialDayType))
                .specialDayCustomLabel(SpecialDayTypes.customLabelOrNull(
                        specialDayType, specialDayCustomLabel))
                .termsAccepted(true)
                .termsAcceptedAt(termsAcceptedAt == null ? Instant.now() : termsAcceptedAt)
                .termsVersion(termsVersion == null ? legalProperties.getTermsVersion() : termsVersion)
                .privacyPolicyVersion(privacyPolicyVersion == null
                        ? legalProperties.getPrivacyPolicyVersion() : privacyPolicyVersion)
                .build();
        user.setDefaultLocation(resolveDefaultLocation(defaultLocationId));
        if (customerCompanyId != null) {
            user.setCustomerCompany(customerCompanyService.validateRegistration(
                    user.getDefaultLocation().getId(), customerCompanyId));
        }
        user = userRepository.save(user);
        if (user.getDefaultLocation() != null) {
            userLocationAccessRepository.save(UserLocationAccess.builder()
                    .user(user).location(user.getDefaultLocation()).active(true)
                    .role(effectiveRole(user)).build());
        }
        walletRepository.save(Wallet.builder().user(user).balance(BigDecimal.ZERO).build());
        byte[] tokenBytes = new byte[24];
        random.nextBytes(tokenBytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(tokenBytes);
        user.setToken(token);
        userRepository.save(user);
        cacheUser(user);
        LoginResponse response = new LoginResponse();
        response.setToken(token);
        response.setUser(toResponse(user));
        return response;
    }

    @Transactional
    public LoginResponse registerVerified(String phone, String name, String passwordHash,
                                          Long defaultLocationId, Long customerCompanyId,
                                          java.time.LocalDate dateOfBirth,
                                          java.time.LocalDate specialDate,
                                          String specialDateDescription,
                                          Boolean termsAccepted, Instant termsAcceptedAt,
                                          String termsVersion, String privacyPolicyVersion) {
        return registerVerified(phone, name, passwordHash, defaultLocationId, customerCompanyId,
                dateOfBirth, specialDate, "Other", specialDateDescription, termsAccepted,
                termsAcceptedAt, termsVersion, privacyPolicyVersion);
    }

    private void requireTermsAccepted(Boolean termsAccepted) {
        if (!Boolean.TRUE.equals(termsAccepted)) {
            throw new IllegalArgumentException("terms_acceptance_required");
        }
    }

    private String generateToken(User user) {
        byte[] b = new byte[24];
        random.nextBytes(b);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(b);
        user.setToken(token);
        userRepository.save(user);
        cacheUser(user);
        return token;
    }

    private com.broandbro.qrapp.entity.Location resolveDefaultLocation(Long requestedLocationId) {
        if (requestedLocationId != null) {
            return locationRepository.findById(requestedLocationId)
                    .filter(location -> Boolean.TRUE.equals(location.getActive()))
                    .orElseThrow(() -> new IllegalArgumentException("location_not_found"));
        }
        return locationRepository.findByCode("PRAGATI_NAGAR")
                .filter(location -> Boolean.TRUE.equals(location.getActive()))
                .orElseThrow(() -> new IllegalStateException("default_location_not_configured"));
    }

    public Optional<User> findByPhone(String phone) {
        return userRepository.findByPhone(phone);
    }

    public void invalidateToken(User user) {
        if (user != null && user.getToken() != null) {
            tokenCache.remove(user.getToken());
        }
    }

    public Optional<User> findByToken(String token) {
        // consult local cache first
        if (token == null) return Optional.empty();
        CachedUser cu = tokenCache.get(token);
        if (cu != null) {
            if (Duration.between(cu.ts, Instant.now()).compareTo(TOKEN_CACHE_TTL) < 0) {
                if (Boolean.TRUE.equals(cu.u.getActive())) {
                    // Location-admin revocation must not wait for the bearer cache TTL.
                    if (effectiveRole(cu.u) == UserRole.ADMIN) {
                        return userRepository.findByTokenAndActiveTrue(token);
                    }
                    return Optional.of(cu.u);
                }
                tokenCache.remove(token, cu);
            } else {
                tokenCache.remove(token, cu);
            }
        }
        Optional<User> user = userRepository.findByTokenAndActiveTrue(token);
        user.ifPresent(this::cacheUser);
        return user;
    }

    @Transactional
    public UserResponse updateProfile(String currentPhone, UpdateProfileRequest req) {
        User user = userRepository.findByPhone(currentPhone)
                .orElseThrow(() -> new IllegalArgumentException("user_not_found"));

        // Operator identity and location membership are administered separately.
        // This endpoint is retained exclusively for their own password change.
        if (user.getRole() == UserRole.OPERATOR_ADMIN || user.getRole() == UserRole.OPERATOR_STAFF) {
            if (req.getName() != null || req.getPhone() != null || req.getDateOfBirth() != null
                    || req.hasSpecialDateChange() || req.getDefaultLocationId() != null || req.getCustomerCompanyId() != null)
                throw new IllegalArgumentException("operator_profile_admin_managed");
            String password = req.getNewPassword();
            if (password == null || password.length() < 12 || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72)
                throw new IllegalArgumentException("strong_password_required");
            if (req.getCurrentPassword() == null || !passwordEncoder.matches(req.getCurrentPassword(), user.getPassword()))
                throw new IllegalArgumentException("invalid_current_password");
            user.setPassword(passwordEncoder.encode(password));
            user.setMustChangePassword(false);
            User saved = userRepository.save(user);
            cacheUser(saved);
            return toResponse(saved);
        }

        if (req.getName() != null) {
            String name = trimToNull(req.getName());
            if (!Objects.equals(user.getName(), name)) {
                user.setName(name);
            }
        }

        if (req.getPhone() != null) {
            String nextPhone = req.getPhone().trim();
            if (nextPhone.isEmpty()) {
                throw new IllegalArgumentException("phone_required");
            }
            if (!nextPhone.equals(user.getPhone())) {
                userRepository.findByPhone(nextPhone)
                        .filter(existing -> !existing.getId().equals(user.getId()))
                        .ifPresent(existing -> {
                            throw new IllegalArgumentException("phone_taken");
                        });
                user.setPhone(nextPhone);
            }
        }

        if (req.getDateOfBirth() != null) {
            if (req.getDateOfBirth().isAfter(java.time.LocalDate.now())) {
                throw new IllegalArgumentException("date_of_birth_in_future");
            }
            user.setDateOfBirth(req.getDateOfBirth());
        }

        if (req.hasSpecialDateChange()) {
            String type = SpecialDayTypes.typeOrNull(req.getSpecialDayType());
            String customLabel = SpecialDayTypes.customLabelOrNull(type, req.getSpecialDayCustomLabel());
            if (req.getSpecialDate() == null && type != null) {
                throw new IllegalArgumentException("special_date_required");
            }
            user.setSpecialDate(req.getSpecialDate());
            user.setSpecialDayType(type);
            user.setSpecialDayCustomLabel(customLabel);
        }

        if (req.getDefaultLocationId() != null || req.getCustomerCompanyId() != null) {
            com.broandbro.qrapp.entity.Location location = user.getDefaultLocation();
            if (req.getDefaultLocationId() != null) {
                if (effectiveRole(user) != UserRole.CUSTOMER) {
                    locationAccessService.requireLocationAccess(user, req.getDefaultLocationId());
                }
                location = resolveDefaultLocation(req.getDefaultLocationId());
                user.setDefaultLocation(location);
                if (userLocationAccessRepository.findByUserIdAndLocationId(user.getId(), location.getId()).isEmpty()) {
                    userLocationAccessRepository.save(UserLocationAccess.builder()
                            .user(user).location(location).active(true)
                            .role(effectiveRole(user)).build());
                }
            }
            if (req.getCustomerCompanyId() != null) {
                if (location == null) {
                    throw new IllegalArgumentException("location_required");
                }
                user.setCustomerCompany(customerCompanyService.validateRegistration(
                        location.getId(), req.getCustomerCompanyId()));
            } else if (req.getDefaultLocationId() != null && user.getCustomerCompany() != null) {
                user.setCustomerCompany(customerCompanyService.validateRegistration(
                        location.getId(), user.getCustomerCompany().getId()));
            }
        }

        if (effectiveRole(user) == UserRole.CUSTOMER && (user.getDefaultLocation() == null || user.getCustomerCompany() == null
                || !Boolean.TRUE.equals(user.getDefaultLocation().getActive()) || !Boolean.TRUE.equals(user.getCustomerCompany().getActive()))) {
            throw new IllegalArgumentException("workplace_setup_required");
        }
        String newPassword = trimToNull(req.getNewPassword());
        if (newPassword != null) {
            String currentPassword = trimToNull(req.getCurrentPassword());
            // They signed in with the emailed password a moment ago, so it isn't asked for again.
            boolean first = user.getFirstPasswordUntil() != null;
            if (!first && (currentPassword == null || !passwordEncoder.matches(currentPassword, user.getPassword()))) {
                throw new IllegalArgumentException("invalid_current_password");
            }
            if (first && (newPassword.length() < 10 || passwordEncoder.matches(newPassword, user.getPassword())
                    || newPassword.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72))
                throw new IllegalArgumentException("strong_password_required");
            user.setPassword(passwordEncoder.encode(newPassword));
            user.setMustChangePassword(false);
        }

        User saved = userRepository.save(user);
        cacheUser(saved);
        return toResponse(saved);
    }

    private void cacheUser(User user) {
        if (user != null && user.getToken() != null && !user.getToken().isBlank()) {
            tokenCache.put(user.getToken(), new CachedUser(user));
        }
    }

    private String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    public UserResponse toResponse(User u) {
        UserResponse r = new UserResponse();
        r.setId(u.getId());
        r.setPhone(u.getPhone());
        r.setName(u.getName());
        r.setDateOfBirth(u.getDateOfBirth());
        r.setSpecialDate(u.getSpecialDate());
        r.setSpecialDayType(u.getSpecialDayType());
        r.setSpecialDayCustomLabel(u.getSpecialDayCustomLabel());
        r.setActive(u.getActive());
        r.setIsAdmin(u.getIsAdmin());
        r.setIsSuperUser(u.getIsSuperUser());
        r.setMustChangePassword(requiresPasswordChange(u));
        r.setRole(effectiveRole(u).name());
        r.setDefaultLocation(u.getDefaultLocation() == null ? null :
                com.broandbro.qrapp.dto.LocationResponse.from(u.getDefaultLocation()));
        r.setCustomerCompany(u.getCustomerCompany() == null ? null :
                com.broandbro.qrapp.dto.CustomerCompanyResponse.from(u.getCustomerCompany()));
        return r;
    }

    private UserRole effectiveRole(User u) {
        if (u.getRole() != null) return u.getRole();
        if (Boolean.TRUE.equals(u.getIsSuperUser())) return UserRole.SUPER_ADMIN;
        if (Boolean.TRUE.equals(u.getIsAdmin())) return UserRole.ADMIN;
        return UserRole.CUSTOMER;
    }

    private boolean isSuperAdmin(User u) {
        return u != null && (effectiveRole(u) == UserRole.SUPER_ADMIN
                || Boolean.TRUE.equals(u.getIsSuperUser()));
    }

    private boolean doesNotRequireFirstLoginPasswordChange(User u) {
        if (isSuperAdmin(u)) return true;
        UserRole role = effectiveRole(u);
        return role == UserRole.PARTNER_ADMIN || role == UserRole.PARTNER_USER;
    }

    private boolean requiresPasswordChange(User u) {
        return u.getFirstPasswordUntil() != null || !doesNotRequireFirstLoginPasswordChange(u)
                && Boolean.TRUE.equals(u.getMustChangePassword());
    }
}
