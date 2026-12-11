package com.newgen.banking.service;

import com.newgen.banking.config.MailProperties;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.NotificationStatus;
import com.newgen.banking.service.BankCoreEmailTemplates.EmailContent;
import com.newgen.banking.validation.BankEmailValidator;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailAuthenticationException;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Properties;
import java.util.regex.Pattern;

/**
 * Sends HTML + plain-text SMTP emails for customer email verification OTPs and account opening
 * approval/rejection notifications. Validates SMTP settings prior to dispatch and captures failures
 * gracefully with sanitized diagnostics so credentials, OTPs, and full email addresses are never leaked.
 */
@Service
public class AccountOpeningEmailService {

    private static final Logger log = LoggerFactory.getLogger(AccountOpeningEmailService.class);
    private static final Pattern SPACED_GMAIL_APP_PASSWORD =
            Pattern.compile("^[A-Za-z0-9]{4}(?:\\s+[A-Za-z0-9]{4}){3}$");

    public static final String APPROVAL_SUBJECT = "Your BankCore Account Opening Request Has Been Approved";
    public static final String REJECTION_SUBJECT = "Your BankCore Account Opening Request Has Been Rejected";
    public static final String OTP_SUBJECT = "Your BankCore Email Verification Code";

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

    public NotificationResult sendVerificationOtpEmail(
            String recipientEmail,
            String otp,
            long expiryMinutes) {
        EmailContent content = BankCoreEmailTemplates.buildVerificationOtpEmail(otp, expiryMinutes);
        return deliverHtmlEmail(recipientEmail, OTP_SUBJECT, content, "SIGNUP_OTP", "VERIFY_EMAIL");
    }

    public NotificationResult sendApprovalEmail(
            String customerEmail,
            String customerName,
            String requestId,
            String accountNumber,
            AccountType accountType,
            LocalDateTime approvalDate) {
        EmailContent content = BankCoreEmailTemplates.buildApprovalEmail(
                customerName, requestId, accountNumber, accountType, approvalDate);
        return deliverHtmlEmail(customerEmail, APPROVAL_SUBJECT, content, requestId, "APPROVED");
    }

    public NotificationResult sendRejectionEmail(
            String customerEmail,
            String customerName,
            String requestId,
            String rejectionReason,
            LocalDateTime rejectionDate) {
        EmailContent content = BankCoreEmailTemplates.buildRejectionEmail(
                customerName, requestId, rejectionReason, rejectionDate);
        return deliverHtmlEmail(customerEmail, REJECTION_SUBJECT, content, requestId, "REJECTED");
    }

    private NotificationResult deliverHtmlEmail(
            String recipientEmail,
            String subject,
            EmailContent content,
            String referenceId,
            String decision) {

        if (!mailProperties.isEnabled()) {
            log.warn("op=SMTP_EMAIL referenceId={} decision={} delivery=FAILED reason=MAIL_DISABLED",
                    referenceId, decision);
            return NotificationResult.failed("Email notifications are disabled in application configuration");
        }

        if (recipientEmail == null || recipientEmail.isBlank()) {
            log.warn("op=SMTP_EMAIL referenceId={} decision={} delivery=FAILED reason=MISSING_RECIPIENT",
                    referenceId, decision);
            return NotificationResult.failed("Customer email address is missing");
        }

        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender == null) {
            log.warn("op=SMTP_EMAIL referenceId={} decision={} delivery=FAILED reason=SMTP_UNCONFIGURED",
                    referenceId, decision);
            return NotificationResult.failed(
                    "SMTP mail server is not configured (set MAIL_HOST, MAIL_PORT, MAIL_USERNAME, MAIL_PASSWORD)");
        }

        String host = "custom-mail-sender";
        int port = 0;
        boolean smtpAuth = true;
        boolean starttls = true;
        String effectiveSenderUsername = configuredUsername;

