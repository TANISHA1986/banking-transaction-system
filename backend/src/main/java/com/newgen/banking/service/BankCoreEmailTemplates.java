package com.newgen.banking.service;

import com.newgen.banking.entity.AccountOpeningRequestStatus;
import com.newgen.banking.entity.AccountType;
import org.springframework.web.util.HtmlUtils;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Generates clean, HTML-escaped enterprise email templates and plain-text fallbacks for
 * BankCore customer email verification and account opening approval/rejection notifications.
 */
public final class BankCoreEmailTemplates {

    private static final DateTimeFormatter EMAIL_DATE_FORMAT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private BankCoreEmailTemplates() {
    }

    public record EmailContent(String plainText, String html) {
    }

    public static EmailContent buildVerificationOtpEmail(String otp, long expiryMinutes) {
        String safeOtp = HtmlUtils.htmlEscape(otp);

        String plainText = """
                BankCore Email Verification

                Use the 6-digit verification code below to verify your email address for BankCore Customer Signup:

                Verification Code: %s

                This code expires in %d minutes. For your security, never share this code with anyone.
                If you did not request this verification, you can safely ignore this email.

                Regards,
                BankCore Security & Onboarding Team
                """.formatted(otp, expiryMinutes);

        String html = """
                <!DOCTYPE html>
                <html lang="en">
                <body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
                  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
                    <tr>
                      <td style="background:#0B1F3A;padding:22px 28px;border-bottom:3px solid #C59B27;">
                        <p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#C59B27;font-weight:bold;">BankCore Enterprise Banking</p>
                        <h1 style="margin:6px 0 0;font-size:20px;color:#ffffff;">Email Verification Code</h1>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:28px;">
                        <p style="margin:0 0 14px;font-size:14px;line-height:1.6;">
                          Enter the verification code below to confirm ownership of your email address and continue your BankCore customer registration:
                        </p>
                        <div style="margin:22px 0;padding:18px;background:#f8fafc;border:1px dashed #0B1F3A;border-radius:10px;text-align:center;">
                          <span style="font-family:'Courier New',monospace;font-size:30px;font-weight:bold;letter-spacing:8px;color:#0B1F3A;">%s</span>
                        </div>
                        <p style="margin:0 0 10px;font-size:13px;color:#334155;">
                          This one-time verification code expires in <strong>%d minutes</strong>.
                        </p>
                        <p style="margin:0;font-size:12px;color:#64748b;line-height:1.5;">
                          Security notice: BankCore staff will never ask you for this code. If you did not initiate this signup request, please ignore this message.
                        </p>
                      </td>
                    </tr>
                    <tr>
                      <td style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
                        BankCore Security &amp; Onboarding Team
                      </td>
                    </tr>
                  </table>
                </body>
                </html>
                """.formatted(safeOtp, expiryMinutes);

        return new EmailContent(plainText, html);
    }

    public static EmailContent buildApprovalEmail(
            String customerName,
            String requestId,
            String accountNumber,
            AccountType accountType,
            LocalDateTime approvalDate) {

        String displayName = safeName(customerName);
        String typeLabel = accountType != null ? accountType.name() : "-";
        String dateLabel = formatDate(approvalDate);
        String acctLabel = accountNumber != null && !accountNumber.isBlank() ? accountNumber : "Assigned in Portal";

        String plainText = """
                Dear %s,

                Congratulations! Your BankCore bank account opening request has been reviewed and approved.

                Request Summary:
                - Account Request Reference : %s
                - Approval Status           : %s
                - Account Number            : %s
                - Account Type              : %s
                - Approval Date             : %s

                Next Steps:
                1. Sign in to the BankCore Customer Portal using your registered credentials.
                2. View your active %s account (%s) under My Accounts.
                3. You may now perform deposits, withdrawals, and atomic fund transfers.

                Thank you for banking with BankCore Enterprise Banking.

                Regards,
                BankCore Operations & Onboarding Team
                """.formatted(
                displayName,
                requestId,
                AccountOpeningRequestStatus.APPROVED.name(),
                acctLabel,
                typeLabel,
                dateLabel,
                typeLabel,
                acctLabel
        );

        String html = """
                <!DOCTYPE html>
                <html lang="en">
                <body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
                  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
                    <tr>
                      <td style="background:#0B1F3A;padding:22px 28px;border-bottom:3px solid #C59B27;">
                        <p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#C59B27;font-weight:bold;">BankCore Enterprise Banking</p>
                        <h1 style="margin:6px 0 0;font-size:20px;color:#ffffff;">Account Opening Request Approved</h1>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:28px;">
                        <p style="margin:0 0 14px;font-size:14px;">Dear <strong>%s</strong>,</p>
                        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
                          Congratulations! Your BankCore bank account opening request has been reviewed and <strong style="color:#047857;">APPROVED</strong> by our operations team.
                        </p>
                        <table role="presentation" width="100%%" cellspacing="0" cellpadding="8" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;">
                          <tr><td style="color:#64748b;width:44%%;">Request Reference</td><td style="font-family:monospace;font-weight:bold;color:#0B1F3A;">%s</td></tr>
                          <tr><td style="color:#64748b;">Approval Status</td><td><span style="display:inline-block;padding:2px 8px;background:#d1fae5;color:#065f46;border-radius:12px;font-weight:bold;font-size:11px;">APPROVED</span></td></tr>
                          <tr><td style="color:#64748b;">Account Number</td><td style="font-family:monospace;font-weight:bold;color:#0B1F3A;">%s</td></tr>
                          <tr><td style="color:#64748b;">Account Type</td><td style="font-weight:bold;">%s</td></tr>
                          <tr><td style="color:#64748b;">Approval Date</td><td>%s</td></tr>
                        </table>
                        <div style="margin-top:20px;padding:14px 16px;background:#eff6ff;border-left:4px solid #0B1F3A;border-radius:6px;font-size:13px;color:#1e293b;">
                          <strong>Next Steps:</strong> Sign in to your BankCore Customer Portal to view your newly activated account balance and begin making deposits, withdrawals, or fund transfers.
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
                        BankCore Operations &amp; Onboarding Team · Automated Notification
                      </td>
                    </tr>
                  </table>
                </body>
                </html>
                """.formatted(
                HtmlUtils.htmlEscape(displayName),
                HtmlUtils.htmlEscape(requestId != null ? requestId : "-"),
                HtmlUtils.htmlEscape(acctLabel),
                HtmlUtils.htmlEscape(typeLabel),
                HtmlUtils.htmlEscape(dateLabel)
        );

        return new EmailContent(plainText, html);
    }

