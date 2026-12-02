package com.newgen.banking.security;

import com.newgen.banking.entity.BankUser;
import com.newgen.banking.repository.BankUserRepository;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Loads persistent BankCore users from PostgreSQL for authentication and JWT verification.
 */
@Service
public class BankUserDetailsService implements UserDetailsService {

    private final BankUserRepository bankUserRepository;

    public BankUserDetailsService(BankUserRepository bankUserRepository) {
        this.bankUserRepository = bankUserRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        if (username == null || username.isBlank()) {
            throw new UsernameNotFoundException("Username is required");
        }
        BankUser user = bankUserRepository.findByUsernameIgnoreCase(username.trim())
                .orElseThrow(() -> new UsernameNotFoundException("Invalid credentials"));
        return new BankUserDetails(user);
    }
}
