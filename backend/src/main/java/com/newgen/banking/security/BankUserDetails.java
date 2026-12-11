package com.newgen.banking.security;

import com.newgen.banking.entity.BankUser;
import com.newgen.banking.entity.UserRole;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;

/**
 * Spring Security {@link UserDetails} backed by a persistent {@link BankUser}.
 */
public class BankUserDetails implements UserDetails {

    private final Long id;
    private final String username;
    private final String fullName;
    private final String email;
    private final String passwordHash;
    private final UserRole role;
    private final Long customerId;
    private final boolean enabled;
    private final boolean emailVerified;
    private final long tokenVersion;
    private final Collection<? extends GrantedAuthority> authorities;

    public BankUserDetails(BankUser user) {
        this.id = user.getId();
        this.username = user.getUsername();
        this.fullName = user.getFullName();
        this.email = user.getEmail();
        this.passwordHash = user.getPasswordHash();
        this.role = user.getRole();
        this.customerId = user.getCustomer() != null ? user.getCustomer().getId() : null;
        this.enabled = user.isEnabled();
        this.emailVerified = user.isEmailVerified();
        this.tokenVersion = user.getTokenVersion();
        this.authorities = List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name()));
    }

    public Long getId() {
        return id;
    }

    public String getFullName() {
        return fullName;
    }

    public String getEmail() {
        return email;
    }

    public UserRole getRole() {
        return role;
    }

    public Long getCustomerId() {
        return customerId;
    }

    public long getTokenVersion() {
        return tokenVersion;
    }

    public boolean isEmailVerified() {
        return emailVerified;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return authorities;
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public String getUsername() {
        return username;
    }

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isAccountNonLocked() {
        return enabled;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return enabled;
    }
}
