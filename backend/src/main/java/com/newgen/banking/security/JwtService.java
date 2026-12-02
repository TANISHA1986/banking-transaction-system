package com.newgen.banking.security;

import com.newgen.banking.config.SecurityProperties;
import com.newgen.banking.entity.BankUser;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

/**
 * Issues and verifies HS256 JWT tokens carrying user identity, role, and tokenVersion
 * for server-side revocation support.
 */
@Service
public class JwtService {

    private final SecretKey signingKey;
    private final long expirationMs;

    public JwtService(SecurityProperties securityProperties, Environment environment) {
        SecurityProperties.Jwt jwtProps = securityProperties.getJwt();
        String configuredSecret = jwtProps.getSecret();
        this.expirationMs = jwtProps.getExpirationMs() > 0 ? jwtProps.getExpirationMs() : 3_600_000L;

        if (configuredSecret != null && !configuredSecret.isBlank()) {
            byte[] keyBytes = configuredSecret.getBytes(StandardCharsets.UTF_8);
            if (keyBytes.length < 32) {
                throw new IllegalStateException("JWT_SECRET must be at least 32 bytes long for HS256 signing");
            }
            this.signingKey = Keys.hmacShaKeyFor(keyBytes);
        } else if (environment != null && environment.acceptsProfiles(Profiles.of("test"))) {
            // Ephemeral in-memory key for isolated automated test profile when JWT_SECRET is unset
            this.signingKey = Jwts.SIG.HS256.key().build();
        } else {
            throw new IllegalStateException(
                    "JWT_SECRET environment variable must be configured with at least 32 characters");
        }
    }

    public String generateToken(BankUser user) {
        Instant now = Instant.now();
        Instant expiry = now.plusMillis(expirationMs);
        var builder = Jwts.builder()
                .id(UUID.randomUUID().toString())
                .subject(user.getUsername())
                .claim("uid", user.getId())
                .claim("role", user.getRole().name())
                .claim("tv", user.getTokenVersion())
                .issuedAt(Date.from(now))
                .expiration(Date.from(expiry));
        if (user.getCustomer() != null && user.getCustomer().getId() != null) {
            builder.claim("customerId", user.getCustomer().getId());
        }
        return builder
                .signWith(signingKey)
                .compact();
    }

    public Claims parseAndValidate(String token) {
        return Jwts.parser()
                .verifyWith(signingKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    public String extractUsername(Claims claims) {
        return claims.getSubject();
    }

    public Long extractTokenVersion(Claims claims) {
        Number raw = claims.get("tv", Number.class);
        return raw != null ? raw.longValue() : null;
    }

    public Long extractCustomerId(Claims claims) {
        Number raw = claims.get("customerId", Number.class);
        return raw != null ? raw.longValue() : null;
    }

    public Instant extractExpiration(String token) {
        return parseAndValidate(token).getExpiration().toInstant();
    }
}
