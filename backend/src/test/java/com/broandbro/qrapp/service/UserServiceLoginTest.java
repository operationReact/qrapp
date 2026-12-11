package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.UserRole;
import static org.junit.jupiter.api.Assertions.*;
import com.broandbro.qrapp.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;

import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserServiceLoginTest {
    @Mock UserRepository userRepository;
    @Mock PasswordEncoder passwordEncoder;

    @InjectMocks UserService service;

    @Test
    void validSuperAdminCannotSignInToPartnerOrVendorAndNoSessionIsIssued() {
        User user = User.builder().id(7L).phone("9000000001").password("hash")
                .role(UserRole.SUPER_ADMIN).active(true).token("existing").build();
        when(userRepository.findByPhone("+919000000001")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9000000001")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("secret", "hash")).thenReturn(true);
        for (String portal : java.util.List.of("customer", "partner", "vendor")) {
            var ex = assertThrows(UserService.PortalLoginException.class,
                    () -> service.login("9000000001", "secret", portal));
            assertEquals("portal_access_denied", ex.getMessage());
        }
        assertEquals("existing", user.getToken());
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void everyStaffRoleRequiresOperatorPortalIncludingLegacyRequests() {
        User user = User.builder().id(7L).phone("9000000001").password("hash")
                .active(true).token("existing").build();
        when(userRepository.findByPhone("+919000000001")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9000000001")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("secret", "hash")).thenReturn(true);
        for (UserRole role : java.util.List.of(UserRole.SUPER_ADMIN, UserRole.ADMIN,
                UserRole.MANAGER, UserRole.KITCHEN_STAFF, UserRole.OPERATOR_ADMIN, UserRole.OPERATOR_STAFF)) {
            user.setRole(role);
            String before = user.getToken();
            for (String portal : java.util.List.of("customer", "partner", "vendor")) {
                var denied = assertThrows(UserService.PortalLoginException.class,
                        () -> service.login("9000000001", "secret", portal));
                assertEquals("portal_access_denied", denied.getMessage());
            }
            var legacy = assertThrows(UserService.PortalLoginException.class,
                    () -> service.login("9000000001", "secret"));
            assertEquals("portal_access_denied", legacy.getMessage());
            assertEquals(before, user.getToken());
            var response = service.login("9000000001", "secret", "operator");
            assertNotNull(response.getToken());
            assertNotEquals(before, response.getToken());
            assertEquals(role.name(), response.getUser().getRole());
        }
    }

    @Test
    void customerCannotSignInToOperatorPortal() {
        User user = User.builder().id(7L).phone("9000000001").password("hash")
                .role(UserRole.CUSTOMER).active(true).build();
        when(userRepository.findByPhone("+919000000001")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9000000001")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("secret", "hash")).thenReturn(true);
        var denied = assertThrows(UserService.PortalLoginException.class,
                () -> service.login("9000000001", "secret", "operator"));
        assertEquals("portal_access_denied", denied.getMessage());
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void wrongPasswordDoesNotRevealRoleOrInactiveAccount() {
        User user = User.builder().phone("9000000001").password("hash")
                .role(UserRole.SUPER_ADMIN).active(false).build();
        when(userRepository.findByPhone("+919000000001")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9000000001")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong", "hash")).thenReturn(false);
        var ex = assertThrows(UserService.PortalLoginException.class,
                () -> service.login("9000000001", "wrong", "partner"));
        assertEquals("invalid_credentials", ex.getMessage());
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void validPasswordForInactiveAccountReturnsInactive() {
        User user = User.builder().phone("+919000000001").password("hash")
                .role(UserRole.PARTNER_USER).active(false).build();
        when(userRepository.findByPhone("+919000000001")).thenReturn(Optional.of(user));
        when(userRepository.findByPhone("9000000001")).thenReturn(Optional.empty());
        when(passwordEncoder.matches("secret", "hash")).thenReturn(true);
        var ex = assertThrows(UserService.PortalLoginException.class,
                () -> service.login("9000000001", "secret", "partner"));
        assertEquals("account_inactive", ex.getMessage());
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void unknownPhoneReturnsGenericCredentialError() {
        when(userRepository.findByPhone("+919000000001")).thenReturn(Optional.empty());
        when(userRepository.findByPhone("9000000001")).thenReturn(Optional.empty());
        var ex = assertThrows(UserService.PortalLoginException.class,
                () -> service.login("9000000001", "secret", "partner"));
        assertEquals("invalid_credentials", ex.getMessage());
        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void inactiveAccountCannotLogInEvenWithCorrectPassword() {
        User user = User.builder()
                .id(7L)
                .phone("deleted-user-7")
                .password("$2a$hash")
                .active(false)
                .build();
        when(userRepository.findByPhone("deleted-user-7")).thenReturn(Optional.of(user));

        assertNull(service.login("deleted-user-7", "secret"));
        verify(userRepository, never()).save(any(User.class));
    }
}
