package com.newgen.banking.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.stereotype.Component;

import java.io.IOException;

/**
 * Produces structured HTTP 401 Unauthorized JSON responses matching {@code ApiErrorResponse}.
 */
@Component
public class SecurityAuthenticationEntryPoint implements AuthenticationEntryPoint {

    @Override
    public void commence(
            HttpServletRequest request,
            HttpServletResponse response,
            AuthenticationException authException) throws IOException {
        Object attrMessage = request.getAttribute(JwtAuthenticationFilter.AUTH_ERROR_ATTR);
        String message = (attrMessage instanceof String s && !s.isBlank())
                ? s
                : "Authentication is required to access this resource";

        SecurityErrorResponseWriter.write(request, response, HttpStatus.UNAUTHORIZED, message);
    }
}
