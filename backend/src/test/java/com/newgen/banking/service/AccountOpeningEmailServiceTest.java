package com.newgen.banking.service;

import com.newgen.banking.config.MailProperties;
import com.newgen.banking.entity.AccountType;
import com.newgen.banking.entity.NotificationStatus;
import com.newgen.banking.service.AccountOpeningEmailService.NotificationResult;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.MailAuthenticationException;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;

import java.net.SocketTimeoutException;
import java.time.LocalDateTime;
import java.util.Properties;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AccountOpeningEmailServiceTest {

    @Test
    void sendApprovalEmail_ShouldReportMissingHostOrCredentialsCleanlyWithoutConnecting() {
        JavaMailSenderImpl blankHostSender = spy(new JavaMailSenderImpl());
        blankHostSender.setHost("");
        blankHostSender.setPort(587);

        AccountOpeningEmailService service = buildService(blankHostSender, "");
        NotificationResult noHost = service.sendApprovalEmail(
                "cust@example.com", "Customer", "REQ-1", "NG1000000018", AccountType.CURRENT, LocalDateTime.now());

        assertEquals(NotificationStatus.FAILED, noHost.status());
        assertTrue(noHost.errorSummary().contains("MAIL_HOST"));
        verify(blankHostSender, never()).send(any(MimeMessage.class));

        JavaMailSenderImpl missingCredsSender = spy(new JavaMailSenderImpl());
        missingCredsSender.setHost("smtp.gmail.com");
        missingCredsSender.setPort(587);
        missingCredsSender.setUsername("");
        missingCredsSender.setPassword("");

        NotificationResult noCreds = buildService(missingCredsSender, "").sendApprovalEmail(
                "cust@example.com", "Customer", "REQ-1", "NG1000000018", AccountType.CURRENT, LocalDateTime.now());

        assertEquals(NotificationStatus.FAILED, noCreds.status());
        assertTrue(noCreds.errorSummary().contains("MAIL_USERNAME"));
        verify(missingCredsSender, never()).send(any(MimeMessage.class));
    }

    @Test
    void sendApprovalEmail_ShouldNormalizeSpacedGmailAppPasswordAndEnforceStartTls() {
        JavaMailSenderImpl gmailSender = spy(new JavaMailSenderImpl());
        gmailSender.setHost("  smtp.gmail.com  ");
        gmailSender.setPort(587);
        gmailSender.setUsername("  bankcore.sender@gmail.com  ");
        gmailSender.setPassword("abcd efgh ijkl mnop");
        Properties props = new Properties();
        props.setProperty("mail.smtp.auth", "true");
        gmailSender.setJavaMailProperties(props);

        when(gmailSender.createMimeMessage()).thenReturn(new MimeMessage((Session) null));
        doNothing().when(gmailSender).send(any(MimeMessage.class));

        AccountOpeningEmailService service = buildService(gmailSender, "bankcore.sender@gmail.com");
        NotificationResult res = service.sendApprovalEmail(
                "cust@example.com", "Tanisha", "REQ-D1E5634E4B92",
                "NG1000000018", AccountType.CURRENT, LocalDateTime.now());

        assertEquals(NotificationStatus.SENT, res.status());
        assertEquals("smtp.gmail.com", gmailSender.getHost());
        assertEquals("bankcore.sender@gmail.com", gmailSender.getUsername());
        assertEquals("abcdefghijklmnop", gmailSender.getPassword());
        assertEquals("true", gmailSender.getJavaMailProperties().getProperty("mail.smtp.starttls.enable"));
        assertEquals("true", gmailSender.getJavaMailProperties().getProperty("mail.smtp.starttls.required"));
        verify(gmailSender).send(any(MimeMessage.class));
    }

    @Test
    void sendApprovalEmail_ShouldSanitizeGmailAuthAndTransportFailures() {
        JavaMailSenderImpl gmailSender = spy(new JavaMailSenderImpl());
        gmailSender.setHost("smtp.gmail.com");
        gmailSender.setPort(587);
        gmailSender.setUsername("bankcore@gmail.com");
        gmailSender.setPassword("wrongpassword123");

        when(gmailSender.createMimeMessage()).thenReturn(new MimeMessage((Session) null));
        doThrow(new MailAuthenticationException("535-5.7.8 Username and Password not accepted wrongpassword123"))
                .when(gmailSender).send(any(MimeMessage.class));

        AccountOpeningEmailService service = buildService(gmailSender, "bankcore@gmail.com");
        NotificationResult authFail = service.sendApprovalEmail(
                "cust@example.com", "Tanisha", "REQ-1", "NG1000000018", AccountType.CURRENT, LocalDateTime.now());

        assertEquals(NotificationStatus.FAILED, authFail.status());
        assertTrue(authFail.errorSummary().contains("Gmail App Password"));
        assertFalse(authFail.errorSummary().contains("wrongpassword123"));

        doThrow(new MailSendException("Mail server timeout", new SocketTimeoutException("Read timed out")))
                .when(gmailSender).send(any(MimeMessage.class));
        NotificationResult timeoutFail = service.sendRejectionEmail(
                "cust@example.com", "Tanisha", "REQ-2", "Incomplete docs", LocalDateTime.now());

        assertEquals(NotificationStatus.FAILED, timeoutFail.status());
        assertTrue(timeoutFail.errorSummary().contains("timed out"));
    }

    @SuppressWarnings("unchecked")
    private AccountOpeningEmailService buildService(JavaMailSender sender, String fromAddress) {
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        MailProperties props = new MailProperties();
        props.setEnabled(true);
        props.setFrom(fromAddress);
        return new AccountOpeningEmailService(provider, props, fromAddress);
    }
}
