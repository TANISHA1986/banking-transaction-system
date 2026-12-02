package com.newgen.banking.security;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.ConfigurableMockMvcBuilder;
import org.springframework.test.web.servlet.setup.MockMvcConfigurerAdapter;
import org.springframework.web.context.WebApplicationContext;

/**
 * Bridges {@code @WithMockUser} / {@code TestSecurityContextHolder} into {@code MockMvc}
 * when {@code SecurityFilterChain} runs in stateless mode, without adding global
 * {@code spring-boot-starter-security-test} auto-configuration to unrelated controller slice tests.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestSecurityMockMvcConfig {

    @Bean
    public MockMvcBuilderCustomizer securityContextMockMvcBuilderCustomizer() {
        return builder -> builder.apply(new MockMvcConfigurerAdapter() {
            @Override
            public RequestPostProcessor beforeMockMvcCreated(
                    ConfigurableMockMvcBuilder<?> mockMvcBuilder,
                    WebApplicationContext context) {
                return SecurityMockMvcRequestPostProcessors.testSecurityContext();
            }
        });
    }
}
