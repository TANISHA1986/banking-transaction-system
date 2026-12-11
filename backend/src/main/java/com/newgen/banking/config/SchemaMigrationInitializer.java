package com.newgen.banking.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Locale;

/**
 * Ensures safe, additive DDL upgrades (migrations {@code 006} and {@code 007}) are applied
 * idempotently on startup when {@code spring.jpa.hibernate.ddl-auto=none} is active against an
 * existing PostgreSQL database. Never deletes, truncates, or mutates existing rows.
 */
@Component
@ConditionalOnBean(DataSource.class)
public class SchemaMigrationInitializer implements InitializingBean {

    private static final Logger log = LoggerFactory.getLogger(SchemaMigrationInitializer.class);

    static final String MIGRATION_006 = "db/ddl/006_add_customer_portal_role.sql";
    static final String MIGRATION_007 = "db/ddl/007_create_account_opening_requests.sql";
    static final String MIGRATION_008 = "db/ddl/008_create_email_verifications.sql";

    private final DataSource dataSource;
    private final boolean autoMigrateEnabled;

    public SchemaMigrationInitializer(
            DataSource dataSource,
            @Value("${banking.schema.auto-migrate:true}") boolean autoMigrateEnabled) {
        this.dataSource = dataSource;
        this.autoMigrateEnabled = autoMigrateEnabled;
    }

    @Override
    public void afterPropertiesSet() {
        ensureAdditiveMigrations();
    }

    public void ensureAdditiveMigrations() {
        if (!autoMigrateEnabled) {
            log.debug("op=SCHEMA_MIGRATION result=SKIPPED reason=AUTO_MIGRATE_DISABLED");
            return;
        }

        try (Connection connection = dataSource.getConnection()) {
            DatabaseMetaData meta = connection.getMetaData();
            String schema = connection.getSchema();
            if (!tableExists(meta, schema, "customers")
                    || !tableExists(meta, schema, "accounts")
                    || !tableExists(meta, schema, "bank_users")) {
                log.warn("op=SCHEMA_MIGRATION result=SKIPPED reason=BASE_TABLES_NOT_INITIALIZED");
                return;
            }

            if (!columnExists(meta, schema, "bank_users", "customer_id")) {
                log.info("op=SCHEMA_MIGRATION migration={} table=bank_users action=APPLYING", MIGRATION_006);
                executeScript(MIGRATION_006);
                log.info("op=SCHEMA_MIGRATION migration={} table=bank_users result=APPLIED", MIGRATION_006);
            }

            if (!tableExists(meta, schema, "account_opening_requests")) {
                log.info("op=SCHEMA_MIGRATION migration={} table=account_opening_requests action=APPLYING",
                        MIGRATION_007);
                executeScript(MIGRATION_007);
                log.info("op=SCHEMA_MIGRATION migration={} table=account_opening_requests result=APPLIED",
                        MIGRATION_007);
            } else {
                log.debug("op=SCHEMA_MIGRATION table=account_opening_requests result=ALREADY_PRESENT");
            }

            if (!columnExists(meta, schema, "bank_users", "email_verified")
                    || !tableExists(meta, schema, "email_verifications")) {
                log.info("op=SCHEMA_MIGRATION migration={} table=email_verifications action=APPLYING",
                        MIGRATION_008);
                executeScript(MIGRATION_008);
                log.info("op=SCHEMA_MIGRATION migration={} table=email_verifications result=APPLIED",
                        MIGRATION_008);
            } else {
                log.debug("op=SCHEMA_MIGRATION table=email_verifications result=ALREADY_PRESENT");
            }
        } catch (SQLException ex) {
            log.error("op=SCHEMA_MIGRATION result=FAILED message={}", ex.getMessage(), ex);
            throw new IllegalStateException(
                    "Failed to verify or apply additive schema migrations (006/007): " + ex.getMessage(), ex);
        }
    }

    protected void executeScript(String classpathLocation) {
        ResourceDatabasePopulator populator = new ResourceDatabasePopulator(
                false, false, "UTF-8", new ClassPathResource(classpathLocation));
        populator.execute(dataSource);
    }

    private boolean tableExists(DatabaseMetaData meta, String schema, String tableName) throws SQLException {
        for (String candidate : new String[]{
                tableName.toLowerCase(Locale.ROOT),
                tableName.toUpperCase(Locale.ROOT)
        }) {
            try (ResultSet rs = meta.getTables(null, schema, candidate, new String[]{"TABLE"})) {
                if (rs.next()) {
                    return true;
                }
            }
        }
        return false;
    }

    private boolean columnExists(DatabaseMetaData meta, String schema, String tableName, String columnName)
            throws SQLException {
        for (String tableCandidate : new String[]{
                tableName.toLowerCase(Locale.ROOT),
                tableName.toUpperCase(Locale.ROOT)
        }) {
            for (String colCandidate : new String[]{
                columnName.toLowerCase(Locale.ROOT),
                columnName.toUpperCase(Locale.ROOT)
            }) {
                try (ResultSet rs = meta.getColumns(null, schema, tableCandidate, colCandidate)) {
                    if (rs.next()) {
                        return true;
                    }
                }
            }
        }
        return false;
    }
}
