package com.newgen.banking.service;

import com.newgen.banking.config.MailProperties;
import com.newgen.banking.entity.AccountOpeningRequestStatus;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.NotificationStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Sends SMTP decision emails upon approval or rejection of customer account opening requests.
 * Failures are captured gracefully so account approval/rejection workflows remain atomic and recoverable.
 */
@Service
public class AccountOpeningEmailService {

    private static final Logger log = LoggerFactory.getLogger(AccountOpeningEmailService.class);
    private static final DateTimeFormatter EMAIL_DATE_FORMAT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    public static final String APPROVAL_SUBJECT = "Your BankCore Account Opening Request Has Been Approved";
    public static final String REJECTION_SUBJECT = "Your BankCore Account Opening Request Has Been Rejected";

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final MailProperties mailProperties;
    private final String configuredUsername;

    public AccountOpeningEmailService(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            MailProperties mailProperties,
            @Value("${spring.mail.username:}") String configuredUsername) {
        this.mailSenderProvider = mailSenderProvider;
        this.mailProperties = mailProperties;
        this.configuredUsername = configuredUsername;
    }

    public record NotificationResult(
            NotificationStatus status,
            String errorSummary,
            LocalDateTime sentAt
    ) {
        public static NotificationResult sent(LocalDateTime sentAt) {
            return new NotificationResult(NotificationStatus.SENT, null, sentAt);
        }

        public static NotificationResult failed(String errorSummary) {
            return new NotificationResult(NotificationStatus.FAILED, truncate(errorSummary, 500), null);
        }
    }

    public NotificationResult sendApprovalEmail(
            String customerEmail,
            String customerName,
            String requestId,
            String accountNumber,
            AccountType accountType,
            LocalDateTime approvalDate) {

        String body = """
                Dear %s,

                Congratulations! Your BankCore bank account opening request has been reviewed and approved.

                Request Summary:
                - Request ID      : %s
                - Approval Status : %s
                - Account Number  : %s
                - Account Type    : %s
                - Approval Date   : %s

                Your new account is now ACTIVE and available in your BankCore Customer Portal for deposits, withdrawals, and fund transfers.

                Thank you for banking with BankCore Enterprise Banking.

                Regards,
                BankCore Operations & Onboarding Team
                """.formatted(
                safeName(customerName),
                requestId,
                AccountOpeningRequestStatus.APPROVED.name(),
                accountNumber,
                accountType != null ? accountType.name() : "-",
                formatDate(approvalDate)
        );

        return deliverEmail(customerEmail, APPROVAL_SUBJECT, body, requestId, "APPROVED");
    }

    public NotificationResult sendRejectionEmail(
            String customerEmail,
            String customerName,
            String requestId,
            String rejectionReason,
            LocalDateTime rejectionDate) {

        String body = """
                Dear %s,

                Thank you for submitting your bank account opening request with BankCore. After careful review by an administrator, your request was rejected.

                Decision Details:
                - Request ID       : %s
                - Request Status   : %s
                - Rejection Reason : %s
                - Rejection Date   : %s

                No bank account has been opened for this request. If you have questions or wish to provide updated information, please review the rejection reason in your Customer Portal and contact BankCore Support before submitting a new request.

                Regards,
                BankCore Operations & Onboarding Team
                """.formatted(
                safeName(customerName),
                requestId,
                AccountOpeningRequestStatus.REJECTED.name(),
                rejectionReason != null && !rejectionReason.isBlank() ? rejectionReason : "Not specified",
                formatDate(rejectionDate)
        );

        return deliverEmail(customerEmail, REJECTION_SUBJECT, body, requestId, "REJECTED");
    }

    private NotificationResult deliverEmail(
            String recipientEmail,
            String subject,
            String body,
            String requestId,
            String decision) {

        if (!mailProperties.isEnabled()) {
            log.warn("op=ACCOUNT_REQUEST_EMAIL requestId={} decision={} delivery=FAILED reason=MAIL_DISABLED",
                    requestId, decision);
            return NotificationResult.failed("Email notifications are disabled in application configuration");
        }

        if (recipientEmail == null || recipientEmail.isBlank()) {
            log.warn("op=ACCOUNT_REQUEST_EMAIL requestId={} decision={} delivery=FAILED reason=MISSING_RECIPIENT",
                    requestId, decision);
            return NotificationResult.failed("Customer email address is missing");
        }

        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender == null) {
            log.warn("op=ACCOUNT_REQUEST_EMAIL requestId={} decision={} delivery=FAILED reason=SMTP_UNCONFIGURED",
                    requestId, decision);
            return NotificationResult.failed("SMTP mail server is not configured (MAIL_HOST / credentials unavailable)");
        }

        try {
            SimpleMailMessage message = new SimpleMailMessage();
            message.setFrom(resolveFromAddress());
            message.setTo(recipientEmail.trim());
            message.setSubject(subject);
            message.setText(body);
            mailSender.send(message);

            LocalDateTime now = LocalDateTime.now();
            log.info("op=ACCOUNT_REQUEST_EMAIL requestId={} decision={} delivery=SENT", requestId, decision);
            return NotificationResult.sent(now);
        } catch (RuntimeException ex) {
            String reason = ex.getClass().getSimpleName() + (ex.getMessage() != null ? ": " + ex.getMessage() : "");
            log.warn("op=ACCOUNT_REQUEST_EMAIL requestId={} decision={} delivery=FAILED exceptionType={}",
                    requestId, decision, ex.getClass().getSimpleName());
            return NotificationResult.failed(reason);
        }
    }

    private String resolveFromAddress() {
        if (mailProperties.getFrom() != null && !mailProperties.getFrom().isBlank()) {
            return mailProperties.getFrom().trim();
        }
        if (configuredUsername != null && !configuredUsername.isBlank()) {
            return configuredUsername.trim();
        }
        return "no-reply@bankcore.local";
    }

    private static String safeName(String name) {
        return name != null && !name.isBlank() ? name.trim() : "Valued Customer";
    }

    private static String formatDate(LocalDateTime ts) {
        return ts != null ? ts.format(EMAIL_DATE_FORMAT) : LocalDateTime.now().format(EMAIL_DATE_FORMAT);
    }

    private static String truncate(String value, int maxLen) {
        if (value == null) {
            return null;
        }
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }
}
