package com.newgen.banking.security;

import com.newgen.banking.entity.UserRole;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Stateless JWT bearer filter validating token signature, expiration, account enabled state,
 * and {@code tokenVersion} match against PostgreSQL to enforce server-side logout revocation.
 */
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);
    public static final String AUTH_ERROR_ATTR = "bankcore.auth.error";

    private final JwtService jwtService;
    private final BankUserDetailsService userDetailsService;

    public JwtAuthenticationFilter(
            JwtService jwtService,
            BankUserDetailsService userDetailsService) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = header.substring(7).trim();
        if (token.isEmpty()) {
            request.setAttribute(AUTH_ERROR_ATTR, "Bearer token is empty");
            filterChain.doFilter(request, response);
            return;
        }

        try {
            Claims claims = jwtService.parseAndValidate(token);
            String username = jwtService.extractUsername(claims);
            Long tokenVersion = jwtService.extractTokenVersion(claims);

            if (username == null || username.isBlank()) {
                request.setAttribute(AUTH_ERROR_ATTR, "Invalid authentication token");
                SecurityContextHolder.clearContext();
                filterChain.doFilter(request, response);
                return;
            }

            if (SecurityContextHolder.getContext().getAuthentication() == null) {
                BankUserDetails userDetails =
                        (BankUserDetails) userDetailsService.loadUserByUsername(username);

                if (!userDetails.isEnabled()) {
                    request.setAttribute(AUTH_ERROR_ATTR, "User account is disabled");
                    SecurityContextHolder.clearContext();
                    filterChain.doFilter(request, response);
                    return;
                }

                if (userDetails.getRole() == UserRole.CUSTOMER && !userDetails.isEmailVerified()) {
                    request.setAttribute(AUTH_ERROR_ATTR, "Customer email address is not verified");
                    SecurityContextHolder.clearContext();
                    filterChain.doFilter(request, response);
                    return;
                }

                if (tokenVersion == null || tokenVersion.longValue() != userDetails.getTokenVersion()) {
                    request.setAttribute(AUTH_ERROR_ATTR, "Session has been logged out or invalidated");
                    SecurityContextHolder.clearContext();
                    filterChain.doFilter(request, response);
                    return;
                }

                UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                        userDetails,
                        null,
                        userDetails.getAuthorities()
                );
                auth.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                SecurityContextHolder.getContext().setAuthentication(auth);
            }
        } catch (ExpiredJwtException ex) {
            log.debug("Expired JWT on path={}", request.getRequestURI());
            request.setAttribute(AUTH_ERROR_ATTR, "Session token has expired");
            SecurityContextHolder.clearContext();
        } catch (JwtException | UsernameNotFoundException | IllegalArgumentException ex) {
            log.debug("Rejected invalid JWT on path={}: {}", request.getRequestURI(), ex.getMessage());
            request.setAttribute(AUTH_ERROR_ATTR, "Invalid authentication token");
            SecurityContextHolder.clearContext();
        }

        filterChain.doFilter(request, response);
    }
}
