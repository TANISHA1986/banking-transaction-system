package com.newgen.banking.security;

import com.newgen.banking.config.SecurityProperties;
import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.UserRole;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class JwtServiceTest {

    @Test
    void generateAndValidate_ShouldRoundTripClaims_WhenTestProfileUsesEphemeralKey() {
        SecurityProperties props = new SecurityProperties();
        MockEnvironment testEnv = new MockEnvironment().withProperty("spring.profiles.active", "test");
        testEnv.setActiveProfiles("test");

        JwtService jwtService = new JwtService(props, testEnv);
        BankUser user = buildUser(10L, "admin.user", UserRole.ADMIN, 3L);

        String token = jwtService.generateToken(user);
        Claims claims = jwtService.parseAndValidate(token);

        assertEquals("admin.user", jwtService.extractUsername(claims));
        assertEquals(3L, jwtService.extractTokenVersion(claims));
        assertEquals("ADMIN", claims.get("role", String.class));
        assertNotNull(claims.getId());
    }

    @Test
    void parseAndValidate_ShouldRejectTamperedToken() {
        SecurityProperties props = new SecurityProperties();
        MockEnvironment testEnv = new MockEnvironment();
        testEnv.setActiveProfiles("test");

        JwtService jwtService = new JwtService(props, testEnv);
        String token = jwtService.generateToken(buildUser(1L, "op.user", UserRole.OPERATOR, 1L));
        String tampered = token.substring(0, token.length() - 4) + "abcd";

        assertThrows(JwtException.class, () -> jwtService.parseAndValidate(tampered));
    }

    @Test
    void parseAndValidate_ShouldRejectExpiredToken() throws InterruptedException {
        SecurityProperties props = new SecurityProperties();
        props.getJwt().setExpirationMs(10L);
        MockEnvironment testEnv = new MockEnvironment();
        testEnv.setActiveProfiles("test");

        JwtService jwtService = new JwtService(props, testEnv);
        String token = jwtService.generateToken(buildUser(1L, "op.user", UserRole.OPERATOR, 1L));
        Thread.sleep(25L);

        assertThrows(ExpiredJwtException.class, () -> jwtService.parseAndValidate(token));
    }

    @Test
    void constructor_ShouldFailFastOutsideTestProfile_WhenSecretMissingOrTooShort() {
        SecurityProperties emptyProps = new SecurityProperties();
        MockEnvironment prodEnv = new MockEnvironment();

        assertThrows(IllegalStateException.class, () -> new JwtService(emptyProps, prodEnv));

        SecurityProperties shortProps = new SecurityProperties();
        shortProps.getJwt().setSecret("too-short-secret");
        assertThrows(IllegalStateException.class, () -> new JwtService(shortProps, prodEnv));
    }

    private BankUser buildUser(Long id, String username, UserRole role, long tokenVersion) {
        BankUser user = new BankUser();
        user.setId(id);
        user.setUsername(username);
        user.setFullName("BankCore User");
        user.setEmail(username + "@bankcore.local");
        user.setRole(role);
        user.setEnabled(true);
        user.setEmailVerified(true);
        user.setTokenVersion(tokenVersion);
        return user;
    }
}
