package com.newgen.banking.service;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.newgen.banking.config.MailProperties;
import com.newgen.banking.dto.EmailOtpSendResponse;
import com.newgen.banking.dto.EmailOtpVerifyResponse;
import com.newgen.banking.dto.SendEmailOtpRequest;
import com.newgen.banking.dto.VerifyEmailOtpRequest;
import com.newgen.banking.entity.EmailVerification;
import com.newgen.banking.exception.DuplicateResourceException;
import com.newgen.banking.exception.EmailDeliveryException;
import com.newgen.banking.exception.InvalidTransactionException;
import com.newgen.banking.exception.RateLimitException;
import com.newgen.banking.repository.BankUserRepository;
import com.newgen.banking.repository.CustomerRepository;
import com.newgen.banking.repository.EmailVerificationRepository;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class EmailVerificationServiceTest {

    @Mock private EmailVerificationRepository emailVerificationRepository;
    @Mock private BankUserRepository bankUserRepository;
    @Mock private CustomerRepository customerRepository;
    @Mock private JavaMailSender javaMailSender;

    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder();
    private EmailVerificationService service;

    @BeforeEach
    void setUp() {
        @SuppressWarnings("unchecked")
        ObjectProvider<JavaMailSender> mailProvider = mock(ObjectProvider.class);
        lenient().when(mailProvider.getIfAvailable()).thenReturn(javaMailSender);
        lenient().when(javaMailSender.createMimeMessage())
                .thenAnswer(inv -> new MimeMessage((Session) null));

        MailProperties props = new MailProperties();
        props.setEnabled(true);
        props.setFrom("noreply@bankcore.local");

        AccountOpeningEmailService emailService =
                new AccountOpeningEmailService(mailProvider, props, "noreply@bankcore.local");

        service = new EmailVerificationService(
                emailVerificationRepository,
                bankUserRepository,
                customerRepository,
                passwordEncoder,
                emailService
        );
    }

    @Test
    void sendSignupOtp_ShouldRejectInvalidEmailFormatsAndDuplicates() {
        for (String badEmail : new String[]{"tanisha@", "tanisha.com", "tanisha@gmail", "@gmail.com", "bad user@gmail.com"}) {
            assertThrows(InvalidTransactionException.class,
                    () -> service.sendSignupOtp(new SendEmailOtpRequest(badEmail)),
                    "Expected invalid email rejection for: " + badEmail);
        }

        when(bankUserRepository.existsByEmailIgnoreCase("dup@example.com")).thenReturn(true);
        assertThrows(DuplicateResourceException.class,
                () -> service.sendSignupOtp(new SendEmailOtpRequest("  Dup@Example.com  ")));

        when(bankUserRepository.existsByEmailIgnoreCase("cust@example.com")).thenReturn(false);
        when(customerRepository.existsByEmailIgnoreCase("cust@example.com")).thenReturn(true);
        assertThrows(DuplicateResourceException.class,
                () -> service.sendSignupOtp(new SendEmailOtpRequest("cust@example.com")));
    }

    @Test
    void sendSignupOtpAndVerify_ShouldHashOtpSendEmailVerifyAndNeverLogPlaintextOtp() throws Exception {
        Logger otpLogger = (Logger) LoggerFactory.getLogger(EmailVerificationService.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        otpLogger.addAppender(appender);

        try {
            when(bankUserRepository.existsByEmailIgnoreCase("tanisha.jindal@example.com")).thenReturn(false);
            when(customerRepository.existsByEmailIgnoreCase("tanisha.jindal@example.com")).thenReturn(false);
            when(emailVerificationRepository.findByEmailIgnoreCase("tanisha.jindal@example.com"))
                    .thenReturn(Optional.empty());

            EmailVerification persistedHolder = new EmailVerification();
            persistedHolder.setId(1L);
            when(emailVerificationRepository.saveAndFlush(any(EmailVerification.class))).thenAnswer(inv -> {
                EmailVerification arg = inv.getArgument(0);
                arg.setId(1L);
                return arg;
            });

            EmailOtpSendResponse sendRes = service.sendSignupOtp(
                    new SendEmailOtpRequest("  Tanisha.Jindal@Example.COM  "));
            assertEquals(600L, sendRes.expiresInSeconds());
            assertEquals(60L, sendRes.resendCooldownSeconds());
            assertTrue(sendRes.maskedEmail().startsWith("t***@"));

            ArgumentCaptor<MimeMessage> mailCaptor = ArgumentCaptor.forClass(MimeMessage.class);
            verify(javaMailSender).send(mailCaptor.capture());
            MimeMessage sentMsg = mailCaptor.getValue();
            assertEquals(AccountOpeningEmailService.OTP_SUBJECT, sentMsg.getSubject());
            assertEquals("tanisha.jindal@example.com", sentMsg.getAllRecipients()[0].toString());

            String bodyText = extractMessageText(sentMsg);
            Matcher otpMatcher = Pattern.compile("\\b(\\d{6})\\b").matcher(bodyText);
            assertTrue(otpMatcher.find(), "OTP email must contain a 6-digit verification code");
            String otp = otpMatcher.group(1);

            ArgumentCaptor<EmailVerification> entityCaptor = ArgumentCaptor.forClass(EmailVerification.class);
            verify(emailVerificationRepository).saveAndFlush(entityCaptor.capture());
            EmailVerification savedRecord = entityCaptor.getValue();
            assertEquals("tanisha.jindal@example.com", savedRecord.getEmail());
            assertFalse(savedRecord.getOtpHash().contains(otp), "OTP must be stored hashed, never plaintext");
            assertTrue(passwordEncoder.matches(otp, savedRecord.getOtpHash()));

            String allLogs = appender.list.stream()
                    .map(ILoggingEvent::getFormattedMessage)
                    .reduce("", (a, b) -> a + "\n" + b);
            assertFalse(allLogs.contains(otp), "Plaintext OTP must never appear in logs");

            // Now verify with the real captured OTP
            when(emailVerificationRepository.findByEmailIgnoreCase("tanisha.jindal@example.com"))
                    .thenReturn(Optional.of(savedRecord));

            EmailOtpVerifyResponse verifyRes = service.verifySignupOtp(
                    new VerifyEmailOtpRequest("tanisha.jindal@example.com", otp));

            assertTrue(verifyRes.verified());
            assertNotNull(verifyRes.verificationToken());
            assertTrue(savedRecord.isVerified());

            // Single-use token consumption works once and blocks replay
            service.consumeVerifiedEmailToken("tanisha.jindal@example.com", verifyRes.verificationToken());
            assertNull(savedRecord.getVerificationToken());
            assertThrows(InvalidTransactionException.class, () ->
                    service.consumeVerifiedEmailToken("tanisha.jindal@example.com", verifyRes.verificationToken()));
        } finally {
            otpLogger.detachAppender(appender);
        }
    }

    @Test
    void verifySignupOtp_ShouldRejectWrongExpiredAndMaxAttemptOtps() {
        EmailVerification record = new EmailVerification();
        record.setId(5L);
        record.setEmail("user@example.com");
        record.setOtpHash(passwordEncoder.encode("123456"));
        record.setExpiresAt(LocalDateTime.now().plusMinutes(10));
        record.setLastSentAt(LocalDateTime.now());
        record.setAttemptCount(0);
        record.setMaxAttempts(2);

        when(emailVerificationRepository.findByEmailIgnoreCase("user@example.com"))
                .thenReturn(Optional.of(record));
        when(emailVerificationRepository.saveAndFlush(any(EmailVerification.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        // 1st wrong attempt -> 1 remaining
        InvalidTransactionException firstErr = assertThrows(InvalidTransactionException.class,
                () -> service.verifySignupOtp(new VerifyEmailOtpRequest("user@example.com", "999999")));
        assertTrue(firstErr.getMessage().contains("1 attempt(s) remaining"));
        assertEquals(1, record.getAttemptCount());

        // 2nd wrong attempt hits maxAttempts -> RateLimitException
        assertThrows(RateLimitException.class,
                () -> service.verifySignupOtp(new VerifyEmailOtpRequest("user@example.com", "888888")));
        assertEquals(2, record.getAttemptCount());

        // Expired OTP rejected cleanly
        record.setAttemptCount(0);
        record.setExpiresAt(LocalDateTime.now().minusMinutes(1));
        assertThrows(InvalidTransactionException.class,
                () -> service.verifySignupOtp(new VerifyEmailOtpRequest("user@example.com", "123456")));
    }

    @Test
    void sendSignupOtp_ShouldEnforceCooldownAndFailCleanlyOnSmtpOutage() {
        EmailVerification recent = new EmailVerification();
        recent.setId(9L);
        recent.setEmail("cool@example.com");
        recent.setLastSentAt(LocalDateTime.now().minusSeconds(15));

        when(bankUserRepository.existsByEmailIgnoreCase("cool@example.com")).thenReturn(false);
        when(customerRepository.existsByEmailIgnoreCase("cool@example.com")).thenReturn(false);
        when(emailVerificationRepository.findByEmailIgnoreCase("cool@example.com"))
                .thenReturn(Optional.of(recent));

        RateLimitException rateEx = assertThrows(RateLimitException.class,
                () -> service.sendSignupOtp(new SendEmailOtpRequest("cool@example.com")));
        assertTrue(rateEx.getRetryAfterSeconds() > 0);
        verify(javaMailSender, never()).send(any(MimeMessage.class));

        when(emailVerificationRepository.findByEmailIgnoreCase("smtpfail@example.com")).thenReturn(Optional.empty());
        when(emailVerificationRepository.saveAndFlush(any(EmailVerification.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        doThrow(new MailSendException("internal smtp password=secret"))
                .when(javaMailSender).send(any(MimeMessage.class));

        EmailDeliveryException deliveryEx = assertThrows(EmailDeliveryException.class,
                () -> service.sendSignupOtp(new SendEmailOtpRequest("smtpfail@example.com")));
        assertFalse(deliveryEx.getMessage().contains("secret"));
    }

    private String extractMessageText(MimeMessage message) throws Exception {
        message.saveChanges();
        return extractContentRecursive(message.getContent());
    }

    private String extractContentRecursive(Object content) throws Exception {
        if (content instanceof jakarta.mail.Multipart multipart) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < multipart.getCount(); i++) {
                sb.append(extractContentRecursive(multipart.getBodyPart(i).getContent())).append('\n');
            }
            return sb.toString();
        }
        return String.valueOf(content);
    }
}
