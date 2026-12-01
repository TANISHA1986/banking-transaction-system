package com.newgen.banking.exception;

/**
 * Thrown when a banking transaction request violates business or domain input rules
 * such as non-positive amounts, excessive decimal precision, identical transfer accounts,
 * invalid account identifiers, or malformed transaction IDs.
 *
 * <p>Extends {@link IllegalArgumentException} to preserve backward compatibility with callers
 * and tests expecting standard argument-validation semantics.</p>
 */
public class InvalidTransactionException extends IllegalArgumentException {

    public InvalidTransactionException(String message) {
        super(message);
    }

    public InvalidTransactionException(String message, Throwable cause) {
        super(message, cause);
    }
}