    public static EmailContent buildRejectionEmail(
            String customerName,
            String requestId,
            String rejectionReason,
            LocalDateTime rejectionDate) {

        String displayName = safeName(customerName);
        String reasonLabel = rejectionReason != null && !rejectionReason.isBlank()
                ? rejectionReason.trim()
                : "Not specified";
        String dateLabel = formatDate(rejectionDate);

        String plainText = """
                Dear %s,

                Thank you for submitting your bank account opening request with BankCore. After careful review by an administrator, your request was rejected.

                Decision Details:
                - Account Request Reference : %s
                - Request Status            : %s
                - Rejection Reason          : %s
                - Rejection Date            : %s

                What You Can Do Next:
                No bank account has been opened for this request. Please review the rejection reason above in your Customer Portal. If you need assistance or wish to clarify your details, contact BankCore Customer Support before submitting a new account opening request.

                Regards,
                BankCore Operations & Onboarding Team
                """.formatted(
                displayName,
                requestId,
                AccountOpeningRequestStatus.REJECTED.name(),
                reasonLabel,
                dateLabel
        );

        String html = """
                <!DOCTYPE html>
                <html lang="en">
                <body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
                  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
                    <tr>
                      <td style="background:#0B1F3A;padding:22px 28px;border-bottom:3px solid #C59B27;">
                        <p style="margin:0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#C59B27;font-weight:bold;">BankCore Enterprise Banking</p>
                        <h1 style="margin:6px 0 0;font-size:20px;color:#ffffff;">Account Opening Request Update</h1>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:28px;">
                        <p style="margin:0 0 14px;font-size:14px;">Dear <strong>%s</strong>,</p>
                        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#334155;">
                          Thank you for submitting your bank account opening request with BankCore. After administrator review, your request was <strong style="color:#b91c1c;">REJECTED</strong>.
                        </p>
                        <table role="presentation" width="100%%" cellspacing="0" cellpadding="8" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;">
                          <tr><td style="color:#64748b;width:44%%;">Request Reference</td><td style="font-family:monospace;font-weight:bold;color:#0B1F3A;">%s</td></tr>
                          <tr><td style="color:#64748b;">Request Status</td><td><span style="display:inline-block;padding:2px 8px;background:#fee2e2;color:#991b1b;border-radius:12px;font-weight:bold;font-size:11px;">REJECTED</span></td></tr>
                          <tr><td style="color:#64748b;">Rejection Reason</td><td style="color:#991b1b;font-weight:bold;">%s</td></tr>
                          <tr><td style="color:#64748b;">Rejection Date</td><td>%s</td></tr>
                        </table>
                        <div style="margin-top:20px;padding:14px 16px;background:#fef2f2;border-left:4px solid #b91c1c;border-radius:6px;font-size:13px;color:#1e293b;">
                          <strong>Guidance:</strong> No bank account was opened for this request. Please review your profile details or contact BankCore Customer Support for assistance before submitting a new account opening request.
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
                        BankCore Operations &amp; Onboarding Team · Automated Notification
                      </td>
                    </tr>
                  </table>
                </body>
                </html>
                """.formatted(
                HtmlUtils.htmlEscape(displayName),
                HtmlUtils.htmlEscape(requestId != null ? requestId : "-"),
                HtmlUtils.htmlEscape(reasonLabel),
                HtmlUtils.htmlEscape(dateLabel)
        );

        return new EmailContent(plainText, html);
    }

    private static String safeName(String name) {
        return name != null && !name.isBlank() ? name.trim() : "Valued Customer";
    }

    private static String formatDate(LocalDateTime dt) {
        return dt != null ? EMAIL_DATE_FORMAT.format(dt) : EMAIL_DATE_FORMAT.format(LocalDateTime.now());
    }
}
