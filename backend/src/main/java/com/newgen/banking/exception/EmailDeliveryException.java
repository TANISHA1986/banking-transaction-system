package com.newgen.banking.exception;

/**
 * Thrown when an outbound verification email cannot be dispatched due to SMTP configuration or delivery failure.
 */
public class EmailDeliveryException extends RuntimeException {

    public EmailDeliveryException(String message) {
        super(message);
    }
}
