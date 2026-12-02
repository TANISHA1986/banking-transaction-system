package com.newgen.banking.controller;

import com.newgen.banking.dto.CreateUserRequest;
import com.newgen.banking.dto.UserStatusUpdateRequest;
import com.newgen.banking.dto.UserSummaryDto;
import com.newgen.banking.service.AdminUserService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Administrative endpoints restricted strictly to {@code ADMIN} users for managing
 * operator and administrator accounts.
 */
@RestController
@RequestMapping("/api/admin/users")
@PreAuthorize("hasRole('ADMIN')")
public class AdminUserController {

    private final AdminUserService adminUserService;

    public AdminUserController(AdminUserService adminUserService) {
        this.adminUserService = adminUserService;
    }

    @GetMapping
    public ResponseEntity<List<UserSummaryDto>> listUsers() {
        return ResponseEntity.ok(adminUserService.listUsers());
    }

    @PostMapping
    public ResponseEntity<UserSummaryDto> createUser(
            @Valid @RequestBody CreateUserRequest request,
            Authentication authentication) {
        UserSummaryDto created = adminUserService.createUser(
                request, authentication != null ? authentication.getName() : "system");
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<UserSummaryDto> updateUserStatus(
            @PathVariable Long id,
            @Valid @RequestBody UserStatusUpdateRequest request,
            Authentication authentication) {
        return ResponseEntity.ok(adminUserService.updateUserStatus(
                id,
                request.enabled(),
                authentication != null ? authentication.getName() : "system"));
    }
}
