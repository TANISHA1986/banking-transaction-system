package com.newgen.banking.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SchemaMigrationInitializerTest {

    @Mock
    private DataSource dataSource;

    @Mock
    private Connection connection;

    @Mock
    private DatabaseMetaData metaData;

    @Test
    void ensureAdditiveMigrations_ShouldApply007WhenAccountOpeningRequestsTableIsMissing() throws Exception {
        when(dataSource.getConnection()).thenReturn(connection);
        when(connection.getSchema()).thenReturn("public");
        when(connection.getMetaData()).thenReturn(metaData);

        ResultSet presentRs = mock(ResultSet.class);
        when(presentRs.next()).thenReturn(true);
        ResultSet missingRs = mock(ResultSet.class);
        when(missingRs.next()).thenReturn(false);

        when(metaData.getTables(eq(null), eq("public"), eq("customers"), any())).thenReturn(presentRs);
        when(metaData.getTables(eq(null), eq("public"), eq("accounts"), any())).thenReturn(presentRs);
        when(metaData.getTables(eq(null), eq("public"), eq("bank_users"), any())).thenReturn(presentRs);
        when(metaData.getColumns(eq(null), eq("public"), eq("bank_users"), eq("customer_id"))).thenReturn(presentRs);
        when(metaData.getColumns(eq(null), eq("public"), eq("bank_users"), eq("email_verified"))).thenReturn(presentRs);
        when(metaData.getTables(eq(null), eq("public"), eq("account_opening_requests"), any())).thenReturn(missingRs);
        when(metaData.getTables(eq(null), eq("public"), eq("ACCOUNT_OPENING_REQUESTS"), any())).thenReturn(missingRs);
        when(metaData.getTables(eq(null), eq("public"), eq("email_verifications"), any())).thenReturn(presentRs);

        List<String> executed = new ArrayList<>();
        SchemaMigrationInitializer initializer = new SchemaMigrationInitializer(dataSource, true) {
            @Override
            protected void executeScript(String classpathLocation) {
                executed.add(classpathLocation);
            }
        };

        initializer.afterPropertiesSet();

        assertEquals(List.of(SchemaMigrationInitializer.MIGRATION_007), executed);
    }

    @Test
    void ensureAdditiveMigrations_ShouldSkipScriptsWhenTableAlreadyExists() throws Exception {
        when(dataSource.getConnection()).thenReturn(connection);
        when(connection.getSchema()).thenReturn("public");
        when(connection.getMetaData()).thenReturn(metaData);

        ResultSet presentRs = mock(ResultSet.class);
        when(presentRs.next()).thenReturn(true);

        when(metaData.getTables(eq(null), eq("public"), eq("customers"), any())).thenReturn(presentRs);
        when(metaData.getTables(eq(null), eq("public"), eq("accounts"), any())).thenReturn(presentRs);
        when(metaData.getTables(eq(null), eq("public"), eq("bank_users"), any())).thenReturn(presentRs);
        when(metaData.getColumns(eq(null), eq("public"), eq("bank_users"), eq("customer_id"))).thenReturn(presentRs);
        when(metaData.getColumns(eq(null), eq("public"), eq("bank_users"), eq("email_verified"))).thenReturn(presentRs);
        when(metaData.getTables(eq(null), eq("public"), eq("account_opening_requests"), any())).thenReturn(presentRs);
        when(metaData.getTables(eq(null), eq("public"), eq("email_verifications"), any())).thenReturn(presentRs);

        List<String> executed = new ArrayList<>();
        SchemaMigrationInitializer initializer = new SchemaMigrationInitializer(dataSource, true) {
            @Override
            protected void executeScript(String classpathLocation) {
                executed.add(classpathLocation);
            }
        };

        initializer.afterPropertiesSet();

        assertTrue(executed.isEmpty());
    }

    @Test
    void ensureAdditiveMigrations_ShouldSkipWhenDisabledAndSurfaceSqlErrors() throws Exception {
        SchemaMigrationInitializer disabled = new SchemaMigrationInitializer(dataSource, false);
        disabled.afterPropertiesSet();
        verifyNoInteractions(dataSource);

        when(dataSource.getConnection()).thenThrow(new SQLException("Connection refused"));
        SchemaMigrationInitializer failing = new SchemaMigrationInitializer(dataSource, true);
        assertThrows(IllegalStateException.class, failing::afterPropertiesSet);
    }
}
