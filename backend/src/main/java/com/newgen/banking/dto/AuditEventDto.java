package com.newgen.banking.dto;

import com.newgen.banking.entity.TransactionAudit;
import com.newgen.banking.entity.TransactionStatus;

import java.time.LocalDateTime;

/**
 * Execution audit entry associated with a banking transaction.
 */
public record AuditEventDto(
        Long id,
        LocalDateTime eventTimestamp,
        String threadName,
        long durationMs,
        TransactionStatus eventStatus,
        String eventDetails
) {
    public static AuditEventDto from(TransactionAudit audit) {
        return new AuditEventDto(
                audit.getId(),
                audit.getEventTimestamp(),
                audit.getThreadName(),
                audit.getDurationMs(),
                audit.getEventStatus(),
                audit.getEventDetails()
        );
    }
}
