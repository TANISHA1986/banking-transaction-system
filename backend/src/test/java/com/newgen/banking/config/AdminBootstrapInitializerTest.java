package com.newgen.banking.config;

import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.UserRole;
import com.newgen.banking.repository.BankUserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminBootstrapInitializerTest {

    @Mock
    private BankUserRepository bankUserRepository;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder();

    @Test
    void run_ShouldCreateInitialAdminWithBcryptHash_WhenEnvConfiguredAndNoAdminExists() {
        SecurityProperties props = new SecurityProperties();
        props.getBootstrap().setAdminUsername("BankCore.Admin");
        props.getBootstrap().setAdminPassword("EvalPass#2026");
        props.getBootstrap().setAdminEmail("admin@bankcore.local");

        when(bankUserRepository.existsByRole(UserRole.ADMIN)).thenReturn(false);
        when(bankUserRepository.existsByUsernameIgnoreCase("bankcore.admin")).thenReturn(false);

        AdminBootstrapInitializer initializer =
                new AdminBootstrapInitializer(bankUserRepository, passwordEncoder, props);
        initializer.run(new DefaultApplicationArguments());

        ArgumentCaptor<BankUser> captor = ArgumentCaptor.forClass(BankUser.class);
        verify(bankUserRepository).save(captor.capture());

        BankUser saved = captor.getValue();
        assertEquals("bankcore.admin", saved.getUsername());
        assertEquals(UserRole.ADMIN, saved.getRole());
        assertTrue(saved.isEnabled());
        assertEquals(1L, saved.getTokenVersion());
        assertNotEquals("EvalPass#2026", saved.getPasswordHash());
        assertTrue(passwordEncoder.matches("EvalPass#2026", saved.getPasswordHash()));
    }

    @Test
    void run_ShouldSkipGracefully_WhenEnvCredentialsNotSet() {
        SecurityProperties props = new SecurityProperties();
        when(bankUserRepository.existsByRole(UserRole.ADMIN)).thenReturn(false);

        AdminBootstrapInitializer initializer =
                new AdminBootstrapInitializer(bankUserRepository, passwordEncoder, props);
        initializer.run(new DefaultApplicationArguments());

        verify(bankUserRepository, never()).save(any());
    }

    @Test
    void run_ShouldSkip_WhenAdminAlreadyExists() {
        SecurityProperties props = new SecurityProperties();
        props.getBootstrap().setAdminUsername("admin");
        props.getBootstrap().setAdminPassword("EvalPass#2026");
        when(bankUserRepository.existsByRole(UserRole.ADMIN)).thenReturn(true);

        AdminBootstrapInitializer initializer =
                new AdminBootstrapInitializer(bankUserRepository, passwordEncoder, props);
        initializer.run(new DefaultApplicationArguments());

        verify(bankUserRepository, never()).save(any());
    }

    @Test
    void run_ShouldRejectShortBootstrapPassword() {
        SecurityProperties props = new SecurityProperties();
        props.getBootstrap().setAdminUsername("admin");
        props.getBootstrap().setAdminPassword("short");
        when(bankUserRepository.existsByRole(UserRole.ADMIN)).thenReturn(false);

        AdminBootstrapInitializer initializer =
                new AdminBootstrapInitializer(bankUserRepository, passwordEncoder, props);

        assertThrows(IllegalStateException.class,
                () -> initializer.run(new DefaultApplicationArguments()));
    }
}
