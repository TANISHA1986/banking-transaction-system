package com.newgen.banking.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Externalized email delivery configuration bound from environment variables.
 * SMTP credentials belong solely to {@code spring.mail.*} properties and are never stored here.
 */
@ConfigurationProperties(prefix = "bankcore.mail")
public class MailProperties {

    private boolean enabled = true;
    private String from = "";

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public String getFrom() {
        return from;
    }

    public void setFrom(String from) {
        this.from = from;
    }
}
