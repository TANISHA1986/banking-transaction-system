package com.newgen.banking.entity;

/**
 * Delivery state for decision emails sent upon approval or rejection of an account opening request.
 */
public enum NotificationStatus {
    NOT_APPLICABLE,
    PENDING,
    SENT,
    FAILED
}