        if (mailSender instanceof JavaMailSenderImpl impl) {
            NotificationResult configFailure = prepareAndValidateJavaMailSender(impl, referenceId, decision);
            if (configFailure != null) {
                return configFailure;
            }
            host = impl.getHost();
            port = impl.getPort();
            Properties props = impl.getJavaMailProperties();
            smtpAuth = Boolean.parseBoolean(props.getProperty("mail.smtp.auth", "true"));
            starttls = Boolean.parseBoolean(props.getProperty("mail.smtp.starttls.enable", "true"));
            if (impl.getUsername() != null && !impl.getUsername().isBlank()) {
                effectiveSenderUsername = impl.getUsername();
            }
        }

        String fromAddress = resolveFromAddress(effectiveSenderUsername);
        if (host.toLowerCase(Locale.ROOT).contains("gmail.com")
                && effectiveSenderUsername != null
                && !effectiveSenderUsername.isBlank()
                && !fromAddress.equalsIgnoreCase(effectiveSenderUsername.trim())) {
            log.warn("op=SMTP_EMAIL referenceId={} decision={} host={} warning=GMAIL_FROM_MISMATCH",
                    referenceId, decision, host);
        }

        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            if (mimeMessage == null) {
                log.warn("op=SMTP_EMAIL referenceId={} decision={} delivery=FAILED reason=NULL_MIME_MESSAGE",
                        referenceId, decision);
                return NotificationResult.failed("Mail composer is unavailable");
            }
            MimeMessageHelper helper = new MimeMessageHelper(
                    mimeMessage, true, StandardCharsets.UTF_8.name());
            helper.setFrom(fromAddress);
            helper.setTo(recipientEmail.trim());
            helper.setSubject(subject);
            helper.setText(content.plainText(), content.html());
            mailSender.send(mimeMessage);

            LocalDateTime now = LocalDateTime.now();
            log.info("op=SMTP_EMAIL referenceId={} decision={} host={} port={} recipient={} delivery=SENT",
                    referenceId, decision, host, port, BankEmailValidator.maskEmail(recipientEmail));
            return NotificationResult.sent(now);
        } catch (MailAuthenticationException ex) {
            String hint = classifyAuthFailureHint(host, ex);
            log.warn("op=SMTP_EMAIL referenceId={} decision={} host={} port={} auth={} starttls={} delivery=FAILED reason=SMTP_AUTH_REJECTED exceptionType=MailAuthenticationException rootCause={} hint={}",
                    referenceId, decision, host, port, smtpAuth, starttls, extractRootCauseClass(ex), hint);
            return NotificationResult.failed(hint);
        } catch (MailSendException | MessagingException ex) {
            String rootCause = extractRootCauseClass(ex);
            String summary = classifyTransportFailureSummary(ex);
            log.warn("op=SMTP_EMAIL referenceId={} decision={} host={} port={} auth={} starttls={} delivery=FAILED reason=SMTP_TRANSPORT_ERROR exceptionType={} rootCause={}",
                    referenceId, decision, host, port, smtpAuth, starttls, ex.getClass().getSimpleName(), rootCause);
            return NotificationResult.failed(summary);
        } catch (RuntimeException ex) {
            log.warn("op=SMTP_EMAIL referenceId={} decision={} host={} port={} delivery=FAILED exceptionType={} rootCause={}",
                    referenceId, decision, host, port, ex.getClass().getSimpleName(), extractRootCauseClass(ex));
            return NotificationResult.failed("Email delivery failed temporarily; retry available");
        }
    }

    private NotificationResult prepareAndValidateJavaMailSender(
            JavaMailSenderImpl impl,
            String referenceId,
            String decision) {
        String host = impl.getHost() != null ? impl.getHost().trim() : "";
        if (host.isEmpty()) {
            log.warn("op=SMTP_EMAIL referenceId={} decision={} delivery=FAILED reason=SMTP_HOST_MISSING",
                    referenceId, decision);
            return NotificationResult.failed(
                    "SMTP host is not configured (set MAIL_HOST environment variable, e.g., smtp.gmail.com)");
        }
        impl.setHost(host);

        Properties props = impl.getJavaMailProperties();
        boolean authRequired = Boolean.parseBoolean(props.getProperty("mail.smtp.auth", "true"));

        String username = impl.getUsername() != null ? impl.getUsername().trim() : "";
        String password = impl.getPassword() != null ? impl.getPassword() : "";

        if (host.toLowerCase(Locale.ROOT).contains("gmail.com")) {
            // Google displays 16-character App Passwords in 4-character space-separated groups.
            String trimmedPwd = password.trim();
            if (SPACED_GMAIL_APP_PASSWORD.matcher(trimmedPwd).matches()) {
                password = trimmedPwd.replaceAll("\\s+", "");
                impl.setPassword(password);
            }
            if (!props.containsKey("mail.smtp.starttls.enable")) {
                props.setProperty("mail.smtp.starttls.enable", "true");
            }
            if (!props.containsKey("mail.smtp.starttls.required")) {
                props.setProperty("mail.smtp.starttls.required", "true");
            }
        }

        if (!username.isEmpty()) {
            impl.setUsername(username);
        }

        if (authRequired && (username.isEmpty() || password.isBlank())) {
            log.warn("op=SMTP_EMAIL referenceId={} decision={} host={} port={} delivery=FAILED reason=SMTP_CREDENTIALS_MISSING",
                    referenceId, decision, host, impl.getPort());
            return NotificationResult.failed(
                    "SMTP credentials are missing (set MAIL_USERNAME and MAIL_PASSWORD environment variables)");
        }
        return null;
    }

    private String resolveFromAddress(String fallbackUsername) {
        if (mailProperties.getFrom() != null && !mailProperties.getFrom().isBlank()) {
            return mailProperties.getFrom().trim();
        }
        if (fallbackUsername != null && !fallbackUsername.isBlank()) {
            return fallbackUsername.trim();
        }
        return "no-reply@bankcore.local";
    }

    private static String classifyAuthFailureHint(String host, MailAuthenticationException ex) {
        String raw = ex.getMessage() != null ? ex.getMessage().toLowerCase(Locale.ROOT) : "";
        if (host != null && host.toLowerCase(Locale.ROOT).contains("gmail.com")) {
            if (raw.contains("535") || raw.contains("5.7.8") || raw.contains("application-specific password")) {
                return "Gmail SMTP authentication rejected (verify 2-Step Verification and a valid 16-character Gmail App Password in MAIL_PASSWORD)";
            }
            return "Gmail SMTP authentication failed (verify MAIL_USERNAME and Gmail App Password in MAIL_PASSWORD)";
        }
        return "SMTP authentication failed; verify MAIL_USERNAME and MAIL_PASSWORD";
    }

    private static String classifyTransportFailureSummary(Exception ex) {
        Throwable cursor = ex;
        while (cursor != null) {
            String name = cursor.getClass().getSimpleName();
            if (name.contains("UnknownHostException")) {
                return "SMTP host could not be resolved; verify MAIL_HOST";
            }
            if (name.contains("SocketTimeoutException")) {
                return "SMTP server connection timed out; verify MAIL_HOST, MAIL_PORT, and firewall rules";
            }
            if (name.contains("ConnectException")) {
                return "Unable to connect to SMTP server; verify MAIL_HOST and MAIL_PORT";
            }
            if (name.contains("SSL") || name.contains("CertPath") || name.contains("TLS")) {
                return "SMTP TLS/STARTTLS handshake failed; verify MAIL_PORT (587) and STARTTLS settings";
            }
            cursor = cursor.getCause();
        }
        return "Email delivery failed due to SMTP server or transport error";
    }

    private static String extractRootCauseClass(Throwable ex) {
        Throwable cursor = ex;
        while (cursor.getCause() != null && cursor.getCause() != cursor) {
            cursor = cursor.getCause();
        }
        return cursor.getClass().getSimpleName();
    }

    private static String truncate(String value, int maxLen) {
        if (value == null) {
            return null;
        }
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }
}
